/**
 * Background jobs for the media worker. Queue names must match the
 * definitions in worker/src/queues.ts, which process them.
 *
 * Media outputs are durable: every request is first recorded in `asset_jobs`
 * (in the caller's transaction where possible) and only then pushed to Redis.
 * A failed push leaves the row pending; the worker's reconciler re-enqueues
 * it. BullMQ job ids are derived from the row id and generation, so pushing
 * the same request twice never creates a second job.
 */
import { Queue, type JobsOptions } from 'bullmq';
import { and, eq, inArray, sql } from 'drizzle-orm';
import { env } from '$env/dynamic/private';
import { db } from '$db';
import { assetJobs, type AssetJobStatus } from '$db/schema';

// Requests wait for these commands, and the database already holds the work:
// fail at once while Redis is down instead of queueing until it returns
const connection = { url: env.REDIS_URL ?? 'redis://127.0.0.1:6379', enableOfflineQueue: false, maxRetriesPerRequest: 1 };

/** BullMQ also waits for the first connection without a limit; stop there too. */
const ENQUEUE_TIMEOUT_MS = 2_000;

async function withinTimeout<T>(work: Promise<T>): Promise<T> {
	let timer: ReturnType<typeof setTimeout> | undefined;
	const timeout = new Promise<never>((_, reject) => {
		timer = setTimeout(() => reject(new Error(`Redis did not answer within ${ENQUEUE_TIMEOUT_MS} ms`)), ENQUEUE_TIMEOUT_MS);
	});
	try {
		// A late success is harmless: job ids are deterministic
		return await Promise.race([work, timeout]);
	} finally {
		clearTimeout(timer);
	}
}

const queues = new Map<string, Queue>();

function getQueue(name: string): Queue {
	const existing = queues.get(name);
	if (existing) return existing;
	const queue = new Queue(name, { connection });
	// Reported by the enqueue that fails; ioredis keeps reconnecting on its own
	queue.on('error', () => {});
	queues.set(name, queue);
	return queue;
}

// ── Media outputs ──────────────────────────────────────────────────────────

export const MEDIA_KINDS = ['thumbnail', 'svg-process', 'video', 'convert-webp', 'convert-avif'] as const;
export type MediaKind = (typeof MEDIA_KINDS)[number];

export function isMediaKind(value: unknown): value is MediaKind {
	return typeof value === 'string' && (MEDIA_KINDS as readonly string[]).includes(value);
}

/** Outputs an upload of this type needs. Anything not listed is never shown as missing. */
export function plannedMediaKinds(mime: string): MediaKind[] {
	const kinds: MediaKind[] = [];
	if (mime.startsWith('image/') || mime === 'application/pdf' || mime === 'application/postscript') kinds.push('thumbnail');
	if (mime === 'image/svg+xml') kinds.push('svg-process');
	if (mime.startsWith('video/')) kinds.push('video');
	return kinds;
}

/** Whether `kind` may be requested for an asset of this type (incl. on-demand conversions) */
export function mediaKindApplies(kind: MediaKind, mime: string): boolean {
	if (kind === 'convert-webp' || kind === 'convert-avif') {
		return mime.startsWith('image/') && mime !== 'image/svg+xml';
	}
	return plannedMediaKinds(mime).includes(kind);
}

/** Queue, job name and payload for one output. Mirrored in worker/src/reconcile.ts. */
export function mediaJobSpec(kind: MediaKind, row: { assetId: string; sourcePath: string }, mime: string) {
	const base = { assetId: row.assetId, storagePath: row.sourcePath };
	switch (kind) {
		case 'thumbnail':    return { queue: 'thumbnail', name: 'generate', data: { ...base, mime } };
		case 'svg-process':  return { queue: 'svg-process', name: 'process', data: base };
		case 'video':        return { queue: 'video', name: 'generate', data: base };
		case 'convert-webp': return { queue: 'convert', name: 'convert', data: { ...base, format: 'webp' as const } };
		case 'convert-avif': return { queue: 'convert', name: 'convert', data: { ...base, format: 'avif' as const } };
	}
}

/** Deterministic BullMQ id: re-adding while the job exists is a no-op. BullMQ forbids ':' in ids. */
export function bullJobId(rowId: string, generation: number): string {
	return `media-${rowId}-g${generation}`;
}

export const MEDIA_JOB_OPTIONS: JobsOptions = {
	attempts: 3,
	backoff: { type: 'exponential', delay: 10_000 },
	removeOnComplete: { age: 24 * 3600, count: 1000 },
	removeOnFail: { age: 7 * 24 * 3600 },
};

type MediaJobRow = typeof assetJobs.$inferSelect;
type Executor = Pick<typeof db, 'insert' | 'select' | 'update'>;

/**
 * Records requested outputs for an original. Idempotent per (asset, kind): an
 * existing row is reset only when it points to another original or failed,
 * otherwise it is returned unchanged so repeated requests do not duplicate work.
 */
export async function recordMediaJobs(
	exec: Executor,
	assetId: string,
	sourcePath: string,
	kinds: MediaKind[],
): Promise<MediaJobRow[]> {
	if (kinds.length === 0) return [];
	await exec.insert(assetJobs)
		.values(kinds.map((kind) => ({ assetId, kind, sourcePath, status: 'pending' as AssetJobStatus })))
		.onConflictDoUpdate({
			target: [assetJobs.assetId, assetJobs.kind],
			set: {
				sourcePath: sql`excluded.source_path`,
				status: 'pending',
				// Qualified explicitly: inside ON CONFLICT both the table and `excluded` are in scope
				generation: sql`"asset_jobs"."generation" + 1`,
				attempts: 0,
				error: null,
				enqueuedAt: null,
				startedAt: null,
				finishedAt: null,
				updatedAt: new Date(),
			},
			setWhere: sql`"asset_jobs"."source_path" <> excluded.source_path OR "asset_jobs"."status" = 'failed'`,
		});
	return exec.select().from(assetJobs)
		.where(and(eq(assetJobs.assetId, assetId), inArray(assetJobs.kind, kinds)));
}

/**
 * Pushes pending rows to Redis. Never throws: a row that could not be pushed
 * stays pending with `enqueuedAt` empty and is picked up by the reconciler.
 * Returns the ids that were handed to the queue.
 */
export async function dispatchMediaJobs(rows: MediaJobRow[], mime: string): Promise<string[]> {
	const dispatched: string[] = [];
	// At the same time, so several outputs wait for an outage only once
	await Promise.all(rows.map(async (row) => {
		if (row.status !== 'pending' || !isMediaKind(row.kind)) return;
		const spec = mediaJobSpec(row.kind, row, mime);
		try {
			await withinTimeout(getQueue(spec.queue).add(
				spec.name,
				{ ...spec.data, mediaJobId: row.id, generation: row.generation },
				{ ...MEDIA_JOB_OPTIONS, jobId: bullJobId(row.id, row.generation) },
			));
			dispatched.push(row.id);
		} catch (e) {
			console.error(`[media] could not enqueue ${row.kind} for ${row.assetId}; the worker will retry:`, (e as Error).message);
		}
	}));
	if (dispatched.length) {
		await db.update(assetJobs)
			.set({ enqueuedAt: new Date() })
			.where(and(inArray(assetJobs.id, dispatched), eq(assetJobs.status, 'pending')))
			.catch((e: Error) => console.error('[media] could not record enqueue time:', e.message));
	}
	return dispatched;
}

/** Record + dispatch outside an upload transaction (on-demand conversion, retry). */
export async function requestMediaJobs(assetId: string, sourcePath: string, mime: string, kinds: MediaKind[]) {
	const rows = await recordMediaJobs(db, assetId, sourcePath, kinds);
	await dispatchMediaJobs(rows, mime);
	return rows;
}

/**
 * Retries failed outputs of one asset: bumps the generation (a new BullMQ id)
 * and resets attempts. Pending rows are re-pushed under their current id,
 * which is a no-op when Redis still has them. Ready and processing rows are
 * left alone.
 */
export async function retryMediaJobs(
	asset: { id: string; storagePath: string; mime: string },
	kinds: MediaKind[],
): Promise<MediaJobRow[]> {
	if (kinds.length === 0) return [];
	await db.update(assetJobs)
		.set({
			status: 'pending',
			generation: sql`${assetJobs.generation} + 1`,
			attempts: 0,
			error: null,
			enqueuedAt: null,
			startedAt: null,
			finishedAt: null,
			sourcePath: asset.storagePath,
			updatedAt: new Date(),
		})
		.where(and(eq(assetJobs.assetId, asset.id), inArray(assetJobs.kind, kinds), eq(assetJobs.status, 'failed')));
	// Requested outputs without a row yet (e.g. older uploads) are created now
	const rows = await recordMediaJobs(db, asset.id, asset.storagePath, kinds);
	await dispatchMediaJobs(rows, asset.mime);
	return rows;
}

// ── Direct enqueue helpers (kept for existing callers) ─────────────────────

export async function enqueueThumbnail(assetId: string, storagePath: string, mime: string) {
	await requestMediaJobs(assetId, storagePath, mime, ['thumbnail']);
}

export async function enqueueSvgProcess(assetId: string, storagePath: string) {
	await requestMediaJobs(assetId, storagePath, 'image/svg+xml', ['svg-process']);
}

/** Logo exports are not tracked: no caller enqueues them and they have no stored result. */
export async function enqueueLogoExport(assetId: string, storagePath: string) {
	await getQueue('logo-export').add('export', { assetId, storagePath });
}

/** Mime is unknown here; convert jobs ignore it. */
export async function enqueueConvert(assetId: string, storagePath: string, format: 'webp' | 'avif') {
	await requestMediaJobs(assetId, storagePath, '', [format === 'webp' ? 'convert-webp' : 'convert-avif']);
}

export async function enqueueVideo(assetId: string, storagePath: string) {
	await requestMediaJobs(assetId, storagePath, 'video/*', ['video']);
}
