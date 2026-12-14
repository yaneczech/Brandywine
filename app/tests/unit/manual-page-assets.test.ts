/**
 * Audit A07: the public manual's page loads (landing and nested pages) ask
 * the database only for files their enabled asset blocks select. The
 * database is faked; each query's WHERE is rendered with the Postgres dialect.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PgDialect } from 'drizzle-orm/pg-core';
import type { SQL } from 'drizzle-orm';

const ctx = vi.hoisted(() => ({
	queues: new Map<unknown, unknown[][]>(),
	assetRows: [] as unknown[],
	queries: [] as { table: unknown; where: unknown; ordered: boolean }[],
}));

vi.mock('$env/dynamic/private', () => ({ env: {} }));
vi.mock('$server/page-previews', () => ({ pagePreviews: async () => ({}) }));
vi.mock('$server/runtime-plugins', () => ({ renderRuntimeBlocks: async () => ({}) }));
vi.mock('$db', async () => {
	const schema = await import('$db/schema');
	return {
		db: {
			select: () => ({
				from: (table: unknown) => {
					const query = { table, where: undefined as unknown, ordered: false };
					ctx.queries.push(query);
					// Results are assigned in the order the queries are built
					const rows = table === schema.assets ? ctx.assetRows : (ctx.queues.get(table)?.shift() ?? []);
					const builder = {
						where: (where: unknown) => { query.where = where; return builder; },
						orderBy: () => { query.ordered = true; return builder; },
						then: (ok: (v: unknown[]) => unknown, fail?: (e: unknown) => unknown) => Promise.resolve(rows).then(ok, fail),
					};
					return builder;
				},
			}),
		},
	};
});

import * as schema from '$db/schema';
import { load as loadLanding } from '../../src/routes/(manual)/+page.server';
import { load as loadPage } from '../../src/routes/(manual)/[...slug]/+page.server';

const dialect = new PgDialect();
const assetQueries = () => ctx.queries.filter((q) => q.table === schema.assets);
const params = (where: unknown) => dialect.sqlToQuery(where as SQL).params;

let n = 0;
const block = (pageId: string, type: string, config: Record<string, unknown> = {}, enabled = true) =>
	({ id: `b${++n}`, pageId, type, config, enabled, anchor: null, sortOrder: n });
const page = (over: Record<string, unknown> = {}) => ({
	id: 'photos', parentId: null, title: 'Photos', slug: 'photos', description: null, enabled: true, isLanding: false,
	sortOrder: 0, featureImage: null, cardImage: null, bgColor: null, textColor: null, ...over,
});

const SELECTED = [{ id: 'a1', filename: 'a.jpg', mime: 'image/jpeg', size: 1, storagePath: 'a.jpg', thumbnailPath: null, folderId: 'f', tags: ['vyber'] }];

async function nested(blocks: ReturnType<typeof block>[]) {
	ctx.queues.set(schema.manualPages, [[page()], []]);
	ctx.queues.set(schema.manualBlocks, [blocks]);
	return (await loadPage({ params: { slug: 'photos' } } as never)) as { assetRows: unknown[] };
}
async function landing(blocks: ReturnType<typeof block>[]) {
	const home = page({ id: 'home', title: 'Home', slug: '', isLanding: true });
	ctx.queues.set(schema.manualPages, [[home], [home]]);
	ctx.queues.set(schema.manualBlocks, [blocks]);
	return (await loadLanding({} as never)) as { assetRows: unknown[] };
}

beforeEach(() => {
	ctx.queues = new Map();
	ctx.queries = [];
	ctx.assetRows = SELECTED;
});

describe('nested manual page', () => {
	it('loads only the files of a tag-filtered gallery', async () => {
		const data = await nested([
			block('photos', 'rich_text', { content: [{ type: 'text', html: '<p>Hi</p>' }] }),
			block('photos', 'image_gallery', { folderId: 'f', tags: 'vyber' }),
		]);
		expect(data.assetRows).toEqual(SELECTED);
		const [query, ...rest] = assetQueries();
		expect(rest).toHaveLength(0);
		expect(query.ordered).toBe(true);
		expect(params(query.where)).toEqual(['image/%', 'f', 'vyber']);
	});

	it('skips the asset query when no block selects files', async () => {
		const data = await nested([
			block('photos', 'rich_text', { content: [] }),
			block('photos', 'icons', { tags: 'vyber' }), // icons need a folder
		]);
		expect(data.assetRows).toEqual([]);
		expect(assetQueries()).toHaveLength(0);
	});

	it('keeps the whole library for an unfiltered download block', async () => {
		await nested([block('photos', 'download', {}), block('photos', 'carousel', { folderId: 'f' })]);
		const [query] = assetQueries();
		expect(query.where).toBeUndefined();
		expect(query.ordered).toBe(true);
	});
});

describe('landing page', () => {
	it('unions the selections of its visible blocks', async () => {
		const data = await landing([
			block('home', 'image_gallery', { folderId: 'f', tags: 'vyber' }),
			block('home', 'download', { tags: 'vyber' }),
			block('home', 'carousel', {}),          // empty config → not visible on the landing page
			block('home', 'download', {}, false),   // disabled; enabled it would show the whole library
		]);
		expect(data.assetRows).toEqual(SELECTED);
		const [query, ...rest] = assetQueries();
		expect(rest).toHaveLength(0);
		expect(params(query.where)).toEqual(['image/%', 'f', 'vyber', 'vyber']);
	});

	it('keeps the whole library for an asset gallery without folder or tags (renders without config)', async () => {
		await landing([block('home', 'image_gallery', { folderId: 'f', tags: 'vyber' }), block('home', 'asset_gallery', {})]);
		const [query, ...rest] = assetQueries();
		expect(rest).toHaveLength(0);
		expect(query.where).toBeUndefined();
	});

	it('does not read assets for a landing page without asset blocks', async () => {
		const data = await landing([block('home', 'rich_text', { content: [{ type: 'text', html: '<p>Hi</p>' }] })]);
		expect(data.assetRows).toEqual([]);
		expect(assetQueries()).toHaveLength(0);
	});
});
