/**
 * Fixed-window rate limiting, independent of SvelteKit so it can be unit
 * tested. `$server/rate-limit` wires it to Redis and the request.
 */
import { createHash } from 'node:crypto';

export type RateLimitRule = {
	/** Namespace of the counter, e.g. `login`. */
	name: string;
	/** Attempts allowed per window. */
	limit: number;
	/** Window length in seconds. */
	windowSec: number;
};

export type RateLimitHit = { count: number; resetInMs: number };

export interface RateLimitStore {
	hit(key: string, windowMs: number): Promise<RateLimitHit>;
}

export type RateLimitResult = { ok: true } | { ok: false; retryAfter: number };

const MINUTE = 60;
const HOUR = 60 * MINUTE;

export const RATE_LIMITS = {
	loginByIp: { name: 'login:ip', limit: 30, windowSec: 15 * MINUTE },
	loginByAccount: { name: 'login:account', limit: 10, windowSec: 15 * MINUTE },
	emailLinkByIp: { name: 'email-link:ip', limit: 5, windowSec: HOUR },
	emailLinkByAccount: { name: 'email-link:account', limit: 5, windowSec: HOUR },
	tokenCheckByIp: { name: 'token-check:ip', limit: 20, windowSec: 15 * MINUTE },
	shareLinkByIp: { name: 'share-link:ip', limit: 20, windowSec: 15 * MINUTE },
	manualPasswordByIp: { name: 'manual-password:ip', limit: 10, windowSec: 15 * MINUTE },
	/** Counted only for unknown, expired or revoked tokens */
	apiTokenByIp: { name: 'api-token:ip', limit: 30, windowSec: 15 * MINUTE }
} satisfies Record<string, RateLimitRule>;

/** Counters never store raw e-mail addresses or IPs. */
export function rateLimitKey(rule: RateLimitRule, parts: string[]): string {
	const digest = createHash('sha256')
		.update(parts.map((part) => String(part).trim().toLowerCase()).join('\u0000'))
		.digest('base64url')
		.slice(0, 32);
	return `brandywine:rl:${rule.name}:${digest}`;
}

export async function consume(store: RateLimitStore, rule: RateLimitRule, parts: string[]): Promise<RateLimitResult> {
	const { count, resetInMs } = await store.hit(rateLimitKey(rule, parts), rule.windowSec * 1000);
	if (count <= rule.limit) return { ok: true };
	const retryAfter = Math.max(1, Math.ceil((resetInMs > 0 ? resetInMs : rule.windowSec * 1000) / 1000));
	return { ok: false, retryAfter };
}

/** In-process counters: the fallback when Redis is unreachable, and the test store. */
export class MemoryRateLimitStore implements RateLimitStore {
	private readonly counters = new Map<string, { count: number; resetAt: number }>();

	constructor(private readonly now: () => number = Date.now, private readonly maxKeys = 50_000) {}

	async hit(key: string, windowMs: number): Promise<RateLimitHit> {
		const now = this.now();
		let entry = this.counters.get(key);
		if (!entry || entry.resetAt <= now) {
			if (this.counters.size >= this.maxKeys) this.sweep(now);
			entry = { count: 0, resetAt: now + windowMs };
			this.counters.set(key, entry);
		}
		entry.count += 1;
		return { count: entry.count, resetInMs: entry.resetAt - now };
	}

	private sweep(now: number) {
		for (const [key, entry] of this.counters) {
			if (entry.resetAt <= now) this.counters.delete(key);
		}
		// Still full of live windows: drop the oldest rather than grow without bound
		while (this.counters.size >= this.maxKeys) {
			const oldest = this.counters.keys().next().value;
			if (oldest === undefined) break;
			this.counters.delete(oldest);
		}
	}
}

/** Uses the primary store and falls back to the secondary one when it fails. */
export class FallbackRateLimitStore implements RateLimitStore {
	constructor(
		private readonly primary: RateLimitStore,
		private readonly fallback: RateLimitStore,
		private readonly onFallback: (err: unknown) => void = () => {}
	) {}

	async hit(key: string, windowMs: number): Promise<RateLimitHit> {
		try {
			return await this.primary.hit(key, windowMs);
		} catch (err) {
			this.onFallback(err);
			return this.fallback.hit(key, windowMs);
		}
	}
}
