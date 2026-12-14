/**
 * Audit A07 for the MCP server and the manual search:
 * - get_colors reads colours and palettes only, after the access check —
 *   no pages, blocks, typography or asset library — with unchanged Markdown
 * - initialize reads only the brand settings
 * - search renders each page's Markdown once (also for the excerpts) and
 *   ranks exactly as before
 * The database is faked; the access logic is the real one.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const ctx = vi.hoisted(() => ({
	env: { SESSION_SECRET: 'mcp-test-session-secret-0123456789abcdef' } as Record<string, string>,
	settings: null as Record<string, unknown> | null,
	rows: new Map<string, unknown[]>(),
	reads: [] as string[],
	sanitized: 0,
}));

vi.mock('$env/dynamic/private', () => ({ env: ctx.env }));
vi.mock('$server/auth', () => ({ verifyPassword: async () => false }));
vi.mock('$lib/utils/sanitize-rich-html', async (importOriginal) => {
	const actual = await importOriginal<typeof import('../../src/lib/utils/sanitize-rich-html')>();
	return {
		...actual,
		sanitizeRichHtml: (value: unknown) => { ctx.sanitized++; return actual.sanitizeRichHtml(value); },
	};
});
vi.mock('$db', async () => {
	const { getTableName } = await import('drizzle-orm');
	return {
		db: {
			select: () => ({
				from: (table: Parameters<typeof getTableName>[0]) => {
					const name = getTableName(table);
					ctx.reads.push(name);
					const rows = name === 'brand_settings' ? (ctx.settings ? [ctx.settings] : []) : (ctx.rows.get(name) ?? []);
					const builder = {
						where: () => builder,
						orderBy: () => builder,
						then: (ok: (v: unknown[]) => unknown, fail?: (e: unknown) => unknown) => Promise.resolve(rows).then(ok, fail),
					};
					return builder;
				},
			}),
		},
	};
});

import { POST } from '../../src/routes/api/mcp/+server';
import { pageMarkdown, searchManual, type ManualSnapshot } from '../../src/lib/server/manual-export';

const PASSWORD_HASH = '$2b$10$fakehashformcptestfakehashformcptest012345678';
type Event = Parameters<typeof POST>[0];

function call(body: unknown): Promise<Response> {
	const url = new URL('http://localhost/api/mcp');
	return Promise.resolve(POST({
		request: new Request(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }),
		url,
		locals: { user: null },
		cookies: { get: () => undefined },
	} as unknown as Event));
}
const tool = (name: string, args: Record<string, unknown> = {}) =>
	call({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } });
const textOf = async (res: Response) => ((await res.json()) as { result: { content: { text: string }[] } }).result.content[0].text;

const COLORS = [
	{ id: 'red', name: 'Brand Red', hex: '#aa3300', rgb: { r: 170, g: 51, b: 0 }, cmyk: { c: 0, m: 70, y: 100, k: 33 }, hsl: null,
		pantoneRef: null, ralRef: null, productionRefs: [{ type: 'pantone', label: 'Pantone', value: '1675 C' }], paletteId: 'primary', order: 0 },
	{ id: 'ink', name: 'Ink', hex: '#1a1a1a', rgb: null, cmyk: null, hsl: null,
		pantoneRef: null, ralRef: 'RAL 9005', productionRefs: [], paletteId: null, order: 1 },
];
const PALETTES = [{ id: 'primary', name: 'Primary', order: 0 }];
const COLORS_MD = [
	'| Name | HEX | RGB | CMYK | Production |',
	'| --- | --- | --- | --- | --- |',
	'| Ink | #1A1A1A | 26, 26, 26 | 0 0 0 90 (derived from RGB) | RAL: RAL 9005 |',
	'',
	'**Primary**',
	'',
	'| Name | HEX | RGB | CMYK | Production |',
	'| --- | --- | --- | --- | --- |',
	'| Brand Red | #AA3300 | 170, 51, 0 | 0 70 100 33 (derived from RGB) | Pantone: 1675 C |',
].join('\n');

const page = (id: string, title: string, sortOrder: number) =>
	({ id, title, slug: id, parentId: null, isLanding: false, enabled: true, description: null, sortOrder });
const rich = (pageId: string, html: string) =>
	({ id: `b-${pageId}`, pageId, type: 'rich_text', enabled: true, anchor: null, sortOrder: 0, config: { content: [{ type: 'text', html }] } });
const PAGES = [page('logo', 'Logo', 0), page('colours', 'Colours', 1), page('voice', 'Voice', 2)];
const BLOCKS = [
	rich('logo', '<p>The brand logo needs clear space. Never stretch the logo.</p>'),
	rich('colours', '<p>Brand colours only. Červená is the main one.</p>'),
	rich('voice', '<p>Our brand voice is calm; it mentions the logo once.</p>'),
];

beforeEach(() => {
	ctx.settings = { id: 1, name: 'Acme', accessMode: 'public', accessPassword: null, emailWhitelist: null };
	ctx.rows = new Map<string, unknown[]>([
		['colors', COLORS], ['color_palettes', PALETTES], ['manual_pages', PAGES], ['manual_blocks', BLOCKS],
		['assets', [{ id: 'a1', filename: 'unrelated.jpg', mime: 'image/jpeg', storagePath: 'unrelated.jpg', folderId: null, tags: [] }]],
	]);
	ctx.reads = [];
	ctx.sanitized = 0;
});

describe('MCP get_colors', () => {
	it('reads only colours and palettes after the access check, with unchanged Markdown', async () => {
		const res = await tool('get_colors');
		expect(res.status).toBe(200);
		expect(await textOf(res)).toBe(COLORS_MD);
		expect(ctx.reads[0]).toBe('brand_settings');
		expect([...ctx.reads].sort()).toEqual(['brand_settings', 'color_palettes', 'colors']);
	});

	it('reads no colours when access is denied', async () => {
		ctx.settings = { id: 1, name: 'Acme', accessMode: 'password', accessPassword: PASSWORD_HASH, emailWhitelist: null };
		const res = await tool('get_colors');
		expect(res.status).toBe(403);
		expect(ctx.reads).toEqual(['brand_settings']);
	});

	it('keeps the empty-state message', async () => {
		ctx.rows.set('colors', []);
		expect(await textOf(await tool('get_colors'))).toBe('No colours defined.');
	});
});

describe('MCP handshake and unknown tools', () => {
	it('initialize reads only the brand settings', async () => {
		const res = await call({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18' } });
		const body = await res.json() as { result: { serverInfo: { title: string }; protocolVersion: string } };
		expect(body.result.serverInfo.title).toBe('Acme brand manual');
		expect(body.result.protocolVersion).toBe('2025-06-18');
		expect(new Set(ctx.reads)).toEqual(new Set(['brand_settings']));
	});

	it('an unknown tool loads nothing', async () => {
		const body = await (await tool('drop_everything')).json() as { error: { code: number } };
		expect(body.error.code).toBe(-32602);
		expect(ctx.reads).toEqual(['brand_settings']);
	});

	it('page tools still read the manual', async () => {
		expect(await textOf(await tool('get_page', { path: '/logo' }))).toContain('The brand logo needs clear space.');
		expect(ctx.reads).toEqual(expect.arrayContaining(['manual_pages', 'manual_blocks']));
	});
});

describe('search', () => {
	/** The algorithm before A07, kept verbatim as the reference. */
	function previousSearch(snap: ManualSnapshot, query: string, limit = 10) {
		const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
		const terms = norm(query).split(/\s+/).filter(Boolean);
		if (!terms.length) return [];
		return snap.pages
			.map((p) => {
				const text = norm(pageMarkdown(p, snap));
				const title = norm(p.title);
				const score = terms.reduce((sum, t) => sum + (title.includes(t) ? 5 : 0) + (text.split(t).length - 1), 0);
				return { page: p, score };
			})
			.filter((r) => r.score > 0 && terms.every((t) => norm(pageMarkdown(r.page, snap)).includes(t)))
			.sort((a, b) => b.score - a.score)
			.slice(0, limit);
	}
	const snap = {
		brandName: 'Acme', origin: 'http://localhost', pages: PAGES, blocks: BLOCKS,
		colors: [], palettes: [], fonts: [], styles: [], assets: [],
	} as unknown as ManualSnapshot;

	it('renders each page once', () => {
		searchManual(snap, 'brand logo');
		expect(ctx.sanitized).toBe(PAGES.length);
	});

	it('ranks and filters exactly as before', () => {
		for (const [query, limit] of [['brand logo', 10], ['BRAND', 10], ['cervena', 10], ['brand', 1], ['missing', 10], ['  ', 10]] as const) {
			const now = searchManual(snap, query, limit).map(({ page: p, score }) => ({ id: p.id, score }));
			const before = previousSearch(snap, query, limit).map(({ page: p, score }) => ({ id: p.id, score }));
			expect(now).toEqual(before);
		}
		expect(searchManual(snap, 'brand logo').map((r) => r.page.id)).toEqual(['logo', 'voice']);
	});

	it('returns the page Markdown it searched', () => {
		const [hit] = searchManual(snap, 'logo');
		expect(hit.markdown).toBe(pageMarkdown(PAGES[0] as never, snap));
	});

	it('MCP search renders each page once, excerpts included', async () => {
		const text = await textOf(await tool('search', { query: 'brand logo' }));
		expect(text.startsWith('## Logo (/logo)\n…')).toBe(true);
		expect(text).toContain('## Voice (/voice)');
		expect(text).not.toContain('## Colours');
		expect(ctx.sanitized).toBe(PAGES.length);
	});
});
