/**
 * Durable media processing: tracking of `asset_jobs` rows around a BullMQ job
 * and reconciliation of rows Redis no longer knows about. Kept free of DB and
 * Redis imports; the concrete store lives in store.ts.
 *
 * Contract with app/src/lib/server/queue.ts: kinds, queue names, payloads,
 * job ids and options must stay identical on both sides.
 */
import type { Job, JobsOptions } from 'bullmq';

export const MEDIA_JOB_OPTIONS: JobsOptions = {
	attempts: 3,
	backoff: { type: 'exponential', delay: 10_000 },
	removeOnComplete: { age: 24 * 3600, count: 1000 },
	removeOnFail: { age: 7 * 24 * 3600 },
};

export function bullJobId(rowId: string, generation: number): string {
	return `media-${rowId}-g${generation}`;
}

export type MediaRow = {
	id: string;
	assetId: string;
	kind: string;
	sourcePath: string;
	status: string;
	generation: number;
	mime: string;
};

export function mediaJobSpec(row: MediaRow): { queue: string; name: string; data: Record<string, unknown> } | null {
	const base = { assetId: row.assetId, storagePath: row.sourcePath, mediaJobId: row.id, generation: row.generation };
	switch (row.kind) {
		case 'thumbnail':    return { queue: 'thumbnail', name: 'generate', data: { ...base, mime: row.mime } };
		case 'svg-process':  return { queue: 'svg-process', name: 'process', data: base };
		case 'video':        return { queue: 'video', name: 'generate', data: base };
		case 'convert-webp': return { queue: 'convert', name: 'convert', data: { ...base, format: 'webp' } };
		case 'convert-avif': return { queue: 'convert', name: 'convert', data: { ...base, format: 'avif' } };
		default:             return null;
	}
}

// ── Tracking a single run ──────────────────────────────────────────────────

export type TrackedData = { assetId: string; storagePath: string; mediaJobId?: string; generation?: number };

/** Writes the result. Runs inside the transaction that marks the row ready. */
export type ApplyResult<Tx, Data, Result> = (tx: Tx, data: Data, result: Result) => Promise<void>;

export interface TrackingStore<Tx> {
	/** pending|processing → processing, attempts + 1. False when superseded, ready or failed. */
	claim(id: string, generation: number): Promise<boolean>;
	/**
	 * One transaction: guard (row still processing at this generation, asset
	 * still on `sourcePath`), `write`, mark ready. False (nothing written) when
	 * the guard fails.
	 */
	finish(id: string, generation: number, assetId: string, sourcePath: string, write: (tx: Tx) => Promise<void>): Promise<boolean>;
	/** Untracked (legacy) job: write in a transaction without a row guard. */
	write(write: (tx: Tx) => Promise<void>): Promise<void>;
	/** Records the error; `final` → failed, otherwise back to pending for BullMQ's retry. */
	fail(id: string, generation: number, message: string, final: boolean): Promise<void>;
}

export type Skipped = { skipped: 'superseded' | 'stale-result' };

export function isFinalAttempt(job: Pick<Job, 'attemptsMade' | 'opts'>): boolean {
	return job.attemptsMade + 1 >= (job.opts?.attempts ?? 1);
}

export function errorMessage(err: unknown): string {
	const text = err instanceof Error ? err.message : String(err);
	return text.length > 500 ? `${text.slice(0, 497)}...` : text;
}

/**
 * Runs `process` and stores its result as one unit of work: a failed write
 * fails the job (and BullMQ retries it) instead of being logged and lost.
 * Duplicate deliveries of an already finished or superseded request are
 * skipped before any work is done.
 */
export async function runTracked<Tx, Data extends TrackedData, Result>(
	job: Pick<Job<Data>, 'data' | 'attemptsMade' | 'opts'>,
	process: () => Promise<Result>,
	apply: ApplyResult<Tx, Data, Result> | undefined,
	store: TrackingStore<Tx>,
): Promise<Result | Skipped> {
	const { mediaJobId, generation } = job.data;

	if (!mediaJobId || typeof generation !== 'number') {
		const result = await process();
		if (apply) await store.write((tx) => apply(tx, job.data, result));
		return result;
	}

	if (!(await store.claim(mediaJobId, generation))) return { skipped: 'superseded' };

	try {
		const result = await process();
		const written = await store.finish(
			mediaJobId, generation, job.data.assetId, job.data.storagePath,
			(tx) => (apply ? apply(tx, job.data, result) : Promise.resolve()),
		);
		return written ? result : { skipped: 'stale-result' };
	} catch (err) {
		await store.fail(mediaJobId, generation, errorMessage(err), isFinalAttempt(job))
			.catch((e: unknown) => console.error(`[media] could not record failure of ${mediaJobId}:`, errorMessage(e)));
		throw err;
	}
}

// ── Reconciliation ─────────────────────────────────────────────────────────

export type QueueJobState = { state: string; failedReason?: string } | null;

export interface ReconcileDeps {
	/** Pending rows, and processing rows not updated since `staleBefore`. */
	candidates(staleBefore: Date, limit: number): Promise<MediaRow[]>;
	inspect(queue: string, jobId: string): Promise<QueueJobState>;
	remove(queue: string, jobId: string): Promise<void>;
	add(queue: string, name: string, data: Record<string, unknown>, jobId: string): Promise<void>;
	markEnqueued(id: string, generation: number): Promise<void>;
	markFailed(id: string, generation: number, message: string): Promise<void>;
}

export type ReconcileReport = { checked: number; requeued: number; failed: number; errors: number };

/**
 * Brings Redis back in line with `asset_jobs` after a Redis flush, an app
 * crash between commit and enqueue, or a lost failure write. Safe to run
 * concurrently with live traffic and on several workers: adds use the
 * deterministic job id, so a job that already exists is never duplicated.
 */
export async function reconcile(
	deps: ReconcileDeps,
	{ now = new Date(), staleMs = 5 * 60_000, limit = 500 } = {},
): Promise<ReconcileReport> {
	const report: ReconcileReport = { checked: 0, requeued: 0, failed: 0, errors: 0 };
	const rows = await deps.candidates(new Date(now.getTime() - staleMs), limit);

	for (const row of rows) {
		report.checked++;
		const spec = mediaJobSpec(row);
		try {
			if (!spec) {
				await deps.markFailed(row.id, row.generation, `Unknown output kind "${row.kind}"`);
				report.failed++;
				continue;
			}
			const jobId = bullJobId(row.id, row.generation);
			const found = await deps.inspect(spec.queue, jobId);

			if (found?.state === 'failed') {
				// Attempts are exhausted but the failure never reached the database
				await deps.markFailed(row.id, row.generation, found.failedReason || 'Processing failed');
				report.failed++;
				continue;
			}
			if (found && found.state !== 'completed') continue; // waiting, delayed, active …

			// Missing, or completed without the row being finished: run it again
			if (found?.state === 'completed') await deps.remove(spec.queue, jobId);
			await deps.add(spec.queue, spec.name, spec.data, jobId);
			await deps.markEnqueued(row.id, row.generation);
			report.requeued++;
		} catch (err) {
			report.errors++;
			console.error(`[media] reconcile ${row.kind} ${row.id} failed:`, errorMessage(err));
		}
	}
	return report;
}
