/**
 * PATCH /api/settings (K2): token mode is admitted through expiring, revocable
 * manual share links, so any mode may switch into it. Installations already in
 * token mode can save unrelated settings, re-send their mode and switch away.
 * The database is faked.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const ctx = vi.hoisted(() => ({
	existing: null as Record<string, unknown> | null,
	writes: [] as Record<string, unknown>[],
}));

vi.mock('$server/auth', () => ({ hashPassword: async (p: string) => `hashed:${p}` }));
vi.mock('$server/events', () => ({ emit: () => {} }));
vi.mock('$lib/server/lang-cache', () => ({ invalidateLangCache: () => {} }));
vi.mock('$lib/db', () => ({
	db: {
		select: () => ({
			from: () => ({ where: async () => (ctx.existing ? [ctx.existing] : []) }),
		}),
		insert: () => ({
			values: (values: Record<string, unknown>) => ({
				onConflictDoUpdate: ({ set }: { set: Record<string, unknown> }) => ({
					returning: async () => {
						ctx.writes.push(set);
						return [{ ...(ctx.existing ?? {}), ...values, ...set }];
					},
				}),
			}),
		}),
	},
}));

import { PATCH } from '../../src/routes/api/settings/+server';

const admin = { id: 'u1', role: 'admin', email: 'admin@acme.test' };

async function patch(body: unknown, user: unknown = admin): Promise<{ status: number; json?: Record<string, unknown> }> {
	const event = {
		locals: { user },
		request: new Request('http://localhost/api/settings', {
			method: 'PATCH',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify(body),
		}),
	};
	try {
		const res = await PATCH(event as never);
		return { status: res.status, json: await res.json() };
	} catch (e) {
		const thrown = e as { status?: number };
		if (typeof thrown?.status !== 'number') throw e;
		return { status: thrown.status };
	}
}

const row = (accessMode: string, extra: Record<string, unknown> = {}) => ({
	id: 1, accessMode, accessPassword: null, emailWhitelist: null, systemName: 'Brandywine', ...extra,
});

beforeEach(() => {
	ctx.existing = row('public');
	ctx.writes = [];
});

describe('settings — transitions into token mode', () => {
	// Token mode is backed by expiring, revocable share links (/api/share-links),
	// so entering it is allowed. Whether a reader gets in is decided per request
	// from the links (see uploads-route.test.ts), not by this endpoint.
	it('allows switching into token from any other mode and writes only the mode', async () => {
		for (const mode of ['public', 'email_whitelist']) {
			ctx.existing = row(mode);
			ctx.writes = [];
			const res = await patch({ accessMode: 'token' });
			expect(res.status).toBe(200);
			expect(res.json?.accessMode).toBe('token');
			expect(ctx.writes).toEqual([{ accessMode: 'token' }]);
		}
		ctx.existing = row('password', { accessPassword: 'hashed:x' });
		ctx.writes = [];
		expect((await patch({ accessMode: 'token', systemName: 'Other' })).status).toBe(200);
		expect(ctx.writes).toEqual([{ accessMode: 'token', systemName: 'Other' }]);
		ctx.existing = null;
		expect((await patch({ accessMode: 'token' })).status).toBe(200);
	});

	it('does not touch the stored password or whitelist when entering token mode', async () => {
		ctx.existing = row('password', { accessPassword: 'hashed:x', emailWhitelist: ['a@acme.test'] });
		await patch({ accessMode: 'token' });
		expect(Object.keys(ctx.writes[0])).toEqual(['accessMode']);
	});

	it('still validates unknown modes as before', async () => {
		expect((await patch({ accessMode: 'nope' })).status).toBe(400);
		expect(ctx.writes).toEqual([]);
	});
});

describe('settings — existing token installations', () => {
	beforeEach(() => {
		ctx.existing = row('token');
	});

	it('permits unrelated updates and leaves the mode untouched', async () => {
		const res = await patch({ systemName: 'Renamed' });
		expect(res.status).toBe(200);
		expect(ctx.writes).toEqual([{ systemName: 'Renamed' }]);
		expect(res.json?.accessMode).toBe('token');
	});

	it('accepts re-sending the current token mode alongside other fields', async () => {
		const res = await patch({ accessMode: 'token', systemName: 'Renamed' });
		expect(res.status).toBe(200);
		expect(res.json?.accessMode).toBe('token');
	});

	it('permits switching away from token', async () => {
		expect((await patch({ accessMode: 'public' })).status).toBe(200);
		expect((await patch({ accessMode: 'email_whitelist', emailWhitelist: ['*@acme.test'] })).status).toBe(200);
		expect((await patch({ accessMode: 'password', accessPassword: 'long-enough-pass' })).status).toBe(200);
		expect(ctx.writes.map((w) => w.accessMode)).toEqual(['public', 'email_whitelist', 'password']);
	});

	it('keeps the existing password precondition when switching to password', async () => {
		expect((await patch({ accessMode: 'password' })).status).toBe(400);
		expect(ctx.writes).toEqual([]);
	});
});

describe('settings — unchanged semantics', () => {
	it('allows other mode transitions and stays admin-only', async () => {
		expect((await patch({ accessMode: 'email_whitelist' })).status).toBe(200);
		expect((await patch({ accessMode: 'public' }, { id: 'e', role: 'editor', email: 'e@acme.test' })).status).toBe(403);
	});
});
