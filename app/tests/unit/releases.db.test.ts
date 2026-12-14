/**
 * K7 against real PostgreSQL: publish A, change the draft to B, publish B,
 * read A again. Opt-in like conflicts.db.test.ts: set K7_TEST_DATABASE_URL (or
 * WELCOME_TEST_DATABASE_URL) to a database whose `public` schema is migrated.
 *
 * The "draft" and the releases are throw-away schemas, dropped afterwards, so
 * the test never touches real content. Migration 0036 is applied idempotently
 * (it only adds the `releases` table and the immutability function).
 */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import postgres from 'postgres';
import { readFileSync } from 'node:fs';
import { drizzle } from 'drizzle-orm/postgres-js';
import { sql } from 'drizzle-orm';
import * as schema from '../../src/lib/db/schema';

const ctx = vi.hoisted(() => {
	const id = `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
	return {
		url: process.env.K7_TEST_DATABASE_URL ?? process.env.WELCOME_TEST_DATABASE_URL ?? '',
		draft: `k7_draft_${id}`,
		a: `k7_rel_a_${id}`,
		b: `k7_rel_b_${id}`
	};
});

vi.mock('$db', () => ({ baseDb: {}, RELEASE_SCHEMA_RE: /^brandywine_release_[0-9]+$/ }));

import {
	RELEASE_TABLES, alignReleaseSchema, createReleaseSchema, diffSchemas
} from '../../src/lib/server/releases/snapshot';
import { releaseHeldPathsQuery } from '../../src/lib/server/releases/files';

// Same schema-aware client as $db's baseDb, so Tx is structurally the DbTransaction the helpers take.
const connect = (url: string, max: number) => drizzle(postgres(url, { max, onnotice: () => {} }), { schema });
type TestDb = ReturnType<typeof connect>;
type Tx = Parameters<Parameters<TestDb['transaction']>[0]>[0];
const q = (name: string) => `"${name}"`;
const MIGRATION = readFileSync(new URL('../../drizzle/migrations/0036_releases.sql', import.meta.url), 'utf8');

describe.skipIf(!ctx.url)('K7 releases on PostgreSQL', () => {
	let admin: postgres.Sql;
	let db: TestDb;

	/** Runs `fn` the way a request does: search_path puts the release first, `public` behind it. */
	async function readAs<T>(release: string, fn: (tx: Tx) => Promise<T>): Promise<T> {
		return db.transaction(async (tx) => {
			await tx.execute(sql`select set_config('search_path', ${`${q(release)}, public`}, true)`);
			return fn(tx);
		});
	}
	const rows = async <T = Record<string, unknown>>(tx: Tx, text: string) => [...(await tx.execute(sql.raw(text)))] as T[];

	beforeAll(async () => {
		admin = postgres(ctx.url, { max: 1, onnotice: () => {} });
		db = connect(ctx.url, 4);
		await admin.unsafe(MIGRATION);
		await admin.unsafe(`create schema ${q(ctx.draft)}`);
		for (const t of [...RELEASE_TABLES, 'brand_settings'])
			await admin.unsafe(`create table ${q(ctx.draft)}.${t} (like public.${t} including all)`);
		await admin.unsafe(`
			insert into ${q(ctx.draft)}.brand_settings (id, name, access_mode, typofix) values (1, 'Brand A', 'public', '{"cs":{"mode":"manual","variant":"cs-CZ-x-01","disabledRules":["r1"],"exceptions":[]}}');
			insert into ${q(ctx.draft)}.manual_pages (id, title, slug) values ('p1', 'Intro', 'intro');
			insert into ${q(ctx.draft)}.manual_blocks (id, page_id, type, config) values ('b1', 'p1', 'rich_text', '{"html":"<p>Alpha</p>"}');
			insert into ${q(ctx.draft)}.colors (id, name, hex) values ('c1', 'Blue', '#0000FF');
			insert into ${q(ctx.draft)}.assets (id, filename, mime, size, storage_path, thumbnail_path, converted_paths, metadata)
				values ('f1', 'logo.svg', 'image/svg+xml', 10, '2026-01-01/logo-v1.svg', '2026-01-01/logo-v1.webp', '{"avif":"2026-01-01/logo-v1.avif"}', '{"pageThumbs":["2026-01-01/page-1.png"]}')`);
	});

	afterAll(async () => {
		for (const s of [ctx.a, ctx.b, ctx.draft]) await admin?.unsafe(`drop schema if exists ${q(s)} cascade`);
		await admin?.end();
		await db?.$client.end();
	});

	it('publishes A: the release is a full, consistent copy', { timeout: 15_000 }, async () => {
		await db.transaction((tx) => createReleaseSchema(tx, ctx.draft, ctx.a), { isolationLevel: 'repeatable read' });
		await readAs(ctx.a, async (tx) => {
			expect((await rows(tx, `select config from manual_blocks`))[0]).toEqual({ config: { html: '<p>Alpha</p>' } });
			expect((await rows(tx, `select name from colors`))).toEqual([{ name: 'Blue' }]);
			expect((await rows(tx, `select name from brand_settings`))).toEqual([{ name: 'Brand A' }]);
		});
	});

	it('readers keep seeing A while the draft becomes B', async () => {
		await admin.unsafe(`
			update ${q(ctx.draft)}.manual_blocks set config = '{"html":"<p>Beta</p>"}' where id = 'b1';
			insert into ${q(ctx.draft)}.colors (id, name, hex) values ('c2', 'Red', '#FF0000');
			update ${q(ctx.draft)}.brand_settings set name = 'Brand B', logo_path = '/uploads/2026-01-01/logo-v2.svg';
			delete from ${q(ctx.draft)}.assets where id = 'f1'`);
		await readAs(ctx.a, async (tx) => {
			expect((await rows(tx, `select config from manual_blocks`))[0]).toEqual({ config: { html: '<p>Alpha</p>' } });
			expect((await rows(tx, `select id from colors order by id`))).toEqual([{ id: 'c1' }]);
			expect((await rows(tx, `select id from assets`))).toEqual([{ id: 'f1' }]);
			const [brand] = await rows<{ name: string; logo_path: string | null }>(tx, `select name, logo_path from brand_settings`);
			expect(brand).toEqual({ name: 'Brand A', logo_path: null });
		});
	});

	it('lists what changed, with counts and page titles', async () => {
		const diff = await db.transaction((tx) => diffSchemas(tx, ctx.draft, ctx.draft, ctx.a), { isolationLevel: 'repeatable read', accessMode: 'read only' });
		const by = Object.fromEntries(diff.tables.map((t) => [t.table, t]));
		expect(by.manual_blocks).toMatchObject({ added: 0, changed: 1, removed: 0 });
		expect(by.colors).toMatchObject({ added: 1, changed: 0, removed: 0 });
		expect(by.assets).toMatchObject({ added: 0, changed: 0, removed: 1 });
		expect(by.brand_settings.changed).toBe(1);
		expect(diff.pages).toEqual([{ id: 'p1', title: 'Intro', status: 'changed' }]);
		expect(diff.total).toBeGreaterThanOrEqual(4);
	});

	it('access settings stay live: locking the manual applies to release A at once, and is not a change', async () => {
		await admin.unsafe(`update ${q(ctx.draft)}.brand_settings set access_mode = 'password', access_password = 'hash'`);
		await readAs(ctx.a, async (tx) => {
			expect(await rows(tx, `select access_mode, access_password from brand_settings`)).toEqual([{ access_mode: 'password', access_password: 'hash' }]);
		});
		await admin.unsafe(`update ${q(ctx.draft)}.brand_settings set name = 'Brand A', logo_path = null`);
		const diff = await db.transaction((tx) => diffSchemas(tx, ctx.draft, ctx.draft, ctx.a), { isolationLevel: 'repeatable read' });
		expect(diff.tables.find((t) => t.table === 'brand_settings')?.changed).toBe(0);
		await admin.unsafe(`update ${q(ctx.draft)}.brand_settings set name = 'Brand B', logo_path = '/uploads/2026-01-01/logo-v2.svg'`);
	});

	it('typofix settings are frozen with the release', async () => {
		await admin.unsafe(`update ${q(ctx.draft)}.brand_settings set typofix = '{}'`);
		await readAs(ctx.a, async (tx) => {
			const [row] = await rows<{ typofix: { cs: { disabledRules: string[] } } }>(tx, `select typofix from brand_settings`);
			expect(row.typofix.cs.disabledRules).toEqual(['r1']);
		});
	});

	it('published rows cannot be changed', async () => {
		for (const statement of [
			`update ${q(ctx.a)}.manual_blocks set enabled = false`,
			`delete from ${q(ctx.a)}.colors`,
			`insert into ${q(ctx.a)}.colors (id, name, hex) values ('x', 'X', '#000000')`,
			`truncate ${q(ctx.a)}.assets`,
			`update ${q(ctx.a)}.brand_settings_release set name = 'hacked'`
		]) await expect(admin.unsafe(statement), statement).rejects.toMatchObject({ code: '25006' });
	});

	it('publishes B next to A; A stays intact, so a rollback only needs to point at it', async () => {
		await db.transaction((tx) => createReleaseSchema(tx, ctx.draft, ctx.b), { isolationLevel: 'repeatable read' });
		await readAs(ctx.b, async (tx) => {
			expect((await rows(tx, `select config from manual_blocks`))[0]).toEqual({ config: { html: '<p>Beta</p>' } });
			expect((await rows(tx, `select id from colors order by id`))).toEqual([{ id: 'c1' }, { id: 'c2' }]);
			expect((await rows(tx, `select id from assets`))).toEqual([]);
		});
		await readAs(ctx.a, async (tx) => {
			expect((await rows(tx, `select config from manual_blocks`))[0]).toEqual({ config: { html: '<p>Alpha</p>' } });
			expect((await rows(tx, `select id from assets`))).toEqual([{ id: 'f1' }]);
		});
		const same = await db.transaction((tx) => diffSchemas(tx, ctx.draft, ctx.draft, ctx.b), { isolationLevel: 'repeatable read' });
		expect(same.total).toBe(0);
	});

	it('a deleted draft file is still held by the release that contains it, in every column that names a file', async () => {
		const paths = ['2026-01-01/logo-v1.svg', '2026-01-01/logo-v1.webp', '2026-01-01/logo-v1.avif', '2026-01-01/page-1.png', '2026-01-01/never-published.png'];
		const heldIn = async (release: string) => (await db.transaction(async (tx) =>
			[...(await tx.execute(releaseHeldPathsQuery(release, paths)))].map((r) => (r as { path: string }).path))).sort();
		expect(await heldIn(ctx.a)).toEqual(paths.slice(0, 4).sort());
		expect(await heldIn(ctx.b)).toEqual([]); // B was published after the asset was deleted
	});

	it('older releases are brought up to new columns without touching their rows', async () => {
		await admin.unsafe(`alter table ${q(ctx.draft)}.manual_blocks add column k7_extra text not null default 'x'`);
		const changed = await db.transaction((tx) => alignReleaseSchema(tx, ctx.draft, ctx.a));
		expect(changed).toBe(true);
		await readAs(ctx.a, async (tx) => {
			expect((await rows(tx, `select k7_extra, config from manual_blocks`))[0]).toEqual({ k7_extra: 'x', config: { html: '<p>Alpha</p>' } });
		});
		expect(await db.transaction((tx) => alignReleaseSchema(tx, ctx.draft, ctx.a))).toBe(false);
	});
});
