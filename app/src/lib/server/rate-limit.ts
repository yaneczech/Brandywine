/**
 * Rate limiting for sign-in, e-mailed links, the manual password and share
 * links. Counters live in Redis (already running for the media queue) so they
 * hold across restarts and app replicas; when Redis is unreachable an
 * in-process counter takes over so limits never fail open.
 *
 * RATE_LIMIT=off disables every limit (local development, e2e runs).
 */
import Redis from 'ioredis';
import { json, type RequestEvent } from '@sveltejs/kit';
import { env } from '$env/dynamic/private';
import {
	consume,
	FallbackRateLimitStore,
	MemoryRateLimitStore,
	type RateLimitHit,
	type RateLimitResult,
	type RateLimitRule,
	type RateLimitStore
} from './rate-limit-core';

export { RATE_LIMITS } from './rate-limit-core';

// Atomic increment that starts the window on the first hit
const HIT_SCRIPT = `
local count = redis.call('INCR', KEYS[1])
if count == 1 then redis.call('PEXPIRE', KEYS[1], ARGV[1]) end
return { count, redis.call('PTTL', KEYS[1]) }
`;

class RedisRateLimitStore implements RateLimitStore {
	private client: Redis | null = null;

	private connection(): Redis {
		if (this.client) return this.client;
		this.client = new Redis(env.REDIS_URL ?? 'redis://127.0.0.1:6379', {
			lazyConnect: false,
			// Fail fast instead of queueing while Redis is down; the memory store takes over
			enableOfflineQueue: false,
			maxRetriesPerRequest: 1,
			connectTimeout: 2000
		});
		this.client.on('error', () => {
			// Reported once per fallback below; ioredis keeps reconnecting on its own
		});
		return this.client;
	}

	async hit(key: string, windowMs: number): Promise<RateLimitHit> {
		const [count, ttl] = (await this.connection().eval(HIT_SCRIPT, 1, key, String(windowMs))) as [number, number];
		return { count, resetInMs: ttl };
	}
}

let warnedAt = 0;
const store: RateLimitStore = new FallbackRateLimitStore(
	new RedisRateLimitStore(),
	new MemoryRateLimitStore(),
	(err) => {
		if (Date.now() - warnedAt < 60_000) return;
		warnedAt = Date.now();
		console.warn('[rate-limit] Redis unavailable, using in-process counters:', err instanceof Error ? err.message : err);
	}
);

export function rateLimitingEnabled(): boolean {
	return (env.RATE_LIMIT ?? '').toLowerCase() !== 'off';
}

export function clientAddress(event: Pick<RequestEvent, 'getClientAddress'>): string {
	try {
		return event.getClientAddress();
	} catch {
		return 'unknown';
	}
}

/**
 * Counts one attempt against every rule and returns the longest wait if any
 * of them is exhausted. Every rule is counted, so a blocked caller cannot keep
 * probing another key while it waits.
 */
export async function checkRateLimits(checks: [RateLimitRule, string[]][]): Promise<RateLimitResult> {
	if (!rateLimitingEnabled()) return { ok: true };
	const results = await Promise.all(checks.map(([rule, parts]) => consume(store, rule, parts)));
	const blocked = results.filter((r): r is Extract<RateLimitResult, { ok: false }> => !r.ok);
	if (blocked.length === 0) return { ok: true };
	return { ok: false, retryAfter: Math.max(...blocked.map((r) => r.retryAfter)) };
}

export function retryAfterMinutes(retryAfter: number): number {
	return Math.max(1, Math.ceil(retryAfter / 60));
}

/** 429 for JSON endpoints, with `Retry-After` and a readable message. */
export function tooManyRequests(retryAfter: number, message: string): Response {
	return json(
		{ message, retryAfter },
		{ status: 429, headers: { 'Retry-After': String(retryAfter) } }
	);
}
