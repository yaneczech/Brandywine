/**
 * K5 against real PostgreSQL: block edits from two tabs and interrupted
 * colour / style reordering.
 *
 * Opt-in like welcome.db.test.ts: set K5_TEST_DATABASE_URL (or the shared
 * WELCOME_TEST_DATABASE_URL) to a migrated database. The test copies the
 * tables it needs into a throw-away schema, applies migration 0035 there (so
 * it does not depend on the migration journal) and drops the schema afterwards.
 * Failures are injected with triggers in that schema; production code has no
 * test hooks.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import postgres from 'postgres';
import { readFileSync } from 'node:fs';

const ctx = vi.hoisted(() => ({
	url: process.env.K5_TEST_DATABASE_URL ?? process.env.WELCOME_TEST_DATABASE_URL ?? '',
	schema: `k5_it_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`,
}));

vi.mock('$env/dynamic/private', () => ({ env: {} }));
vi.mock('$server/events', () => ({ emit: () => {} }));
vi.mock('$db', async () => {
	const { drizzle } = await import('drizzle-orm/postgres-js');
	const { default: pg } = await import('postgres');
	const schema = await import('../../src/lib/db/schema');
	const client = pg(ctx.url || 'postgres://unused@127.0.0.1:1/unused', {
		max: 5, onnotice: () => {}, connection: { search_path: ctx.schema },
	});
	return { db: drizzle(client, { schema }) };
});

import { db } from '$db';
import * as blockRoute from '../../src/routes/api/manual/blocks/[id]/+server';
import * as colorReorder from '../../src/routes/api/colors/reorder/+server';
import * as styleReorder from '../../src/routes/api/typography/fonts/[id]/styles/reorder/+server';

const TABLES = ['manual_pages', 'manual_blocks', 'color_palettes', 'colors', 'typography_fonts', 'typography_styles'];
const S = `"${ctx.schema}"`;
const MIGRATION = readFileSync(new URL('../../drizzle/migrations/0035_conflicts.sql', import.meta.url), 'utf8');

type Handler = (event: never) => unknown;
async function call(handler: Handler, id: string, body: unknown): Promise<{ status: number; body: Record<string, unknown> }> {
	const event = {
		params: { id },
		locals: { user: { id: 'editor-1', role: 'admin' } },
		request: new Request('http://localhost/api', { method: 'POST', body: JSON.stringify(body) }),
	} as never;
	try {
		const res = (await handler(event)) as Response;
		return { status: res.status, body: res.status === 204 ? {} : await res.json() };
	} catch (e) {
		const err = e as { status?: number; body?: Record<string, unknown> };
		if (typeof err?.status !== 'number') throw e;
		return { status: err.status, body: err.body ?? {} };
	}
}

describe.skipIf(!ctx.url)('K5 conflicts on PostgreSQL', () => {
	let admin: postgres.Sql;

	const blockState = async (id: string) =>
		(await admin.unsafe(`select config, enabled, version from ${S}.manual_blocks where id = $1`, [id]))[0];
	const order = async (table: string, where: string) =>
		(await admin.unsafe(`select id from ${S}.${table} where ${where} order by "${table === 'manual_blocks' ? 'sort_order' : 'order'}", id`)).map((r) => r.id);

	beforeAll(async () => {
		admin = postgres(ctx.url, { max: 1, onnotice: () => {} });
		await admin.unsafe(`create schema ${S}`);
		for (const t of TABLES) await admin.unsafe(`create table ${S}.${t} (like public.${t} including all)`);
		await admin.unsafe(`set search_path to ${S}`);
		await admin.unsafe(MIGRATION);
		await admin.unsafe(`set search_path to public`);
		await admin.unsafe(`
			create function ${S}.injected_failure() returns trigger language plpgsql as $$
			begin raise exception 'injected failure while reordering'; end $$`);
	});

	afterAll(async () => {
		await admin?.unsafe(`drop schema if exists ${S} cascade`);
		await admin?.end();
		await db.$client.end();
	});

	beforeEach(async () => {
		for (const t of ['manual_blocks', 'colors', 'typography_styles']) {
			await admin.unsafe(`drop trigger if exists fail_reorder on ${S}.${t}`);
		}
		await admin.unsafe(`truncate ${TABLES.map((t) => `${S}.${t}`).join(', ')}`);
		await admin.unsafe(`insert into ${S}.manual_pages (id, title, slug, is_landing, sort_order) values ('p', 'Page', 'page', false, 0)`);
		await admin.unsafe(`insert into ${S}.manual_blocks (id, page_id, type, config, sort_order) values
			('b1', 'p', 'rich_text', '{"html":"original"}', 10),
			('b2', 'p', 'rich_text', '{}', 20),
			('b3', 'p', 'rich_text', '{}', 30)`);
		await admin.unsafe(`insert into ${S}.color_palettes (id, name, "order") values ('pal', 'Main', 0)`);
		await admin.unsafe(`insert into ${S}.colors (id, palette_id, name, hex, "order") values
			('c1', 'pal', 'One', '#111111', 0), ('c2', 'pal', 'Two', '#222222', 1), ('c3', 'pal', 'Three', '#333333', 2),
			('u1', null, 'Loose', '#444444', 0)`);
		await admin.unsafe(`insert into ${S}.typography_fonts (id, name, role) values ('f', 'Sans', 'body')`);
		await admin.unsafe(`insert into ${S}.typography_styles (id, font_id, name, "order", theme) values
			('s1', 'f', 'H1', 0, 'light'), ('s2', 'f', 'H2', 1, 'dark'), ('s3', 'f', 'Body', 2, 'light')`);
	});

	describe('block edits from two tabs', () => {
		it('accepts the first save and rejects the second stale one without overwriting it', async () => {
			const first = await call(blockRoute.PATCH, 'b1', { config: { html: 'tab A' }, version: 1 });
			expect(first.status).toBe(200);
			expect(first.body).toMatchObject({ version: 2, config: { html: 'tab A' } });

			const second = await call(blockRoute.PATCH, 'b1', { config: { html: 'tab B' }, version: 1 });
			expect(second.status).toBe(409);
			expect(second.body).toMatchObject({ code: 'version_conflict', current: { id: 'b1', version: 2, config: { html: 'tab A' } } });
			expect(await blockState('b1')).toMatchObject({ config: { html: 'tab A' }, version: 2 });
		});

		it('saves the second version only when it is deliberately based on the newer one', async () => {
			await call(blockRoute.PATCH, 'b1', { config: { html: 'tab A' }, version: 1 });
			const overwrite = await call(blockRoute.PATCH, 'b1', { config: { html: 'tab B' }, version: 2 });
			expect(overwrite.status).toBe(200);
			expect(await blockState('b1')).toMatchObject({ config: { html: 'tab B' }, version: 3 });
		});

		it('lets exactly one of two simultaneous saves win', async () => {
			const results = await Promise.all([
				call(blockRoute.PATCH, 'b1', { config: { html: 'A' }, version: 1 }),
				call(blockRoute.PATCH, 'b1', { config: { html: 'B' }, version: 1 }),
			]);
			expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
			const winner = results.find((r) => r.status === 200)!.body.config;
			expect(await blockState('b1')).toMatchObject({ config: winner, version: 2 });
		});

		it('treats enabled as content and requires a version for every content change', async () => {
			expect((await call(blockRoute.PATCH, 'b1', { enabled: false })).status).toBe(428);
			expect((await call(blockRoute.PATCH, 'b1', { anchor: 'x', version: '1' })).status).toBe(428);
			expect((await call(blockRoute.PATCH, 'b1', { config: [], version: 1 })).status).toBe(400);
			expect(await blockState('b1')).toMatchObject({ enabled: true, version: 1 });
		});

		it('moves blocks without touching their version and keeps clean gaps', async () => {
			const moved = await call(blockRoute.PATCH, 'b3', { beforeId: 'b1' });
			expect(moved.status).toBe(200);
			expect(await order('manual_blocks', `page_id = 'p'`)).toEqual(['b3', 'b1', 'b2']);
			const sorts = await admin.unsafe(`select sort_order from ${S}.manual_blocks order by sort_order`);
			expect(sorts.map((r) => r.sort_order)).toEqual([10, 20, 30]);
			expect(await blockState('b3')).toMatchObject({ version: 1 });
		});

		it('rolls back a failed move completely, including a content change in the same request', async () => {
			await admin.unsafe(`create trigger fail_reorder before update of sort_order on ${S}.manual_blocks
				for each row when (new.id = 'b2') execute function ${S}.injected_failure()`);
			await expect(call(blockRoute.PATCH, 'b3', { beforeId: 'b1', config: { html: 'moved' }, version: 1 })).rejects.toThrow();
			expect(await order('manual_blocks', `page_id = 'p'`)).toEqual(['b1', 'b2', 'b3']);
			expect(await blockState('b3')).toMatchObject({ config: {}, version: 1 });
		});

		it('rejects a move target on another page', async () => {
			await admin.unsafe(`insert into ${S}.manual_pages (id, title, slug, is_landing, sort_order) values ('q', 'Other', 'other', false, 1)`);
			await admin.unsafe(`insert into ${S}.manual_blocks (id, page_id, type, config, sort_order) values ('x1', 'q', 'rich_text', '{}', 10)`);
			expect((await call(blockRoute.PATCH, 'b1', { afterId: 'x1' })).status).toBe(400);
			expect(await order('manual_blocks', `page_id = 'p'`)).toEqual(['b1', 'b2', 'b3']);
		});
	});

	describe('colour reordering', () => {
		it('stores the whole new order of the palette', async () => {
			const res = await call(colorReorder.POST, '', { ids: ['c3', 'c1', 'c2'], expected: ['c1', 'c2', 'c3'] });
			expect(res).toEqual({ status: 200, body: { ok: true, order: ['c3', 'c1', 'c2'] } });
			expect(await order('colors', `palette_id = 'pal'`)).toEqual(['c3', 'c1', 'c2']);
		});

		it('keeps the whole old order when writing fails midway', async () => {
			// c3 and c1 are written first, then c2 fails
			await admin.unsafe(`create trigger fail_reorder before update on ${S}.colors
				for each row when (new.id = 'c2') execute function ${S}.injected_failure()`);
			await expect(call(colorReorder.POST, '', { ids: ['c3', 'c1', 'c2'] })).rejects.toThrow();
			expect(await order('colors', `palette_id = 'pal'`)).toEqual(['c1', 'c2', 'c3']);
		});

		it('rejects a move based on an order that changed elsewhere', async () => {
			await call(colorReorder.POST, '', { ids: ['c2', 'c1', 'c3'], expected: ['c1', 'c2', 'c3'] });
			const stale = await call(colorReorder.POST, '', { ids: ['c3', 'c1', 'c2'], expected: ['c1', 'c2', 'c3'] });
			expect(stale).toMatchObject({ status: 409, body: { code: 'order_conflict' } });
			expect(await order('colors', `palette_id = 'pal'`)).toEqual(['c2', 'c1', 'c3']);
		});

		it('rejects mixing palettes and unknown colours', async () => {
			expect((await call(colorReorder.POST, '', { ids: ['c1', 'u1'] })).status).toBe(400);
			expect((await call(colorReorder.POST, '', { ids: ['c1', 'gone'] })).status).toBe(409);
		});
	});

	describe('style reordering', () => {
		it('reorders one theme among its own slots and leaves other styles in place', async () => {
			const res = await call(styleReorder.POST, 'f', { ids: ['s3', 's1'], expected: ['s1', 's3'] });
			expect(res.status).toBe(200);
			expect(await order('typography_styles', `font_id = 'f'`)).toEqual(['s3', 's2', 's1']);
		});

		it('keeps the whole old order when writing fails midway', async () => {
			await admin.unsafe(`create trigger fail_reorder before update on ${S}.typography_styles
				for each row when (new.id = 's1') execute function ${S}.injected_failure()`);
			await expect(call(styleReorder.POST, 'f', { ids: ['s3', 's2', 's1'] })).rejects.toThrow();
			expect(await order('typography_styles', `font_id = 'f'`)).toEqual(['s1', 's2', 's3']);
		});

		it('rejects styles of another font', async () => {
			expect((await call(styleReorder.POST, 'other', { ids: ['s1'] })).status).toBe(409);
		});
	});
});
