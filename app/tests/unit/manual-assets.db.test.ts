/**
 * Audit A07 against real PostgreSQL: the generated WHERE clause selects
 * exactly what `assetsMatching()` would pick from the whole library.
 *
 * Opt-in: set MANUAL_ASSETS_TEST_DATABASE_URL (or WELCOME_TEST_DATABASE_URL)
 * to a database whose `public` schema is migrated. Skipped otherwise.
 *
 * The test works in its own throw-away schema (assets table copied with
 * CREATE TABLE … (LIKE public.assets INCLUDING ALL)) and drops it afterwards.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import postgres from 'postgres';

const ctx = vi.hoisted(() => ({
	url: process.env.MANUAL_ASSETS_TEST_DATABASE_URL ?? process.env.WELCOME_TEST_DATABASE_URL ?? '',
	schema: `assets_it_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`,
}));

vi.mock('$env/dynamic/private', () => ({ env: {} }));
vi.mock('$db', async () => {
	const { drizzle } = await import('drizzle-orm/postgres-js');
	const { default: pg } = await import('postgres');
	const schema = await import('../../src/lib/db/schema');
	// Lazy: no connection is opened unless a test runs
	const client = pg(ctx.url || 'postgres://unused@127.0.0.1:1/unused', {
		max: 2, onnotice: () => {}, connection: { search_path: ctx.schema },
	});
	return { db: drizzle(client, { schema }) };
});

import { db } from '$db';
import { ASSET_BLOCK_SELECTION, loadBlockAssets } from '../../src/lib/server/manual-assets';
import { assetsMatching } from '../../src/lib/blocks/_shared/assets';
import type { AssetRow } from '../../src/lib/blocks/types';

const S = `"${ctx.schema}"`;
type TestBlock = { type: string; enabled: boolean; config: Record<string, unknown> };
const block = (type: string, config: Record<string, unknown> = {}): TestBlock => ({ type, config, enabled: true });

describe.skipIf(!ctx.url)('block assets on PostgreSQL (10 000 files)', () => {
	let admin: postgres.Sql;
	let library: AssetRow[];

	beforeAll(async () => {
		admin = postgres(ctx.url, { max: 1, onnotice: () => {} });
		await admin.unsafe(`create schema ${S}`);
		await admin.unsafe(`create table ${S}.assets (like public.assets including all)`);
		// Same rows as library() in manual-assets.test.ts
		await admin.unsafe(`
			insert into ${S}.assets (id, filename, mime, size, storage_path, folder_id, tags)
			select 'a' || i,
			       'file-' || lpad(i::text, 5, '0') || case when i % 5 = 0 then '.pdf' else '.jpg' end,
			       case when i % 5 = 0 then 'application/pdf' else 'image/jpeg' end,
			       1000 + i,
			       'lib/' || i,
			       case when i % 2 = 1 then 'photos' else 'docs' end,
			       case when i % 500 in (1, 2, 15) then '["vyber", "foto"]'::jsonb
			            when i % 500 = 21 then '["Vyber"]'::jsonb
			            when i % 3 = 0 then '["foto"]'::jsonb
			            else null end
			from generate_series(0, 9999) as i`);
		library = await db.$client.unsafe(`
			select id, filename, mime, size::float8 as size, storage_path as "storagePath",
			       thumbnail_path as "thumbnailPath", folder_id as "folderId", tags
			from ${S}.assets order by filename`) as unknown as AssetRow[];
	});

	afterAll(async () => {
		await admin?.unsafe(`drop schema if exists ${S} cascade`);
		await admin?.end();
		await db.$client.end();
	});

	function expectSameRendering(blocks: TestBlock[], rows: AssetRow[]) {
		for (const b of blocks) {
			const rule = ASSET_BLOCK_SELECTION[b.type];
			if (!rule) continue;
			expect(assetsMatching(rows, b.config, rule.imagesOnly, rule.requireFolder).map((a) => a.id))
				.toEqual(assetsMatching(library, b.config, rule.imagesOnly, rule.requireFolder).map((a) => a.id));
		}
	}

	it('returns only the 20 files of a gallery filtered by tag "vyber"', async () => {
		expect(library).toHaveLength(10_000);
		const blocks = [block('image_gallery', { folderId: 'photos', tags: 'vyber' })];
		const rows = await loadBlockAssets(blocks);
		expect(rows).toHaveLength(20);
		expectSameRendering(blocks, rows);
	});

	it('returns the union for a mixed page, in filename order, and nothing else', async () => {
		const blocks = [
			block('image_gallery', { folderId: 'photos', tags: 'vyber' }),
			block('carousel', { folderId: 'docs', tags: 'VYBER' }),
			block('icons', { folderId: 'photos', tags: 'vyber, foto' }),
			block('asset_gallery', { tags: 'vyber' }),
			block('download', { folderId: 'docs', tags: 'foto' }),
		];
		const rows = await loadBlockAssets(blocks);
		expectSameRendering(blocks, rows);
		const shown = new Set(blocks.flatMap((b) => {
			const rule = ASSET_BLOCK_SELECTION[b.type];
			return assetsMatching(library, b.config, rule.imagesOnly, rule.requireFolder).map((a) => a.id);
		}));
		expect(rows.map((a) => a.id)).toEqual(library.filter((a) => shown.has(a.id)).map((a) => a.id));
	});

	it('returns the whole library for an unfiltered download block', async () => {
		const rows = await loadBlockAssets([block('download')]);
		expect(rows.map((a) => a.id)).toEqual(library.map((a) => a.id));
	});
});
