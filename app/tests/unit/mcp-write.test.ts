import { describe, expect, it } from 'vitest';
import { slugify, WRITABLE_BLOCKS, WRITE_TOOLS, WRITE_TOOL_LIST, type Api, type ApiResult } from '../../src/lib/server/mcp-write';

type Call = { method: string; path: string; body?: unknown };

function fakeApi(responses: Record<string, ApiResult>): { api: Api; calls: Call[] } {
	const calls: Call[] = [];
	const api: Api = async (method, path, body) => {
		calls.push({ method, path, body });
		return responses[`${method} ${path}`] ?? { ok: false, status: 404, data: { message: 'Not found' } };
	};
	return { api, calls };
}

const tool = (name: string) => {
	const t = WRITE_TOOLS.find((x) => x.name === name);
	if (!t) throw new Error(`no tool ${name}`);
	return t;
};
const textOf = (r: { content: { text: string }[] }) => r.content[0].text;

describe('MCP write tools', () => {
	it('derives slugs the page API accepts', () => {
		expect(slugify('Logo & symbol')).toBe('logo-symbol');
		expect(slugify('Barvy značky')).toBe('barvy-znacky');
		expect(slugify('!!!')).toBe('page');
		expect(slugify('Logo & symbol')).toMatch(/^[a-z0-9-]+$/);
	});

	it('lists every tool once, read tools marked read-only, nothing destructive', () => {
		const names = WRITE_TOOL_LIST.map((t) => t.name);
		expect(new Set(names).size).toBe(names.length);
		expect(names.some((n) => /delete|remove|publish/.test(n))).toBe(false);
		expect(WRITE_TOOL_LIST.find((t) => t.name === 'get_page_blocks')?.annotations).toEqual({ readOnlyHint: true });
		for (const t of WRITE_TOOL_LIST.filter((x) => !x.annotations.readOnlyHint)) expect(t.annotations).toMatchObject({ destructiveHint: false });
	});

	it('creates a page in the draft with a derived slug', async () => {
		const { api, calls } = fakeApi({ 'POST /api/manual/pages': { ok: true, status: 201, data: { id: 'p1', title: 'Logo', slug: 'logo' } } });
		const result = await tool('create_page').run({ title: 'Logo' }, api);
		expect(calls[0]).toEqual({ method: 'POST', path: '/api/manual/pages', body: { title: 'Logo', slug: 'logo', description: null, parentId: null } });
		expect(textOf(result)).toContain('"id": "p1"');
		expect(textOf(result)).toContain('draft');
	});

	it('adds only documented block types and puts the heading into the config', async () => {
		const { api, calls } = fakeApi({ 'POST /api/manual/pages/p1/blocks': { ok: true, status: 201, data: { id: 'b1', version: 1 } } });
		const rejected = await tool('add_block').run({ pageId: 'p1', type: 'html', config: { html: '<script>' } }, api);
		expect(rejected.isError).toBe(true);
		expect(calls).toHaveLength(0);

		await tool('add_block').run({ pageId: 'p1', type: 'do_dont', heading: 'Tone', config: WRITABLE_BLOCKS.do_dont.config }, api);
		expect(calls[0].body).toMatchObject({ type: 'do_dont', config: { heading: 'Tone', items: expect.any(Array) } });
	});

	it('explains a version conflict instead of overwriting', async () => {
		const { api } = fakeApi({ 'PATCH /api/manual/blocks/b1': { ok: false, status: 409, data: { code: 'conflict', current: { version: 4 } } } });
		const result = await tool('update_block').run({ id: 'b1', version: 3, config: { content: [] } }, api);
		expect(result.isError).toBe(true);
		expect(textOf(result)).toContain('version 4');
		expect(textOf(result)).toContain('get_page_blocks');
	});

	it('lists colours from the { color, palette } rows of the colour API', async () => {
		const { api } = fakeApi({
			'GET /api/colors/palettes': { ok: true, status: 200, data: [{ id: 'pal', name: 'Brand', order: 0 }] },
			'GET /api/colors': { ok: true, status: 200, data: [{ color: { id: 'c1', name: 'Primary', hex: '#92234a', paletteId: 'pal' }, palette: { id: 'pal', name: 'Brand' } }] },
		});
		const result = JSON.parse(textOf(await tool('list_colors').run({}, api)));
		expect(result.colors).toEqual([{ id: 'c1', name: 'Primary', hex: '#92234a', paletteId: 'pal', pantoneRef: null, ralRef: null }]);
	});

	it('finds a page by path for get_page_blocks and returns ids and versions', async () => {
		const { api } = fakeApi({
			'GET /api/manual/pages': { ok: true, status: 200, data: [{ id: 'p1', title: 'Logo', slug: 'logo', parentId: null }] },
			'GET /api/manual/pages/p1/blocks': { ok: true, status: 200, data: [{ id: 'b1', type: 'rich_text', version: 2, enabled: true, config: {}, sortOrder: 10 }] },
		});
		const result = JSON.parse(textOf(await tool('get_page_blocks').run({ page: '/logo' }, api)));
		expect(result.page.id).toBe('p1');
		expect(result.blocks).toEqual([{ id: 'b1', type: 'rich_text', version: 2, enabled: true, config: {} }]);
	});
});
