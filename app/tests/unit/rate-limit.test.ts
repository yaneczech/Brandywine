import { describe, expect, it } from 'vitest';
import {
	consume,
	FallbackRateLimitStore,
	MemoryRateLimitStore,
	RATE_LIMITS,
	rateLimitKey,
	type RateLimitStore
} from '../../src/lib/server/rate-limit-core';

const rule = { name: 'test', limit: 3, windowSec: 60 };

function clock(start = 0) {
	let now = start;
	return { now: () => now, advance: (ms: number) => { now += ms; } };
}

describe('rate limit keys', () => {
	it('never contain the raw e-mail or IP', () => {
		const key = rateLimitKey(rule, ['203.0.113.7', 'Owner@Example.com']);
		expect(key.startsWith('brandywine:rl:test:')).toBe(true);
		expect(key).not.toContain('203.0.113.7');
		expect(key.toLowerCase()).not.toContain('example');
	});

	it('ignore e-mail case and surrounding spaces', () => {
		expect(rateLimitKey(rule, [' Owner@Example.com'])).toBe(rateLimitKey(rule, ['owner@example.com']));
	});

	it('separate rules and callers', () => {
		expect(rateLimitKey(rule, ['a'])).not.toBe(rateLimitKey({ ...rule, name: 'other' }, ['a']));
		expect(rateLimitKey(rule, ['a', 'bc'])).not.toBe(rateLimitKey(rule, ['ab', 'c']));
	});
});

describe('fixed-window limiter', () => {
	it('allows the limit, then blocks with the time left in the window', async () => {
		const time = clock();
		const store = new MemoryRateLimitStore(time.now);
		for (let i = 0; i < 3; i++) expect(await consume(store, rule, ['ip'])).toEqual({ ok: true });
		time.advance(20_000);
		expect(await consume(store, rule, ['ip'])).toEqual({ ok: false, retryAfter: 40 });
	});

	it('opens again once the window has passed', async () => {
		const time = clock();
		const store = new MemoryRateLimitStore(time.now);
		for (let i = 0; i < 4; i++) await consume(store, rule, ['ip']);
		time.advance(60_000);
		expect(await consume(store, rule, ['ip'])).toEqual({ ok: true });
	});

	it('counts each caller separately', async () => {
		const store = new MemoryRateLimitStore();
		for (let i = 0; i < 4; i++) await consume(store, rule, ['ip-a']);
		expect(await consume(store, rule, ['ip-b'])).toEqual({ ok: true });
	});

	it('stays bounded in memory', async () => {
		const store = new MemoryRateLimitStore(Date.now, 10);
		for (let i = 0; i < 100; i++) await consume(store, rule, [`ip-${i}`]);
		expect((store as unknown as { counters: Map<string, unknown> }).counters.size).toBeLessThanOrEqual(10);
	});

	it('falls back to the secondary store when the primary fails', async () => {
		const failing: RateLimitStore = { hit: async () => { throw new Error('redis down'); } };
		const errors: unknown[] = [];
		const store = new FallbackRateLimitStore(failing, new MemoryRateLimitStore(), (err) => errors.push(err));
		for (let i = 0; i < 3; i++) expect(await consume(store, rule, ['ip'])).toEqual({ ok: true });
		expect((await consume(store, rule, ['ip'])).ok).toBe(false);
		expect(errors).toHaveLength(4);
	});

	it('defines the limits for every protected entry point', () => {
		for (const r of Object.values(RATE_LIMITS)) {
			expect(r.limit).toBeGreaterThan(0);
			expect(r.windowSec).toBeGreaterThan(0);
		}
		expect(RATE_LIMITS.loginByAccount.limit).toBeLessThanOrEqual(RATE_LIMITS.loginByIp.limit);
	});
});
