/**
 * Media processing health for the admin dashboard and GET /api/diagnostics/media:
 * the worker's heartbeat from Redis and the open and failed jobs in asset_jobs.
 * The public /api/health stays limited to PostgreSQL and Redis, so a stopped
 * worker never restarts the app or takes the manual offline.
 */
import Redis from 'ioredis';
import { and, count, eq, gte, max, min } from 'drizzle-orm';
import { env } from '$env/dynamic/private';
import { db } from '$db';
import { assetJobs } from '$db/schema';
import {
	assessMedia,
	FAILURE_WINDOW_MS,
	HEARTBEAT_KEY,
	parseHeartbeat,
	type MediaDiagnostics,
} from './media-diagnostics-core';

export type { MediaDiagnostics, MediaProblem } from './media-diagnostics-core';

let redis: Redis | null = null;
function client(): Redis {
	if (redis) return redis;
	redis = new Redis(env.REDIS_URL ?? 'redis://127.0.0.1:6379', {
		lazyConnect: true,
		enableOfflineQueue: false,
		maxRetriesPerRequest: 1,
		connectTimeout: 2_000,
		commandTimeout: 2_000,
	});
	redis.on('error', () => {
		// Reported as an unknown heartbeat; ioredis keeps reconnecting on its own
	});
	return redis;
}

async function readHeartbeat(): Promise<{ at: Date | null; unknown: boolean }> {
	try {
		const r = client();
		if (r.status === 'wait') await r.connect();
		return { at: parseHeartbeat(await r.get(HEARTBEAT_KEY)), unknown: false };
	} catch {
		return { at: null, unknown: true };
	}
}

export async function loadMediaDiagnostics(now = new Date()): Promise<MediaDiagnostics> {
	const since = new Date(now.getTime() - FAILURE_WINDOW_MS);
	const [heartbeat, [pending], [processing], [failed], [ready]] = await Promise.all([
		readHeartbeat(),
		db.select({ n: count(), oldest: min(assetJobs.updatedAt) }).from(assetJobs).where(eq(assetJobs.status, 'pending')),
		db.select({ n: count() }).from(assetJobs).where(eq(assetJobs.status, 'processing')),
		db.select({ n: count() }).from(assetJobs).where(and(eq(assetJobs.status, 'failed'), gte(assetJobs.finishedAt, since))),
		db.select({ last: max(assetJobs.finishedAt) }).from(assetJobs).where(eq(assetJobs.status, 'ready')),
	]);
	return assessMedia({
		heartbeatAt: heartbeat.at,
		heartbeatUnknown: heartbeat.unknown,
		pending: Number(pending?.n ?? 0),
		processing: Number(processing?.n ?? 0),
		oldestPendingAt: pending?.oldest ? new Date(pending.oldest) : null,
		failedRecently: Number(failed?.n ?? 0),
		lastReadyAt: ready?.last ? new Date(ready.last) : null,
	}, now);
}
