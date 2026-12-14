/**
 * Welcome wizard (audit A01, acceptance K1) against real PostgreSQL.
 *
 * Opt-in: set WELCOME_TEST_DATABASE_URL to a database whose `public` schema is
 * migrated (a local dev database is fine). Skipped otherwise.
 *
 * Nothing outside the test's own schema is read or written apart from the
 * table definitions: the test creates a throw-away schema, copies the five
 * tables involved with CREATE TABLE … (LIKE public.… INCLUDING ALL), points the
 * app's connection at it via search_path and drops it afterwards. A failure
 * in the middle of sample creation is injected with a trigger in that schema,
 * so no test hook exists in production code.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import postgres from 'postgres';

const ctx = vi.hoisted(() => ({
	url: process.env.WELCOME_TEST_DATABASE_URL ?? '',
	schema: `welcome_it_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`,
}));

vi.mock('$env/dynamic/private', () => ({ env: {} }));
vi.mock('$lib/paraglide/runtime', () => ({ getLocale: () => 'en' }));
vi.mock('$db', async () => {
	const { drizzle } = await import('drizzle-orm/postgres-js');
	const { default: pg } = await import('postgres');
	const schema = await import('../../src/lib/db/schema');
	// Lazy: no connection is opened unless a test runs
	const client = pg(ctx.url || 'postgres://unused@127.0.0.1:1/unused', {
		max: 5, onnotice: () => {}, connection: { search_path: ctx.schema },
	});
	return { db: drizzle(client, { schema }) };
});

import { db } from '$db';
import { actions } from '../../src/routes/admin/welcome/+page.server';

const TABLES = ['brand_settings', 'manual_pages', 'manual_blocks', 'color_palettes', 'colors'];
const S = `"${ctx.schema}"`;

type Event = Parameters<typeof actions.finish>[0];
function event(fields: Record<string, string> = {}): Event {
	const body = new FormData();
	for (const [k, v] of Object.entries(fields)) body.set(k, v);
	const request = new Request('http://localhost/admin/welcome', { method: 'POST', body });
	return { request, locals: { user: { role: 'admin' } } } as unknown as Event;
}
const form = (over: Record<string, string> = {}) => ({
	name: 'Acme', primaryColor: '#AA3300', language: 'en', accessMode: 'public',
	logoPath: '/uploads/acme.svg', sample: 'yes', ...over,
});

describe.skipIf(!ctx.url)('welcome wizard on PostgreSQL', () => {
	let admin: postgres.Sql;

	async function snapshot() {
		const pages = await admin.unsafe(`
			select p.slug, p.title, p.description, p.is_landing,
			       coalesce(array_agg(b.type order by b.sort_order) filter (where b.id is not null), '{}') as blocks
			from ${S}.manual_pages p left join ${S}.manual_blocks b on b.page_id = p.id
			group by p.id order by p.is_landing desc, p.slug`);
		const [{ palettes }] = await admin.unsafe(`select count(*)::int as palettes from ${S}.color_palettes`);
		const colours = await admin.unsafe(`select name, hex from ${S}.colors order by "order", name`);
		const settings = await admin.unsafe(`select name, default_language, onboarded_at from ${S}.brand_settings`);
		return { pages: pages.map((p) => ({ ...p })), palettes: palettes as number, colours: colours.map((c) => ({ ...c })), settings: settings.map((s) => ({ ...s })) };
	}

	const ONE_SAMPLE_SET_EN = [
		{ slug: '', title: 'Acme', description: 'Approved rules, assets and design principles.', is_landing: true, blocks: ['rich_text'] },
		{ slug: 'colours', title: 'Colours', description: 'The brand palette and how to use it.', is_landing: false, blocks: ['colors', 'contrast_checker'] },
		{ slug: 'logo', title: 'Logo', description: 'The logo, its clear space and minimum size.', is_landing: false, blocks: ['logo_spec'] },
		{ slug: 'voice-tone', title: 'Voice & tone', description: 'How we write.', is_landing: false, blocks: ['rich_text', 'do_dont'] },
	];

	beforeAll(async () => {
		admin = postgres(ctx.url, { max: 1, onnotice: () => {} });
		await admin.unsafe(`create schema ${S}`);
		for (const t of TABLES) await admin.unsafe(`create table ${S}.${t} (like public.${t} including all)`);
		await admin.unsafe(`
			create function ${S}.injected_failure() returns trigger language plpgsql as $$
			begin raise exception 'injected failure while creating the sample'; end $$`);
	});

	afterAll(async () => {
		await admin?.unsafe(`drop schema if exists ${S} cascade`);
		await admin?.end();
		await db.$client.end();
	});

	beforeEach(async () => {
		await admin.unsafe(`drop trigger if exists fail_sample on ${S}.manual_blocks`);
		await admin.unsafe(`truncate ${TABLES.map((t) => `${S}.${t}`).join(', ')}`);
		// A clean install as left by migration 0008
		await admin.unsafe(`insert into ${S}.manual_pages (id, title, slug, is_landing, sort_order) values ('landing', 'Brand Manual', '', true, 0)`);
	});

	it('rolls back an interrupted sample and keeps the wizard open; the retry creates exactly one set', async () => {
		// Fails on the very last block, after landing, colours and the first pages were written
		await admin.unsafe(`create trigger fail_sample before insert on ${S}.manual_blocks
			for each row when (new.type = 'do_dont') execute function ${S}.injected_failure()`);

		// Drizzle wraps the driver error ("Failed query: insert into manual_blocks …");
		// the trigger's exception itself is the wrapper's cause
		const failure: unknown = await Promise.resolve().then(() => actions.finish(event(form()))).then(
			() => { throw new Error('finish should have failed'); },
			(e: unknown) => e,
		);
		expect(failure).toBeInstanceOf(Error);
		expect((failure as Error).cause).toMatchObject({
			name: 'PostgresError',
			code: 'P0001',
			message: 'injected failure while creating the sample',
		});
		expect(await snapshot()).toEqual({
			pages: [{ slug: '', title: 'Brand Manual', description: null, is_landing: true, blocks: [] }],
			palettes: 0, colours: [], settings: [],
		});

		await admin.unsafe(`drop trigger fail_sample on ${S}.manual_blocks`);
		expect(await actions.finish(event(form()))).toEqual({ done: true, sample: true });

		const after = await snapshot();
		expect(after.pages).toEqual(ONE_SAMPLE_SET_EN);
		expect(after.palettes).toBe(1);
		expect(after.colours.map((c) => c.hex)).toEqual(['#aa3300', '#1a1a1a', '#f7f5f0']);
		expect(after.settings).toHaveLength(1);
		expect(after.settings[0].name).toBe('Acme');
		expect(after.settings[0].onboarded_at).toBeInstanceOf(Date);
	});

	it('is idempotent when finish is submitted again, even in another language', async () => {
		await actions.finish(event(form()));
		const first = await snapshot();
		await actions.finish(event(form()));
		await actions.finish(event(form({ language: 'cs', name: 'Acme CZ' })));

		const again = await snapshot();
		expect(again.pages).toEqual(ONE_SAMPLE_SET_EN);
		expect(again.palettes).toBe(1);
		expect(again.colours).toEqual(first.colours);
		// The wizard's own fields are its input and do follow the latest submission
		expect(again.settings).toMatchObject([{ name: 'Acme CZ', default_language: 'cs' }]);
	});

	it('serialises concurrent submissions into one sample set', async () => {
		const results = await Promise.allSettled([1, 2, 3, 4].map(() => actions.finish(event(form()))));
		expect(results.map((r) => r.status)).toEqual(['fulfilled', 'fulfilled', 'fulfilled', 'fulfilled']);

		const after = await snapshot();
		expect(after.pages).toEqual(ONE_SAMPLE_SET_EN);
		expect(after.palettes).toBe(1);
		expect(after.colours).toHaveLength(3);
		expect(after.settings).toHaveLength(1);
	});

	it('never overwrites existing content', async () => {
		await admin.unsafe(`update ${S}.manual_pages set title = 'Our handbook', description = 'Written by us' where id = 'landing'`);
		await admin.unsafe(`insert into ${S}.manual_blocks (id, page_id, type, sort_order) values ('own-block', 'landing', 'divider', 10)`);
		await admin.unsafe(`insert into ${S}.manual_pages (id, title, slug, description, sort_order) values ('own-colours', 'Barvy', 'barvy', 'Our own colours page', 5)`);
		await admin.unsafe(`insert into ${S}.colors (id, name, hex) values ('own-colour', 'Signal', '#ff0000')`);

		await actions.finish(event(form({ logoPath: '' })));

		const after = await snapshot();
		expect(after.pages).toEqual([
			{ slug: '', title: 'Our handbook', description: 'Written by us', is_landing: true, blocks: ['divider'] },
			{ slug: 'barvy', title: 'Barvy', description: 'Our own colours page', is_landing: false, blocks: [] },
			{ slug: 'voice-tone', title: 'Voice & tone', description: 'How we write.', is_landing: false, blocks: ['rich_text', 'do_dont'] },
		]);
		expect(after.palettes).toBe(0);
		expect(after.colours).toEqual([{ name: 'Signal', hex: '#ff0000' }]);
	});

	it('keeps an empty manual when no sample is chosen', async () => {
		expect(await actions.finish(event(form({ sample: 'no' })))).toEqual({ done: true, sample: false });

		const after = await snapshot();
		expect(after.pages).toEqual([{ slug: '', title: 'Brand Manual', description: null, is_landing: true, blocks: [] }]);
		expect(after.palettes).toBe(0);
		expect(after.colours).toEqual([]);
		expect(after.settings[0].onboarded_at).toBeInstanceOf(Date);
	});

	it('skip only records onboarding', async () => {
		await expect(Promise.resolve().then(() => actions.skip(event()))).rejects.toMatchObject({ status: 303, location: '/admin' });

		const after = await snapshot();
		expect(after.pages).toEqual([{ slug: '', title: 'Brand Manual', description: null, is_landing: true, blocks: [] }]);
		expect(after.settings).toMatchObject([{ name: 'My Brand' }]);
		expect(after.settings[0].onboarded_at).toBeInstanceOf(Date);
	});
});
