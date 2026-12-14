/**
 * (manual)/+layout.server.ts (A02): the live manual uses the shared
 * hasManualViewAccess decision, so maintainers get in exactly as they do for
 * exports, while denied readers keep their redirects / 403s. The database is
 * faked; the access logic is the real one.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const ctx = vi.hoisted(() => ({
	env: { SESSION_SECRET: 'layout-test-session-secret-0123456789' } as Record<string, string>,
	settings: null as Record<string, unknown> | null,
	pageReads: 0,
	shareLinks: [] as Record<string, unknown>[],
}));

vi.mock('$env/dynamic/private', () => ({ env: ctx.env }));
vi.mock('$server/auth', () => ({ verifyPassword: async () => false }));
vi.mock('$server/manual-fonts', () => ({ loadManualFonts: async () => ({}) }));
vi.mock('$lib/db', async () => {
	const schema = await import('$lib/db/schema');
	return {
		db: {
			select: () => ({
				from: (table: unknown) => {
					if (table === schema.brandSettings) {
						return { where: async () => (ctx.settings ? [ctx.settings] : []) };
					}
					if (table === schema.manualPages) {
						ctx.pageReads++;
						return { where: () => ({ orderBy: async () => [] }) };
					}
					if (table === schema.shareLinks) {
						return { where: () => ({ limit: async () => ctx.shareLinks }) };
					}
					throw new Error('unexpected table in manual layout test');
				},
			}),
		},
	};
});

import { load } from '../../src/routes/(manual)/+layout.server';
import {
	manualAccessGrant, MANUAL_ACCESS_COOKIE, MANUAL_SHARE_COOKIE, newShareToken,
} from '../../src/lib/server/manual-access';

const PASSWORD_HASH = '$2b$10$fakehashforlayouttestfakehashforlayouttest01234';
type User = { role: string; email: string } | null;
type Outcome = { kind: 'ok' } | { kind: 'redirect'; status: number; location: string } | { kind: 'error'; status: number };

async function run({ user = null, cookie, share, path = '/brand/colors?x=1' }: { user?: User; cookie?: string; share?: string; path?: string } = {}): Promise<Outcome> {
	const url = new URL(`http://localhost${path}`);
	const event = {
		locals: { user },
		cookies: {
			get: (name: string) => (name === MANUAL_ACCESS_COOKIE ? cookie : name === MANUAL_SHARE_COOKIE ? share : undefined),
		},
		url,
	};
	try {
		await load(event as never);
		return { kind: 'ok' };
	} catch (e) {
		const thrown = e as { status?: number; location?: string };
		if (typeof thrown?.status !== 'number') throw e;
		if (typeof thrown.location === 'string') return { kind: 'redirect', status: thrown.status, location: thrown.location };
		return { kind: 'error', status: thrown.status };
	}
}

const settings = (accessMode: string, extra: Record<string, unknown> = {}) => ({
	id: 1, accessMode, accessPassword: null, emailWhitelist: null, manualNumbering: false,
	manualHeadingFontId: null, manualBodyFontId: null, ...extra,
});

const admin = { role: 'admin', email: 'admin@elsewhere.test' };
const editor = { role: 'editor', email: 'editor@elsewhere.test' };
const viewer = { role: 'viewer', email: 'viewer@other.test' };

beforeEach(() => {
	ctx.settings = settings('public');
	ctx.pageReads = 0;
	ctx.shareLinks = [];
});

describe('manual layout — maintainers', () => {
	it('lets admin and editor into a password-protected manual without a grant', async () => {
		ctx.settings = settings('password', { accessPassword: PASSWORD_HASH });
		expect(await run({ user: admin })).toEqual({ kind: 'ok' });
		expect(await run({ user: editor })).toEqual({ kind: 'ok' });
	});

	it('lets admin and editor into email-whitelist and token manuals', async () => {
		ctx.settings = settings('email_whitelist', { emailWhitelist: ['*@acme.test'] });
		expect(await run({ user: admin })).toEqual({ kind: 'ok' });
		expect(await run({ user: editor })).toEqual({ kind: 'ok' });

		ctx.settings = settings('token');
		expect(await run({ user: admin })).toEqual({ kind: 'ok' });
		expect(await run({ user: editor })).toEqual({ kind: 'ok' });
	});
});

describe('manual layout — readers', () => {
	it('serves a public manual (and a missing settings row) to anyone', async () => {
		expect(await run()).toEqual({ kind: 'ok' });
		ctx.settings = null;
		expect(await run()).toEqual({ kind: 'ok' });
	});

	it('redirects password readers without a valid grant to /access with the return path', async () => {
		ctx.settings = settings('password', { accessPassword: PASSWORD_HASH });
		const expected = { kind: 'redirect', status: 302, location: `/access?return=${encodeURIComponent('/brand/colors?x=1')}` };
		expect(await run()).toEqual(expected);
		expect(await run({ cookie: 'forged' })).toEqual(expected);
		// A signed-in non-maintainer still needs the password grant
		expect(await run({ user: viewer })).toEqual(expected);
		expect(ctx.pageReads).toBe(0);
	});

	it('admits a password reader with a valid grant', async () => {
		ctx.settings = settings('password', { accessPassword: PASSWORD_HASH });
		const cookie = manualAccessGrant(PASSWORD_HASH, ctx.env.SESSION_SECRET);
		expect(await run({ cookie })).toEqual({ kind: 'ok' });
	});

	it('redirects anonymous email-whitelist readers to login and 403s unlisted emails', async () => {
		ctx.settings = settings('email_whitelist', { emailWhitelist: ['*@acme.test'] });
		expect(await run()).toEqual({
			kind: 'redirect', status: 302, location: `/admin/login?redirect=${encodeURIComponent('/brand/colors?x=1')}`,
		});
		expect(await run({ user: viewer })).toEqual({ kind: 'error', status: 403 });
		expect(await run({ user: { role: 'viewer', email: 'x@acme.test' } })).toEqual({ kind: 'ok' });
		expect(ctx.pageReads).toBe(1);
	});

	it('token mode: only a valid share link admits readers; membership alone does not', async () => {
		ctx.settings = settings('token');
		const toAccess = { kind: 'redirect', status: 302, location: `/access?return=${encodeURIComponent('/brand/colors?x=1')}` };
		const share = newShareToken();
		expect(await run()).toEqual(toAccess);
		expect(await run({ user: viewer })).toEqual(toAccess);
		// Cookie present, but no matching row (unknown or revoked link)
		expect(await run({ share })).toEqual(toAccess);
		expect(ctx.pageReads).toBe(0);

		ctx.shareLinks = [{ id: 'l1', assetId: null, expiresAt: new Date(Date.now() + 60_000) }];
		expect(await run({ share })).toEqual({ kind: 'ok' });
		expect(await run({ share, user: viewer })).toEqual({ kind: 'ok' });
		// Malformed cookies never reach the database row
		expect(await run({ share: 'not-a-token' })).toEqual(toAccess);
	});

	it('token mode: expired links and links bound to an asset are refused', async () => {
		ctx.settings = settings('token');
		const share = newShareToken();
		ctx.shareLinks = [{ id: 'l1', assetId: null, expiresAt: new Date(Date.now() - 1000) }];
		expect((await run({ share })).kind).toBe('redirect');
		ctx.shareLinks = [{ id: 'l2', assetId: null, expiresAt: null }];
		expect((await run({ share })).kind).toBe('redirect');
	});

	it('a share link does not open a manual in another mode', async () => {
		ctx.settings = settings('password', { accessPassword: PASSWORD_HASH });
		ctx.shareLinks = [{ id: 'l1', assetId: null, expiresAt: new Date(Date.now() + 60_000) }];
		expect((await run({ share: newShareToken() })).kind).toBe('redirect');
	});
});
