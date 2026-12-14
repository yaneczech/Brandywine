import { and, asc, eq, inArray, lt, or, sql } from 'drizzle-orm';
import { db, assets, assetJobs, type Tx } from './db.js';
import type { MediaRow, TrackingStore } from './media.js';

/** Postgres implementation of TrackingStore over asset_jobs. */
export const trackingStore: TrackingStore<Tx> = {
	async claim(id, generation) {
		const rows = await db.update(assetJobs)
			.set({
				status: 'processing',
				attempts: sql`${assetJobs.attempts} + 1`,
				startedAt: new Date(),
				updatedAt: new Date(),
			})
			.where(and(
				eq(assetJobs.id, id),
				eq(assetJobs.generation, generation),
				inArray(assetJobs.status, ['pending', 'processing']),
			))
			.returning({ id: assetJobs.id });
		return rows.length > 0;
	},

	async finish(id, generation, assetId, sourcePath, write) {
		return db.transaction(async (tx) => {
			// Lock the asset so a concurrent change of its original waits for us
			const [asset] = await tx.select({ storagePath: assets.storagePath })
				.from(assets).where(eq(assets.id, assetId)).for('update');
			if (!asset || asset.storagePath !== sourcePath) return false;

			const done = await tx.update(assetJobs)
				.set({ status: 'ready', error: null, finishedAt: new Date(), updatedAt: new Date() })
				.where(and(
					eq(assetJobs.id, id),
					eq(assetJobs.generation, generation),
					eq(assetJobs.status, 'processing'),
				))
				.returning({ id: assetJobs.id });
			if (done.length === 0) return false;

			await write(tx);
			return true;
		});
	},

	async write(write) {
		await db.transaction(async (tx) => { await write(tx); });
	},

	async fail(id, generation, message, final) {
		await db.update(assetJobs)
			.set({
				status: final ? 'failed' : 'pending',
				error: message,
				finishedAt: final ? new Date() : null,
				updatedAt: new Date(),
			})
			.where(and(
				eq(assetJobs.id, id),
				eq(assetJobs.generation, generation),
				inArray(assetJobs.status, ['pending', 'processing']),
			));
	},
};

export async function reconcileCandidates(staleBefore: Date, limit: number): Promise<MediaRow[]> {
	return db.select({
		id: assetJobs.id,
		assetId: assetJobs.assetId,
		kind: assetJobs.kind,
		sourcePath: assetJobs.sourcePath,
		status: assetJobs.status,
		generation: assetJobs.generation,
		mime: assets.mime,
	})
		.from(assetJobs)
		.innerJoin(assets, eq(assets.id, assetJobs.assetId))
		.where(or(
			eq(assetJobs.status, 'pending'),
			and(eq(assetJobs.status, 'processing'), lt(assetJobs.updatedAt, staleBefore)),
		))
		.orderBy(asc(assetJobs.updatedAt))
		.limit(limit);
}

export async function markEnqueued(id: string, generation: number) {
	await db.update(assetJobs)
		.set({ enqueuedAt: new Date() })
		.where(and(eq(assetJobs.id, id), eq(assetJobs.generation, generation)));
}

export async function markFailed(id: string, generation: number, message: string) {
	await trackingStore.fail(id, generation, message, true);
}
