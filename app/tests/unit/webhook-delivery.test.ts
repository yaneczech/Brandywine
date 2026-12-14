/**
 * K8: an unreachable or failing webhook is traceable — the stored status names
 * the event and the cause, the server log names the webhook (host only), and a
 * failure never throws into the code that emitted the event.
 * fetch and the database are faked.
 */
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';

const ctx = vi.hoisted(() => ({
	hooks: [] as Record<string, unknown>[],
	updates: [] as Record<string, unknown>[],
	failUpdate: false,
}));

vi.mock('$db', () => ({
	db: {
		select: () => ({ from: () => ({ where: () => Promise.resolve(ctx.hooks) }) }),
		update: () => ({
			set: (values: Record<string, unknown>) => ({
				where: async () => {
					if (ctx.failUpdate) throw new Error('database is locked');
					ctx.updates.push(values);
				},
			}),
		}),
	},
}));

import { deliver, deliverToWebhooks, describeDeliveryFailure } from '../../src/lib/server/webhooks';

const hook = (id: string, url: string, events: string[] = []) =>
	({ id, url, secret: 'secret', events, enabled: true, lastStatus: null, lastError: null, lastDeliveredAt: null, createdAt: new Date() }) as unknown as Parameters<typeof deliver>[0];

const fetchMock = vi.fn<typeof fetch>();
let warn: MockInstance<typeof console.warn>;
let errorLog: MockInstance<typeof console.error>;

beforeEach(() => {
	ctx.hooks = [];
	ctx.updates = [];
	ctx.failUpdate = false;
	fetchMock.mockReset();
	vi.stubGlobal('fetch', fetchMock);
	warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
	errorLog = vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
});

describe('describeDeliveryFailure', () => {
	it('names HTTP errors, unfollowed redirects, timeouts and network codes', () => {
		expect(describeDeliveryFailure({ status: 503 })).toBe('HTTP 503');
		expect(describeDeliveryFailure({ status: 302 })).toBe('HTTP 302 (redirects are not followed)');
		expect(describeDeliveryFailure({ thrown: new DOMException('The operation was aborted due to timeout', 'TimeoutError') }))
			.toBe('No response within 5 s');
		expect(describeDeliveryFailure({ thrown: new TypeError('fetch failed', { cause: { code: 'ECONNREFUSED' } }) }))
			.toBe('fetch failed (ECONNREFUSED)');
		expect(describeDeliveryFailure({ thrown: 'odd' })).toBe('odd');
		expect(describeDeliveryFailure({ thrown: new Error('x'.repeat(1000)) })).toHaveLength(300);
	});
});

describe('deliver', () => {
	it('records a failed delivery with the event and logs the host, not the URL path', async () => {
		fetchMock.mockResolvedValue(new Response('down', { status: 503 }));
		const result = await deliver(hook('h1', 'https://hooks.example.com/secret-token'), 'page.saved', {});
		expect(result).toEqual({ status: 503, error: 'HTTP 503' });
		expect(ctx.updates).toEqual([expect.objectContaining({ lastStatus: 503, lastError: 'page.saved: HTTP 503' })]);
		expect(warn).toHaveBeenCalledWith('[webhooks] page.saved → webhook h1 (hooks.example.com) failed: HTTP 503');
		expect(String(warn.mock.calls[0][0])).not.toContain('secret-token');
	});

	it('records an unreachable endpoint with its network error code', async () => {
		fetchMock.mockRejectedValue(new TypeError('fetch failed', { cause: { code: 'ENOTFOUND' } }));
		const result = await deliver(hook('h1', 'https://nowhere.invalid/hook'), 'asset.created', {});
		expect(result).toEqual({ status: 0, error: 'fetch failed (ENOTFOUND)' });
		expect(ctx.updates[0]).toMatchObject({ lastStatus: 0, lastError: 'asset.created: fetch failed (ENOTFOUND)' });
	});

	it('clears the error after a successful delivery and logs nothing', async () => {
		fetchMock.mockResolvedValue(new Response(null, { status: 204 }));
		expect(await deliver(hook('h1', 'https://hooks.example.com/'), 'ping', {})).toEqual({ status: 204, error: null });
		expect(ctx.updates[0]).toMatchObject({ lastStatus: 204, lastError: null });
		expect(warn).not.toHaveBeenCalled();
	});

	it('still returns the outcome when the status cannot be stored', async () => {
		ctx.failUpdate = true;
		fetchMock.mockResolvedValue(new Response('', { status: 500 }));
		await expect(deliver(hook('h1', 'https://hooks.example.com/'), 'ping', {})).resolves.toEqual({ status: 500, error: 'HTTP 500' });
		expect(errorLog).toHaveBeenCalledWith(expect.stringContaining('could not record the delivery result of webhook h1'), expect.any(Error));
	});
});

describe('deliverToWebhooks', () => {
	it('one failing webhook neither blocks the others nor throws', async () => {
		ctx.hooks = [
			hook('down', 'https://down.example.com/'),
			hook('up', 'https://up.example.com/'),
			hook('other', 'https://other.example.com/', ['asset.created']),
		];
		fetchMock.mockImplementation(async (url) =>
			String(url).includes('down') ? Promise.reject(new TypeError('fetch failed', { cause: { code: 'ECONNREFUSED' } })) : new Response(null, { status: 200 }));
		await expect(deliverToWebhooks('page.saved', {})).resolves.toBeUndefined();
		expect(fetchMock).toHaveBeenCalledTimes(2); // "other" does not subscribe to page.saved
		expect(ctx.updates.map((u) => u.lastError).sort()).toEqual(['page.saved: fetch failed (ECONNREFUSED)', null].sort());
	});
});
