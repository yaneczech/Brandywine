/**
 * Audit A07: asset blocks receive only the files they select.
 *
 * The selection rules are compared with the renderer's own `assetsMatching()`
 * on a 10 000-file library in which the gallery tag "vyber" matches 20 files.
 * The SQL is rendered with Drizzle's Postgres dialect (no database); its
 * behaviour on real PostgreSQL is covered by manual-assets.db.test.ts.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PgDialect } from 'drizzle-orm/pg-core';
import type { SQL } from 'drizzle-orm';

const ctx = vi.hoisted(() => ({
	queries: [] as { table: unknown; where: unknown; orderBy: unknown[] }[],
	rows: [] as unknown[],
}));

vi.mock('$env/dynamic/private', () => ({ env: {} }));
vi.mock('$db', () => ({
	db: {
		select: () => ({
			from: (table: unknown) => {
				const query = { table, where: undefined as unknown, orderBy: [] as unknown[] };
				ctx.queries.push(query);
				const builder = {
					where: (where: unknown) => { query.where = where; return builder; },
					orderBy: (...order: unknown[]) => { query.orderBy = order; return Promise.resolve(ctx.rows); },
				};
				return builder;
			},
		}),
	},
}));

import { assets } from '$db/schema';
import {
	ASSET_BLOCK_SELECTION, assetFilterForBlock, assetPlanWhere, loadBlockAssets, planAssetQuery,
	type AssetFilter, type AssetQueryPlan,
} from '../../src/lib/server/manual-assets';
import { assetsMatching } from '../../src/lib/blocks/_shared/assets';
import type { AssetRow } from '../../src/lib/blocks/types';

const dialect = new PgDialect();
const render = (where: SQL | undefined) => (where ? dialect.sqlToQuery(where) : undefined);

type TestBlock = { type: string; enabled?: boolean; config: Record<string, unknown> };
const block = (type: string, config: Record<string, unknown> = {}, enabled = true): TestBlock => ({ type, config, enabled });

/**
 * Benchmark library, the same rows manual-assets.db.test.ts generates in SQL:
 * - odd i in folder "photos", even i in "docs"; i % 5 === 0 is a PDF, the rest JPEG
 * - i % 500 ∈ {1, 2, 15} tagged ["vyber", "foto"]; only i % 500 === 1 is a JPEG
 *   in "photos" → 20 gallery matches (2 is in "docs", 15 is a PDF)
 * - i % 500 === 21 tagged ["Vyber"] (tags are case-sensitive, never matches)
 * - otherwise every third file tagged ["foto"]
 */
function library(): AssetRow[] {
	const rows: AssetRow[] = [];
	for (let i = 0; i < 10_000; i++) {
		const pdf = i % 5 === 0;
		const r = i % 500;
		rows.push({
			id: `a${i}`,
			filename: `file-${String(i).padStart(5, '0')}.${pdf ? 'pdf' : 'jpg'}`,
			mime: pdf ? 'application/pdf' : 'image/jpeg',
			size: 1000 + i,
			storagePath: `lib/${i}`,
			thumbnailPath: null,
			folderId: i % 2 ? 'photos' : 'docs',
			tags: [1, 2, 15].includes(r) ? ['vyber', 'foto'] : r === 21 ? ['Vyber'] : i % 3 === 0 ? ['foto'] : null,
		});
	}
	return rows;
}
const LIBRARY = library();

/** What the generated SQL selects: LIKE 'image/%', folder_id =, tags @> [...] (NULL never contains). */
function sqlSelects(asset: AssetRow, filter: AssetFilter): boolean {
	if (filter.imagesOnly && !asset.mime.startsWith('image/')) return false;
	if (filter.folderId && asset.folderId !== filter.folderId) return false;
	if (filter.tags.length && !(asset.tags && filter.tags.every((t) => asset.tags!.includes(t)))) return false;
	return true;
}
function served(plan: AssetQueryPlan, rows = LIBRARY): AssetRow[] {
	if (plan.kind === 'none') return [];
	if (plan.kind === 'all') return rows;
	return rows.filter((a) => plan.filters.some((f) => sqlSelects(a, f)));
}
/** Every asset block renders exactly what it rendered from the whole library. */
function expectSameRendering(blocks: TestBlock[], rows: AssetRow[]) {
	for (const b of blocks) {
		const rule = ASSET_BLOCK_SELECTION[b.type];
		if (!rule || b.enabled === false) continue;
		expect(assetsMatching(rows, b.config, rule.imagesOnly, rule.requireFolder))
			.toEqual(assetsMatching(LIBRARY, b.config, rule.imagesOnly, rule.requireFolder));
	}
}

beforeEach(() => {
	ctx.queries = [];
	ctx.rows = [];
});

describe('block asset selection', () => {
	it('mirrors the arguments of each Render.svelte', () => {
		expect(assetFilterForBlock(block('image_gallery', { folderId: 'photos', tags: ' Vyber , foto,,' })))
			.toEqual({ imagesOnly: true, folderId: 'photos', tags: ['vyber', 'foto'] });
		expect(assetFilterForBlock(block('carousel', { folderId: 'photos' }))).toEqual({ imagesOnly: true, folderId: 'photos', tags: [] });
		expect(assetFilterForBlock(block('icons', { folderId: 'icons' }))).toEqual({ imagesOnly: true, folderId: 'icons', tags: [] });
		expect(assetFilterForBlock(block('asset_gallery', { tags: 'vyber' }))).toEqual({ imagesOnly: false, folderId: null, tags: ['vyber'] });
		expect(assetFilterForBlock(block('download', {}))).toEqual({ imagesOnly: false, folderId: null, tags: [] });
	});

	it('selects nothing for galleries without a folder, disabled blocks and other block types', () => {
		expect(assetFilterForBlock(block('image_gallery', { tags: 'vyber' }))).toBeNull();
		expect(assetFilterForBlock(block('carousel', { folderId: '' }))).toBeNull();
		expect(assetFilterForBlock(block('icons', { folderId: 42 }))).toBeNull();
		expect(assetFilterForBlock(block('download', { folderId: 'docs' }, false))).toBeNull();
		expect(assetFilterForBlock(block('rich_text', { folderId: 'docs' }))).toBeNull();
		expect(assetFilterForBlock({ type: 'download', enabled: true, config: null })).toEqual({ imagesOnly: false, folderId: null, tags: [] });
	});

	it('plans no query, the whole library, or a deduplicated union', () => {
		expect(planAssetQuery([])).toEqual({ kind: 'none' });
		expect(planAssetQuery([block('rich_text'), block('image_gallery'), block('download', {}, false)])).toEqual({ kind: 'none' });
		expect(planAssetQuery([block('image_gallery', { folderId: 'photos', tags: 'vyber' }), block('download')])).toEqual({ kind: 'all' });
		expect(planAssetQuery([
			block('image_gallery', { folderId: 'photos', tags: 'vyber,foto' }),
			block('carousel', { folderId: 'photos', tags: 'foto, vyber' }),
			block('download', { tags: 'vyber' }),
		])).toEqual({ kind: 'filtered', filters: [
			{ imagesOnly: true, folderId: 'photos', tags: ['vyber', 'foto'] },
			{ imagesOnly: false, folderId: null, tags: ['vyber'] },
		] });
	});
});

describe('asset SQL', () => {
	it('renders image type, folder and tag containment as bound parameters', () => {
		const plan = planAssetQuery([block('image_gallery', { folderId: 'photos', tags: 'vyber' })]);
		const query = render(assetPlanWhere(plan))!;
		expect(query.sql).toMatch(/"mime" like \$1/);
		expect(query.sql).toMatch(/"folder_id" = \$2/);
		expect(query.sql).toMatch(/"tags" @> jsonb_build_array\(\$3::text\)/);
		expect(query.params).toEqual(['image/%', 'photos', 'vyber']);
	});

	it('ORs the blocks of a page and adds no condition for the whole library', () => {
		const plan = planAssetQuery([
			block('icons', { folderId: 'icons' }),
			block('download', { tags: 'vyber, foto' }),
		]);
		const query = render(assetPlanWhere(plan))!;
		expect(query.sql).toMatch(/\("[^"]+"\."mime" like \$1 and "[^"]+"\."folder_id" = \$2\) or "[^"]+"\."tags" @> /);
		expect(query.sql).toMatch(/jsonb_build_array\(\$3::text, \$4::text\)/);
		expect(query.params).toEqual(['image/%', 'icons', 'vyber', 'foto']);
		expect(assetPlanWhere({ kind: 'all' })).toBeUndefined();
	});

	it('never puts config values into the SQL text', () => {
		const evil = "x'); drop table assets; --";
		const query = render(assetPlanWhere(planAssetQuery([block('asset_gallery', { folderId: evil, tags: evil })])))!;
		expect(query.sql).not.toContain('drop table');
		expect(query.params).toEqual([evil, evil]);
	});
});

describe('benchmark: 10 000 files, gallery tag "vyber" matches 20', () => {
	it('serves only the 20 selected files instead of the library', () => {
		const blocks = [block('image_gallery', { folderId: 'photos', tags: 'vyber' })];
		const rows = served(planAssetQuery(blocks));
		expect(LIBRARY).toHaveLength(10_000);
		expect(rows).toHaveLength(20);
		expect(rows.every((a) => a.folderId === 'photos' && a.mime.startsWith('image/') && a.tags?.includes('vyber'))).toBe(true);
		expectSameRendering(blocks, rows);
		// Payload: the page data shrinks by orders of magnitude
		expect(JSON.stringify(rows).length * 100).toBeLessThan(JSON.stringify(LIBRARY).length);
	});

	it('keeps what every block shows on a mixed page, in filename order', () => {
		const blocks = [
			block('image_gallery', { folderId: 'photos', tags: 'vyber' }),
			block('carousel', { folderId: 'docs', tags: 'VYBER' }),
			block('icons', { folderId: 'photos', tags: 'vyber, foto' }),
			block('asset_gallery', { tags: 'vyber' }),
			block('download', { folderId: 'docs', tags: 'foto' }),
			block('image_gallery', { tags: 'vyber' }), // no folder → shows nothing, selects nothing
			block('download', {}, false),               // disabled → selects nothing
		];
		const plan = planAssetQuery(blocks);
		expect(plan.kind).toBe('filtered');
		const rows = served(plan);
		expect(rows.length).toBeLessThan(LIBRARY.length / 2);
		expectSameRendering(blocks, rows);
		// Nothing served that no block shows
		const shown = new Set(blocks.flatMap((b) => {
			const rule = ASSET_BLOCK_SELECTION[b.type];
			return rule && b.enabled !== false ? assetsMatching(LIBRARY, b.config, rule.imagesOnly, rule.requireFolder).map((a) => a.id) : [];
		}));
		expect(rows.map((a) => a.id).sort()).toEqual([...shown].sort());
	});

	it('still serves the whole library to an unfiltered download block', () => {
		const blocks = [block('image_gallery', { folderId: 'photos', tags: 'vyber' }), block('download')];
		const rows = served(planAssetQuery(blocks));
		expect(rows).toHaveLength(10_000);
		expectSameRendering(blocks, rows);
	});
});

describe('loadBlockAssets', () => {
	it('does not query without asset blocks', async () => {
		expect(await loadBlockAssets([block('rich_text', { content: [] }), block('icons')])).toEqual([]);
		expect(ctx.queries).toHaveLength(0);
	});

	it('queries the assets table with the plan and filename order', async () => {
		ctx.rows = [{ id: 'a1' }];
		const rows = await loadBlockAssets([block('image_gallery', { folderId: 'photos', tags: 'vyber' })]);
		expect(rows).toEqual([{ id: 'a1' }]);
		expect(ctx.queries).toHaveLength(1);
		const [query] = ctx.queries;
		expect(query.table).toBe(assets);
		expect(render(query.where as SQL)!.params).toEqual(['image/%', 'photos', 'vyber']);
		expect(query.orderBy).toHaveLength(1);
		expect(render(query.orderBy[0] as SQL)!.sql).toMatch(/"filename" asc/);
	});

	it('queries without a condition only for a legitimately unfiltered block', async () => {
		await loadBlockAssets([block('download', { tags: ' , ' })]);
		expect(ctx.queries).toHaveLength(1);
		expect(ctx.queries[0].where).toBeUndefined();
	});
});
