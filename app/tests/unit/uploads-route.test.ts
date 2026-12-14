/**
 * /uploads/[...path] (release blocker): the route that serves UPLOAD_DIR.
 * Runs the real handlers against a temporary upload directory; only the
 * brand_settings lookup is faked, so every access mode can be exercised.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const ctx = vi.hoisted(() => ({
	env: { SESSION_SECRET: 'uploads-test-session-secret-0123456789' } as Record<string, string>,
	settings: null as Record<string, unknown> | null,
	shareLinks: [] as Record<string, unknown>[],
	/** The asset whose stored original is requested; null for plain previews. */
	original: null as Record<string, unknown> | null,
	assetBlocks: [] as Record<string, unknown>[],
	blockRef: [] as unknown[],
	pageRef: [] as unknown[],
	brandRef: [] as unknown[],
	canDownload: false,
}));

vi.mock('$env/dynamic/private', () => ({ env: ctx.env }));
vi.mock('$server/auth', () => ({ verifyPassword: async () => false }));
vi.mock('$server/permissions', () => ({ can: async () => ctx.canDownload }));
// Mirrors the query shapes of the real code: `where()` can be awaited directly
// (brand settings, published-block scan) or continued with `.limit()` (original
// lookup, share link, "is it referenced" probes); `innerJoin()` sits before it.
vi.mock('$db', async () => {
	const schema = await import('../../src/lib/db/schema');
	const rowsFor = (table: unknown, limited: boolean): unknown[] => {
		if (table === schema.brandSettings) {
			return limited ? ctx.brandRef : ctx.settings ? [ctx.settings] : [];
		}
		if (table === schema.shareLinks) return ctx.shareLinks;
		if (table === schema.assets) return ctx.original ? [ctx.original] : [];
		if (table === schema.assetVersions) return [];
		if (table === schema.manualBlocks) return limited ? ctx.blockRef : ctx.assetBlocks;
		if (table === schema.manualPages) return ctx.pageRef;
		return [];
	};
	const query = (table: unknown) => {
		const where = () => {
			const direct = Promise.resolve(rowsFor(table, false));
			return Object.assign(direct, { limit: async () => rowsFor(table, true) });
		};
		const chain = { where, innerJoin: () => chain };
		return chain;
	};
	return { db: { select: () => ({ from: (table: unknown) => query(table) }) } };
});

import { manualAccessGrant, MANUAL_ACCESS_COOKIE, MANUAL_SHARE_COOKIE, hashShareToken, newShareToken } from '../../src/lib/server/manual-access';

type Handler = (event: never) => Promise<Response>;
let GET: Handler;
let HEAD: Handler;
let uploadDir: string;

// Smallest valid WebP header (RIFF....WEBPVP8 ) followed by arbitrary payload bytes
const THUMB = Buffer.concat([
	Buffer.from('RIFF'), Buffer.from([0x1a, 0, 0, 0]), Buffer.from('WEBPVP8 '),
	Buffer.from([0x0e, 0, 0, 0, 0x30, 0x01, 0x00, 0x9d, 0x01, 0x2a, 0x01, 0x00, 0x01, 0x00]),
]);
const THUMB_PATH = 'assets/2026/12/logo_thumb.webp';
const PASSWORD_HASH = '$2b$10$fakehashforuploadstestfakehashforuploadstest012';

type User = { role: string; email: string } | null;

function event(path: string, { user = null, cookie, share }: { user?: (User & { id?: string }) | null; cookie?: string; share?: string } = {}) {
	return {
		params: { path },
		locals: { user },
		cookies: {
			get: (name: string) => (name === MANUAL_ACCESS_COOKIE ? cookie : name === MANUAL_SHARE_COOKIE ? share : undefined),
		},
		request: new Request(`http://localhost/uploads/${path}`),
		url: new URL(`http://localhost/uploads/${path}`),
	} as never;
}

async function status(promise: Promise<Response>): Promise<number> {
	return promise.then((r) => r.status, (e: { status?: number }) => {
		if (typeof e?.status !== 'number') throw e;
		return e.status;
	});
}

beforeAll(async () => {
	uploadDir = await mkdtemp(join(tmpdir(), 'brandywine-uploads-'));
	ctx.env.UPLOAD_DIR = uploadDir;
	await mkdir(join(uploadDir, 'assets/2026/12'), { recursive: true });
	await writeFile(join(uploadDir, THUMB_PATH), THUMB);
	await writeFile(join(uploadDir, 'assets/2026/12/mark.svg'), '<svg xmlns="http://www.w3.org/2000/svg"/>');
	await writeFile(join(uploadDir, 'assets/2026/12/notes.unknownext'), 'x');
	// Loaded after UPLOAD_DIR is set: the route reads it once at import time
	({ GET, HEAD } = (await import('../../src/routes/uploads/[...path]/+server')) as unknown as { GET: Handler; HEAD: Handler });
});

afterAll(async () => {
	await rm(uploadDir, { recursive: true, force: true });
});

beforeEach(() => {
	ctx.settings = { id: 1, accessMode: 'public', accessPassword: null, emailWhitelist: null };
	ctx.shareLinks = [];
	ctx.original = null;
	ctx.assetBlocks = [];
	ctx.blockRef = [];
	ctx.pageRef = [];
	ctx.brandRef = [];
	ctx.canDownload = false;
});

describe('uploads route — delivery', () => {
	it('streams a thumbnail with its MIME type, exact bytes and public caching', async () => {
		const res = await GET(event(THUMB_PATH));
		expect(res.status).toBe(200);
		expect(res.headers.get('content-type')).toBe('image/webp');
		expect(res.headers.get('content-length')).toBe(String(THUMB.length));
		expect(res.headers.get('x-content-type-options')).toBe('nosniff');
		expect(res.headers.get('cache-control')).toBe('public, max-age=31536000, immutable');
		expect(res.body).toBeInstanceOf(ReadableStream);
		expect(Buffer.from(await res.arrayBuffer()).equals(THUMB)).toBe(true);
	});

	it('answers HEAD with the same headers and no body', async () => {
		const res = await HEAD(event(THUMB_PATH));
		expect(res.status).toBe(200);
		expect(res.headers.get('content-type')).toBe('image/webp');
		expect(res.headers.get('content-length')).toBe(String(THUMB.length));
		expect(res.body).toBeNull();
	});

	it('sandboxes SVG and falls back to octet-stream for unknown types', async () => {
		const svg = await GET(event('assets/2026/12/mark.svg'));
		expect(svg.headers.get('content-type')).toBe('image/svg+xml');
		expect(svg.headers.get('content-security-policy')).toContain('sandbox');
		await svg.body?.cancel();

		const other = await GET(event('assets/2026/12/notes.unknownext'));
		expect(other.headers.get('content-type')).toBe('application/octet-stream');
		await other.body?.cancel();
	});

	it('returns 404 for missing files and directories, for GET and HEAD', async () => {
		expect(await status(GET(event('assets/2026/12/missing_thumb.webp')))).toBe(404);
		expect(await status(HEAD(event('assets/2026/12/missing_thumb.webp')))).toBe(404);
		expect(await status(GET(event('assets/2026/12')))).toBe(404);
	});

	it('rejects paths outside UPLOAD_DIR', async () => {
		expect(await status(GET(event('../etc/passwd')))).toBe(400);
		expect(await status(GET(event('assets/../../outside.webp')))).toBe(400);
		expect(await status(GET(event('')))).toBe(400);
		expect(await status(GET(event('a\0b.webp')))).toBe(400);
	});
});

describe('uploads route — protected manual', () => {
	it('denies a password-protected manual without a valid grant, before touching the file system', async () => {
		ctx.settings = { id: 1, accessMode: 'password', accessPassword: PASSWORD_HASH, emailWhitelist: null };
		expect(await status(GET(event(THUMB_PATH)))).toBe(403);
		expect(await status(HEAD(event(THUMB_PATH)))).toBe(403);
		expect(await status(GET(event(THUMB_PATH, { cookie: 'forged' })))).toBe(403);
		// Existence of a file is not revealed either
		expect(await status(GET(event('assets/2026/12/missing_thumb.webp')))).toBe(403);
	});

	it('delivers to a valid grant with private, no-store caching', async () => {
		ctx.settings = { id: 1, accessMode: 'password', accessPassword: PASSWORD_HASH, emailWhitelist: null };
		const cookie = manualAccessGrant(PASSWORD_HASH, ctx.env.SESSION_SECRET);

		const res = await GET(event(THUMB_PATH, { cookie }));
		expect(res.status).toBe(200);
		expect(res.headers.get('content-type')).toBe('image/webp');
		expect(res.headers.get('cache-control')).toBe('private, no-store');
		expect(Buffer.from(await res.arrayBuffer()).equals(THUMB)).toBe(true);

		const head = await HEAD(event(THUMB_PATH, { cookie }));
		expect(head.status).toBe(200);
		expect(head.headers.get('cache-control')).toBe('private, no-store');
	});

	it('applies the email whitelist and token modes', async () => {
		ctx.settings = { id: 1, accessMode: 'email_whitelist', accessPassword: null, emailWhitelist: ['*@acme.test'] };
		expect(await status(GET(event(THUMB_PATH)))).toBe(403);
		expect(await status(GET(event(THUMB_PATH, { user: { role: 'viewer', email: 'x@other.test' } })))).toBe(403);
		const allowed = await GET(event(THUMB_PATH, { user: { role: 'viewer', email: 'x@acme.test' } }));
		expect(allowed.status).toBe(200);
		expect(allowed.headers.get('cache-control')).toBe('private, no-store');
		await allowed.body?.cancel();

		ctx.settings = { id: 1, accessMode: 'token', accessPassword: null, emailWhitelist: null };
		expect(await status(GET(event(THUMB_PATH)))).toBe(403);
	});

	it('token mode: a viewer account alone does not replace a share link', async () => {
		ctx.settings = { id: 1, accessMode: 'token', accessPassword: null, emailWhitelist: null };
		expect(await status(GET(event(THUMB_PATH, { user: { role: 'viewer', email: 'x@acme.test' } })))).toBe(403);
	});
});

describe('uploads route — share links (token mode)', () => {
	const live = () => [{ id: 'l1', assetId: null, expiresAt: new Date(Date.now() + 60_000) }];
	beforeEach(() => {
		ctx.settings = { id: 1, accessMode: 'token', accessPassword: null, emailWhitelist: null };
	});

	it('serves a thumbnail to an active link, never publicly cached', async () => {
		const share = newShareToken();
		ctx.shareLinks = live();
		const res = await GET(event(THUMB_PATH, { share }));
		expect(res.status).toBe(200);
		expect(res.headers.get('cache-control')).toBe('private, no-store');
		expect(Buffer.from(await res.arrayBuffer()).equals(THUMB)).toBe(true);
	});

	it('denies after the link is revoked (row gone) on the very next request', async () => {
		const share = newShareToken();
		ctx.shareLinks = live();
		expect(await status(HEAD(event(THUMB_PATH, { share })))).toBe(200);
		ctx.shareLinks = [];
		expect(await status(GET(event(THUMB_PATH, { share })))).toBe(403);
		expect(await status(HEAD(event(THUMB_PATH, { share })))).toBe(403);
	});

	it('denies expired links, links without expiry, asset links and malformed tokens', async () => {
		const share = newShareToken();
		ctx.shareLinks = [{ id: 'l', assetId: null, expiresAt: new Date(Date.now() - 1000) }];
		expect(await status(GET(event(THUMB_PATH, { share })))).toBe(403);
		ctx.shareLinks = [{ id: 'l', assetId: null, expiresAt: null }];
		expect(await status(GET(event(THUMB_PATH, { share })))).toBe(403);
		ctx.shareLinks = [{ id: 'l', assetId: 'a1', expiresAt: new Date(Date.now() + 60_000) }];
		expect(await status(GET(event(THUMB_PATH, { share })))).toBe(403);
		ctx.shareLinks = live();
		expect(await status(GET(event(THUMB_PATH, { share: 'short' })))).toBe(403);
	});

	it('a link does not open the manual once the mode is no longer token', async () => {
		ctx.shareLinks = live();
		ctx.settings = { id: 1, accessMode: 'password', accessPassword: PASSWORD_HASH, emailWhitelist: null };
		expect(await status(GET(event(THUMB_PATH, { share: newShareToken() })))).toBe(403);
	});

	it('stores only a SHA-256 of the token', () => {
		const token = newShareToken();
		expect(hashShareToken(token)).toMatch(/^[0-9a-f]{64}$/);
		expect(hashShareToken(token)).not.toContain(token);
	});
});

describe('uploads route — originals', () => {
	const ORIGINAL_PATH = 'assets/2026/12/logo.png';
	const member = { id: 'm1', role: 'viewer', email: 'm@acme.test' };
	beforeAll(async () => {
		await writeFile(join(uploadDir, ORIGINAL_PATH), 'PNGDATA');
	});
	beforeEach(() => {
		ctx.original = { assetId: 'a1', storagePath: ORIGINAL_PATH, mime: 'image/png', folderId: 'f1', tags: null };
	});

	it('refuses a reader when the manual does not publish the original, but still serves the thumbnail', async () => {
		expect(await status(GET(event(ORIGINAL_PATH)))).toBe(403);
		expect(await status(HEAD(event(ORIGINAL_PATH)))).toBe(403);
		ctx.original = null;
		expect(await status(GET(event(THUMB_PATH)))).toBe(200);
	});

	it('serves a published original with short public caching (not immutable)', async () => {
		ctx.blockRef = [{ id: 'b1' }];
		const res = await GET(event(ORIGINAL_PATH));
		expect(res.status).toBe(200);
		expect(res.headers.get('cache-control')).toBe('public, max-age=300');
		await res.body?.cancel();
	});

	it('publishes via an enabled asset block whose selection matches', async () => {
		ctx.assetBlocks = [{ type: 'download', config: {} }];
		expect(await status(GET(event(ORIGINAL_PATH)))).toBe(200);
		ctx.assetBlocks = [{ type: 'download', config: { folderId: 'other' } }];
		expect(await status(GET(event(ORIGINAL_PATH)))).toBe(403);
	});

	it('maintainers always get the original, privately cached', async () => {
		for (const role of ['admin', 'editor']) {
			const res = await GET(event(ORIGINAL_PATH, { user: { id: role, role, email: `${role}@acme.test` } }));
			expect(res.status).toBe(200);
			expect(res.headers.get('cache-control')).toBe('private, no-store');
			await res.body?.cancel();
		}
	});

	it('members need the folder download permission or a published original', async () => {
		expect(await status(GET(event(ORIGINAL_PATH, { user: member })))).toBe(403);
		ctx.canDownload = true;
		const res = await GET(event(ORIGINAL_PATH, { user: member }));
		expect(res.status).toBe(200);
		expect(res.headers.get('cache-control')).toBe('private, no-store');
		await res.body?.cancel();
	});

	it('token mode: link grants previews but not an unpublished original; revoking removes even published ones', async () => {
		ctx.settings = { id: 1, accessMode: 'token', accessPassword: null, emailWhitelist: null };
		const share = newShareToken();
		ctx.shareLinks = [{ id: 'l1', assetId: null, expiresAt: new Date(Date.now() + 60_000) }];
		ctx.original = null;
		const preview = await GET(event(THUMB_PATH, { share }));
		expect(preview.status).toBe(200);
		await preview.body?.cancel();
		ctx.original = { assetId: 'a1', storagePath: ORIGINAL_PATH, mime: 'image/png', folderId: 'f1', tags: null };
		expect(await status(GET(event(ORIGINAL_PATH, { share })))).toBe(403);

		ctx.blockRef = [{ id: 'b1' }];
		const res = await GET(event(ORIGINAL_PATH, { share }));
		expect(res.status).toBe(200);
		expect(res.headers.get('cache-control')).toBe('private, no-store');
		await res.body?.cancel();

		ctx.shareLinks = [];
		expect(await status(GET(event(ORIGINAL_PATH, { share })))).toBe(403);
	});

	it('lets maintainers through a password-protected manual (previews)', async () => {
		ctx.original = null;
		ctx.settings = { id: 1, accessMode: 'password', accessPassword: PASSWORD_HASH, emailWhitelist: null };
		for (const role of ['admin', 'editor']) {
			const res = await GET(event(THUMB_PATH, { user: { role, email: `${role}@acme.test` } }));
			expect(res.status).toBe(200);
			expect(res.headers.get('cache-control')).toBe('private, no-store');
			expect(Buffer.from(await res.arrayBuffer()).equals(THUMB)).toBe(true);
		}
	});
});
