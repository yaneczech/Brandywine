/**
 * Acceptance scenario K8 for the MCP server and the Markdown export:
 * - exactly six tools, listed and dispatched from one definition
 * - two pages with the same title: no guessing, candidates with ids and links
 * - a gallery with 101 files: truncation is stated and the rest is reachable
 * - a block of a disabled plugin (type not registered) keeps its text
 * - a plugin whose toMarkdown throws does not break the page
 * The database is faked; the access logic is the real one.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const ctx = vi.hoisted(() => ({
	env: { SESSION_SECRET: 'mcp-k8-test-session-secret-0123456789abcdef' } as Record<string, string>,
	rows: new Map<string, unknown[]>(),
}));

vi.mock('$env/dynamic/private', () => ({ env: ctx.env }));
vi.mock('$server/auth', () => ({ verifyPassword: async () => false }));
vi.mock('$db', async () => {
	const { getTableName } = await import('drizzle-orm');
	return {
		db: {
			select: () => ({
				from: (table: Parameters<typeof getTableName>[0]) => {
					const name = getTableName(table);
					const rows = name === 'brand_settings'
						? [{ id: 1, name: 'Acme', accessMode: 'public', accessPassword: null, emailWhitelist: null }]
						: (ctx.rows.get(name) ?? []);
					const builder = {
						where: () => builder,
						orderBy: () => builder,
						limit: () => builder,
						then: (ok: (v: unknown[]) => unknown, fail?: (e: unknown) => unknown) => Promise.resolve(rows).then(ok, fail),
					};
					return builder;
				},
			}),
		},
	};
});

import { POST } from '../../src/routes/api/mcp/+server';
import { ASSET_LIST_LIMIT } from '../../src/lib/server/manual-export';
import { FALLBACK_MARKDOWN_NOTE } from '../../src/lib/plugins/fallback';
import { setRuntimeBlocks } from '../../src/lib/blocks';

type Event = Parameters<typeof POST>[0];
type ToolBody = { result?: { content: { text: string }[]; isError?: boolean }; error?: { code: number } };

function call(body: unknown): Promise<Response> {
	const url = new URL('http://localhost/api/mcp');
	return Promise.resolve(POST({
		request: new Request(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }),
		url,
		locals: { user: null },
		cookies: { get: () => undefined },
	} as unknown as Event));
}
async function tool(name: string, args: Record<string, unknown> = {}) {
	const body = await (await call({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } })).json() as ToolBody;
	return { text: body.result?.content[0].text ?? '', isError: Boolean(body.result?.isError), error: body.error };
}

const page = (id: string, title: string, slug: string, parentId: string | null, sortOrder: number) =>
	({ id, title, slug, parentId, isLanding: false, enabled: true, description: null, sortOrder });
const block = (id: string, pageId: string, type: string, config: Record<string, unknown>, sortOrder = 0) =>
	({ id, pageId, type, enabled: true, anchor: null, sortOrder, config });
const rich = (id: string, pageId: string, html: string) => block(id, pageId, 'rich_text', { content: [{ type: 'text', html }] });

const PAGES = [
	page('brand', 'Brand', 'brand', null, 0),
	page('logo-a', 'Logo', 'logo', 'brand', 0),
	page('print', 'Print', 'print', null, 1),
	page('logo-b', 'Logo', 'logo', 'print', 0),
	page('gallery', 'Photos', 'photos', null, 2),
	page('partners', 'Partners', 'partners', null, 3),
];
const ASSETS = Array.from({ length: 101 }, (_, i) => {
	const filename = `img-${String(i + 1).padStart(3, '0')}.png`;
	return { id: `a${i + 1}`, filename, mime: 'image/png', storagePath: filename, folderId: null, tags: [] };
});
const BLOCKS = [
	rich('b-logo-a', 'logo-a', '<p>Digital logo rules.</p>'),
	rich('b-logo-b', 'logo-b', '<p>Print logo rules.</p>'),
	block('gal', 'gallery', 'image_gallery', { heading: 'Brand photos' }),
	block('badge', 'partners', 'acme_partner_badge', {
		heading: 'Partner badge', text: 'Use the badge on partner materials only.', color: '#ff0000', link: 'https://example.com/badge',
	}),
];

beforeEach(() => {
	ctx.rows = new Map<string, unknown[]>([['manual_pages', PAGES], ['manual_blocks', BLOCKS], ['assets', ASSETS]]);
});
afterEach(() => setRuntimeBlocks([]));

describe('MCP tool list', () => {
	it('lists exactly the six tools, and every listed tool is callable', async () => {
		const body = await (await call({ jsonrpc: '2.0', id: 1, method: 'tools/list' })).json() as { result: { tools: Record<string, unknown>[] } };
		const names = body.result.tools.map((t) => t.name);
		expect(names).toEqual(['list_pages', 'get_page', 'search', 'get_colors', 'get_typography', 'get_full_manual']);
		for (const t of body.result.tools) {
			expect(Object.keys(t).sort()).toEqual(['annotations', 'description', 'inputSchema', 'name']);
			expect(t.annotations).toEqual({ readOnlyHint: true });
			const args = t.name === 'search' ? { query: 'logo' } : t.name === 'get_page' ? { id: 'brand' } : {};
			expect((await tool(String(t.name), args)).error).toBeUndefined();
		}
		expect((await tool('get_everything')).error?.code).toBe(-32602);
	});
});

describe('MCP page selection', () => {
	it('list_pages gives every page its id and URL', async () => {
		const { text } = await tool('list_pages');
		expect(text).toContain('- /brand/logo — Logo [in Brand] (id: logo-a, http://localhost/brand/logo)');
		expect(text).toContain('- /print/logo — Logo [in Print] (id: logo-b, http://localhost/print/logo)');
	});

	it('an ambiguous title lists the candidates instead of picking one', async () => {
		const res = await tool('get_page', { title: 'logo' });
		expect(res.isError).toBe(true);
		expect(res.text).toContain('Title "logo" matches 2 pages');
		expect(res.text).toContain('- Logo — id: logo-a · path: /brand/logo · http://localhost/brand/logo [in Brand]');
		expect(res.text).toContain('- Logo — id: logo-b · path: /print/logo · http://localhost/print/logo [in Print]');
		expect(res.text).not.toContain('rules.');
	});

	it('id and path select exactly one page and the answer names it', async () => {
		const byId = await tool('get_page', { id: 'logo-b' });
		expect(byId.isError).toBe(false);
		expect(byId.text.startsWith('Page id: logo-b · Path: /print/logo\n\n## Logo')).toBe(true);
		expect(byId.text).toContain('URL: http://localhost/print/logo');
		expect(byId.text).toContain('Print logo rules.');
		expect(byId.text).not.toContain('Digital logo rules.');

		const byPath = await tool('get_page', { path: 'brand/logo/' });
		expect(byPath.text).toContain('Digital logo rules.');
	});

	it('a unique title still works, accent- and case-insensitively', async () => {
		expect((await tool('get_page', { title: 'PRINT' })).text).toContain('Page id: print');
	});

	it('unknown id, missing arguments and a bad offset are explained', async () => {
		expect((await tool('get_page', { id: 'nope' })).text).toContain('Page not found');
		expect((await tool('get_page', {})).isError).toBe(true);
		expect((await tool('get_page', { id: 'gallery', offset: -1 })).isError).toBe(true);
		expect((await tool('get_page', { id: 'gallery', offset: 1.5 })).isError).toBe(true);
		expect((await tool('get_page', { id: 'brand', block: 'gal' })).text).toContain('Block "gal" is not on page /brand');
	});
});

describe('large galleries', () => {
	const links = (text: string) => text.split('\n').filter((l) => l.startsWith('- [img-'));

	it('states the truncation and gives the exact call for the rest', async () => {
		const { text } = await tool('get_page', { id: 'gallery' });
		expect(links(text)).toHaveLength(ASSET_LIST_LIMIT);
		expect(text).toContain('- [img-100.png](http://localhost/uploads/img-100.png)');
		expect(text).not.toContain('img-101.png');
		expect(text).toContain(`_Showing files 1–100 of 101. Next files: call get_page with {"id":"gallery","block":"gal","offset":100}._`);
	});

	it('the next call returns the remaining file and no further hint', async () => {
		const { text, isError } = await tool('get_page', { id: 'gallery', block: 'gal', offset: 100 });
		expect(isError).toBe(false);
		expect(text.startsWith('Page id: gallery · Path: /photos · Block: gal · Offset: 100')).toBe(true);
		expect(links(text)).toEqual(['- [img-101.png](http://localhost/uploads/img-101.png)']);
		expect(text).toContain('_Showing files 101–101 of 101._');
		expect(text).not.toContain('Next files');
	});

	it('an offset past the end says how many files there are', async () => {
		const { text } = await tool('get_page', { id: 'gallery', offset: 500 });
		expect(links(text)).toHaveLength(0);
		expect(text).toContain('_No files from position 501; this list has 101._');
	});

	it('the full manual links to the page for the rest', async () => {
		const { text } = await tool('get_full_manual');
		expect(text).toContain('_Showing files 1–100 of 101. Full list: http://localhost/photos#brand-photos_');
		expect(text).not.toContain('call get_page');
	});

	it('a list that fits has no note', async () => {
		ctx.rows.set('assets', ASSETS.slice(0, 100));
		const { text } = await tool('get_page', { id: 'gallery' });
		expect(links(text)).toHaveLength(100);
		expect(text).not.toContain('Showing files');
	});
});

describe('search truncation', () => {
	it('says when more pages match than were returned', async () => {
		const { text } = await tool('search', { query: 'logo', limit: 1 });
		expect(text.match(/^## /gm)).toHaveLength(1);
		expect(text).toMatch(/\nid: logo-[ab] · http:\/\/localhost\/(brand|print)\/logo/);
		expect(text).toContain('_Showing 1 of 2 matching pages. Call search with a higher limit (at most 20) to see the rest._');
	});
});

describe('blocks of disabled or failing plugins', () => {
	it('a block whose plugin is disabled keeps its text, without colours or links', async () => {
		const { text } = await tool('get_page', { id: 'partners' });
		expect(text).toContain('### Partner badge');
		expect(text).toContain('Use the badge on partner materials only.');
		expect(text).toContain(FALLBACK_MARKDOWN_NOTE);
		expect(text).not.toContain('#ff0000');
		expect(text).not.toContain('example.com/badge');
	});

	it('a plugin whose toMarkdown throws falls back instead of failing the page', async () => {
		const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
		setRuntimeBlocks([{ type: 'acme_partner_badge', toMarkdown: () => { throw new Error('boom'); } } as never]);
		const { text, isError, error } = await tool('get_page', { id: 'partners' });
		expect(error).toBeUndefined();
		expect(isError).toBe(false);
		expect(text).toContain('Use the badge on partner materials only.');
		expect(spy).toHaveBeenCalledWith(expect.stringContaining('badge (acme_partner_badge) toMarkdown failed'), expect.any(Error));
		spy.mockRestore();
	});
});
