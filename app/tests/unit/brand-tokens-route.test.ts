/**
 * /api/brand/tokens.json: colour tokens are manual content, so the endpoint
 * uses the same gate as /api/manual/export.md (canReadManual) and is never
 * cached. The database is faked; the access logic is the real one.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const ctx = vi.hoisted(() => ({
	env: { SESSION_SECRET: 'tokens-test-session-secret-0123456789' } as Record<string, string>,
	settings: null as Record<string, unknown> | null,
	colors: [] as { id: string; name: string; hex: string; paletteId: string | null; cmyk: null }[],
	colorReads: 0,
}));

vi.mock('$env/dynamic/private', () => ({ env: ctx.env }));
vi.mock('$server/auth', () => ({ verifyPassword: async () => false }));
vi.mock('$db', async () => {
	const schema = await import('$db/schema');
	return {
		db: {
			select: () => ({
				from: (table: unknown) => {
					if (table === schema.brandSettings) {
						return { where: async () => (ctx.settings ? [ctx.settings] : []) };
					}
					if (table === schema.colors) {
						ctx.colorReads++;
						return { orderBy: async () => ctx.colors };
					}
					if (table === schema.colorPalettes) return { orderBy: async () => [] };
					throw new Error('unexpected table in tokens.json test');
				},
			}),
		},
	};
});

import { GET } from '../../src/routes/api/brand/tokens.json/+server';
import { manualAccessGrant, MANUAL_ACCESS_COOKIE } from '../../src/lib/server/manual-access';

const PASSWORD_HASH = '$2b$10$fakehashfortokenstestfakehashfortokenstest0123';
type User = { role: string; email: string } | null;
type Event = Parameters<typeof GET>[0];

function event({ user = null, cookie }: { user?: User; cookie?: string } = {}): Event {
	return {
		locals: { user },
		cookies: { get: (name: string) => (name === MANUAL_ACCESS_COOKIE ? cookie : undefined) },
		request: new Request('http://localhost/api/brand/tokens.json'),
		url: new URL('http://localhost/api/brand/tokens.json'),
	} as unknown as Event;
}

async function status(response: Response | Promise<Response>): Promise<number> {
	return Promise.resolve(response).then((r) => r.status, (e: { status?: number }) => {
		if (typeof e?.status !== 'number') throw e;
		return e.status;
	});
}

const ext = (id: string, name: string, cmyk: Record<string, number>) => ({
	'app.brandywine': { id, name, paletteId: null, palette: null, cmyk, cmykSource: 'derived' },
});
const EXPECTED = {
	color: {
		'brand-red': { $value: '#aa3300', $type: 'color', $extensions: ext('red', 'Brand Red', { c: 0, m: 70, y: 100, k: 33 }) },
		ink: { $value: '#1a1a1a', $type: 'color', $extensions: ext('ink', 'Ink', { c: 0, m: 0, y: 0, k: 90 }) },
	},
};

beforeEach(() => {
	ctx.settings = { id: 1, accessMode: 'public', accessPassword: null, emailWhitelist: null };
	ctx.colors = [
		{ id: 'red', name: 'Brand Red', hex: '#aa3300', paletteId: null, cmyk: null },
		{ id: 'ink', name: 'Ink', hex: '#1a1a1a', paletteId: null, cmyk: null },
	];
	ctx.colorReads = 0;
});

describe('tokens.json', () => {
	it('serves tokens for a public manual with private, no-store caching', async () => {
		const res = await GET(event());
		expect(res.status).toBe(200);
		expect(res.headers.get('content-type')).toContain('application/json');
		expect(res.headers.get('cache-control')).toBe('private, no-store');
		expect(await res.json()).toEqual(EXPECTED);
	});

	it('denies a protected manual without access and reads no colours', async () => {
		ctx.settings = { id: 1, accessMode: 'password', accessPassword: PASSWORD_HASH, emailWhitelist: null };
		expect(await status(GET(event()))).toBe(403);
		expect(await status(GET(event({ cookie: 'forged' })))).toBe(403);

		ctx.settings = { id: 1, accessMode: 'email_whitelist', accessPassword: null, emailWhitelist: ['*@acme.test'] };
		expect(await status(GET(event({ user: { role: 'viewer', email: 'x@other.test' } })))).toBe(403);

		ctx.settings = { id: 1, accessMode: 'token', accessPassword: null, emailWhitelist: null };
		expect(await status(GET(event()))).toBe(403);

		expect(ctx.colorReads).toBe(0);
	});

	it('serves a protected manual to authorised readers, never cacheable', async () => {
		ctx.settings = { id: 1, accessMode: 'password', accessPassword: PASSWORD_HASH, emailWhitelist: null };
		const cookie = manualAccessGrant(PASSWORD_HASH, ctx.env.SESSION_SECRET);
		const granted = await GET(event({ cookie }));
		expect(granted.status).toBe(200);
		expect(granted.headers.get('cache-control')).toBe('private, no-store');
		expect(await granted.json()).toEqual(EXPECTED);

		ctx.settings = { id: 1, accessMode: 'email_whitelist', accessPassword: null, emailWhitelist: ['*@acme.test'] };
		const listed = await GET(event({ user: { role: 'viewer', email: 'x@acme.test' } }));
		expect(listed.status).toBe(200);
		expect(await listed.json()).toEqual(EXPECTED);

		const maintainer = await GET(event({ user: { role: 'editor', email: 'e@elsewhere.test' } }));
		expect(maintainer.status).toBe(200);
		expect(maintainer.headers.get('cache-control')).toBe('private, no-store');
	});
});
