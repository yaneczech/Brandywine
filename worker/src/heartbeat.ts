import { Redis } from 'ioredis';

/**
 * Tells the app the worker is alive. Every HEARTBEAT_INTERVAL_MS the worker
 * writes when it last checked in, its queues and process start to one Redis
 * key that expires on its own; the admin dashboard and `./brandywine doctor`
 * read it (app/src/lib/server/media-diagnostics.ts uses the same key).
 */
export const HEARTBEAT_KEY = 'brandywine:worker:heartbeat';
export const HEARTBEAT_INTERVAL_MS = 30_000;
const HEARTBEAT_TTL_MS = 10 * 60_000;

export type Heartbeat = { at: string; startedAt: string; queues: string[] };

export function heartbeatPayload(queues: string[], startedAt: Date, now = new Date()): Heartbeat {
	return { at: now.toISOString(), startedAt: startedAt.toISOString(), queues };
}

export function startHeartbeat(redisUrl: string, queues: string[]): () => Promise<void> {
	const startedAt = new Date();
	const redis = new Redis(redisUrl, { maxRetriesPerRequest: 1, enableOfflineQueue: false, lazyConnect: false });
	redis.on('error', () => {
		// Redis unavailable: the next beat tries again; the app then reports a stale heartbeat
	});
	const beat = () => {
		redis.set(HEARTBEAT_KEY, JSON.stringify(heartbeatPayload(queues, startedAt)), 'PX', HEARTBEAT_TTL_MS).catch(() => {});
	};
	redis.once('ready', beat);
	const timer = setInterval(beat, HEARTBEAT_INTERVAL_MS);
	return async () => {
		clearInterval(timer);
		// A clean stop clears the key at once, so the app does not wait for it to go stale
		await redis.del(HEARTBEAT_KEY).catch(() => {});
		redis.disconnect();
	};
}
