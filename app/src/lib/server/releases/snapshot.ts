/**
 * SQL for release schemas. Every function takes the transaction and the schema
 * names explicitly (the draft is `public` in the app; tests use a scratch
 * schema). Identifiers are validated before they reach SQL.
 */
import { sql, type SQL } from 'drizzle-orm';
import type { DbTransaction } from '$db';

/** Content copied into every release. Accounts, teams, permissions, plugins, webhooks and analytics stay live. */
export const RELEASE_TABLES = [
	'folders',
	'assets',
	'asset_versions',
	'color_palettes',
	'colors',
	'color_gradients',
	'typography_fonts',
	'typography_font_files',
	'typography_styles',
	'manual_pages',
	'manual_blocks'
] as const;
export type ReleaseTable = (typeof RELEASE_TABLES)[number] | 'brand_settings';

/** brand_settings rows are frozen here; a view named brand_settings joins the live fields back in. */
export const BRAND_SNAPSHOT_TABLE = 'brand_settings_release';

/**
 * brand_settings columns that are instance settings, not content: access
 * restrictions and language. They always come from the live row, so a
 * rollback can never reopen a manual that was locked after publishing.
 */
export const LIVE_BRAND_COLUMNS = [
	'access_mode',
	'access_password',
	'email_whitelist',
	'onboarded_at',
	'active_languages',
	'default_language'
] as const;

const IDENT_RE = /^[a-z_][a-z0-9_]*$/;

export function ident(name: string): SQL {
	if (!IDENT_RE.test(name)) throw new Error(`Unsafe SQL identifier: ${name}`);
	return sql.raw(`"${name}"`);
}

function table(schemaName: string, tableName: string): SQL {
	return sql`${ident(schemaName)}.${ident(tableName)}`;
}

/** Where brand settings rows live in a schema: the table in the draft, the frozen copy in a release. */
function brandTable(schemaName: string, draftSchema: string): string {
	return schemaName === draftSchema ? 'brand_settings' : BRAND_SNAPSHOT_TABLE;
}

type Column = { name: string; type: string; notNull: boolean; defaultExpr: string | null };

async function columnsOf(tx: DbTransaction, schemaName: string, tableName: string): Promise<Column[]> {
	const rows = await tx.execute<{ name: string; type: string; not_null: boolean; default_expr: string | null }>(sql`
		select a.attname as name,
		       format_type(a.atttypid, a.atttypmod) as type,
		       a.attnotnull as not_null,
		       pg_get_expr(d.adbin, d.adrelid) as default_expr
		from pg_attribute a
		join pg_class c on c.oid = a.attrelid
		join pg_namespace n on n.oid = c.relnamespace
		left join pg_attrdef d on d.adrelid = a.attrelid and d.adnum = a.attnum
		where n.nspname = ${schemaName} and c.relname = ${tableName}
		  and a.attnum > 0 and not a.attisdropped
		order by a.attnum`);
	return [...rows].map((r) => ({ name: r.name, type: r.type, notNull: r.not_null, defaultExpr: r.default_expr }));
}

async function relationKind(tx: DbTransaction, schemaName: string, name: string): Promise<string | null> {
	const rows = await tx.execute<{ kind: string }>(sql`
		select c.relkind::text as kind from pg_class c join pg_namespace n on n.oid = c.relnamespace
		where n.nspname = ${schemaName} and c.relname = ${name}`);
	return rows[0]?.kind ?? null;
}

async function protect(tx: DbTransaction, schemaName: string, tableName: string): Promise<void> {
	await tx.execute(sql`
		create trigger release_immutable
		before insert or update or delete or truncate on ${table(schemaName, tableName)}
		for each statement execute function public.brandywine_release_immutable()`);
}

async function copyTable(tx: DbTransaction, draftSchema: string, source: string, releaseSchema: string, target: string, withRows: boolean) {
	await tx.execute(sql`create table ${table(releaseSchema, target)} (like ${table(draftSchema, source)} including all)`);
	if (withRows) await tx.execute(sql`insert into ${table(releaseSchema, target)} select * from ${table(draftSchema, source)}`);
	await protect(tx, releaseSchema, target);
}

/** (Re)creates the brand_settings view: frozen columns from the release, live ones from the draft row. */
async function createBrandView(tx: DbTransaction, draftSchema: string, releaseSchema: string): Promise<void> {
	const columns = await columnsOf(tx, draftSchema, 'brand_settings');
	const live = new Set<string>(LIVE_BRAND_COLUMNS);
	const list = sql.join(
		columns.map((c) => (live.has(c.name) || c.name === 'id'
			? sql`l.${ident(c.name)}`
			: sql`s.${ident(c.name)}`)),
		sql`, `
	);
	await tx.execute(sql`drop view if exists ${table(releaseSchema, 'brand_settings')}`);
	await tx.execute(sql`
		create view ${table(releaseSchema, 'brand_settings')} as
		select ${list}
		from ${table(draftSchema, 'brand_settings')} l
		left join ${table(releaseSchema, BRAND_SNAPSHOT_TABLE)} s on s.id = l.id`);
}

/**
 * Copies the draft into a new release schema. Run inside a REPEATABLE READ
 * transaction so every table comes from the same moment.
 */
export async function createReleaseSchema(tx: DbTransaction, draftSchema: string, releaseSchema: string): Promise<void> {
	await tx.execute(sql`create schema ${ident(releaseSchema)}`);
	for (const name of RELEASE_TABLES) await copyTable(tx, draftSchema, name, releaseSchema, name, true);
	await copyTable(tx, draftSchema, 'brand_settings', releaseSchema, BRAND_SNAPSHOT_TABLE, true);
	await createBrandView(tx, draftSchema, releaseSchema);
}

/**
 * Brings an older release up to the current table definitions after an
 * upgrade: adds columns that migrations introduced since (with their
 * defaults), creates content tables it predates (empty — the release had no
 * such content) and restores the brand_settings view. Existing rows and
 * values are never touched. Returns whether anything changed.
 */
export async function alignReleaseSchema(tx: DbTransaction, draftSchema: string, releaseSchema: string): Promise<boolean> {
	let changed = false;
	const pairs: Array<[string, string]> = [
		...RELEASE_TABLES.map((name) => [name, name] as [string, string]),
		['brand_settings', BRAND_SNAPSHOT_TABLE]
	];
	for (const [source, target] of pairs) {
		if (!(await relationKind(tx, releaseSchema, target))) {
			await copyTable(tx, draftSchema, source, releaseSchema, target, false);
			changed = true;
			continue;
		}
		const present = new Set((await columnsOf(tx, releaseSchema, target)).map((c) => c.name));
		for (const column of await columnsOf(tx, draftSchema, source)) {
			if (present.has(column.name)) continue;
			const type = sql.raw(column.type);
			const defaultSql = column.defaultExpr ? sql` default ${sql.raw(column.defaultExpr)}` : sql``;
			const notNull = column.notNull && column.defaultExpr ? sql` not null` : sql``;
			await tx.execute(sql`alter table ${table(releaseSchema, target)} add column if not exists ${ident(column.name)} ${type}${defaultSql}${notNull}`);
			changed = true;
		}
	}
	const viewColumns = (await columnsOf(tx, releaseSchema, 'brand_settings')).map((c) => c.name).join(',');
	const draftColumns = (await columnsOf(tx, draftSchema, 'brand_settings')).map((c) => c.name).join(',');
	if ((await relationKind(tx, releaseSchema, 'brand_settings')) !== 'v' || viewColumns !== draftColumns) {
		await createBrandView(tx, draftSchema, releaseSchema);
		changed = true;
	}
	return changed;
}

export type TableChange = { table: ReleaseTable; added: number; changed: number; removed: number };
export type ChangedPage = { id: string; title: string; status: 'added' | 'changed' | 'removed' };
export type ReleaseDiff = { tables: TableChange[]; pages: ChangedPage[]; pagesTruncated: boolean; total: number };

const PAGE_LIST_LIMIT = 25;

/**
 * What `next` changes against `base` (null = nothing published yet). All
 * comparison runs in PostgreSQL; only counts and up to 25 page titles return.
 */
export async function diffSchemas(tx: DbTransaction, draftSchema: string, next: string, base: string | null): Promise<ReleaseDiff> {
	const tables: TableChange[] = [];
	const pairs: Array<[ReleaseTable, string, string]> = [
		...RELEASE_TABLES.map((name) => [name, name, name] as [ReleaseTable, string, string]),
		['brand_settings', brandTable(next, draftSchema), base ? brandTable(base, draftSchema) : '']
	];
	const liveColumns = sql.raw(`array[${LIVE_BRAND_COLUMNS.map((c) => `'${c}'`).join(',')}]::text[]`);
	for (const [name, nextTable, baseTable] of pairs) {
		const ignore = name === 'brand_settings' ? liveColumns : sql.raw(`array[]::text[]`);
		if (!base) {
			const [row] = await tx.execute<{ n: number }>(sql`select count(*)::int as n from ${table(next, nextTable)}`);
			tables.push({ table: name, added: name === 'brand_settings' ? 0 : row.n, changed: name === 'brand_settings' ? row.n : 0, removed: 0 });
			continue;
		}
		const [row] = await tx.execute<{ added: number; changed: number; removed: number }>(sql`
			select count(*) filter (where b.id is null)::int as added,
			       count(*) filter (where n.id is null)::int as removed,
			       count(*) filter (where n.id is not null and b.id is not null
			                         and (to_jsonb(n) - ${ignore}) is distinct from (to_jsonb(b) - ${ignore}))::int as changed
			from ${table(next, nextTable)} n
			full join ${table(base, baseTable)} b on b.id = n.id`);
		tables.push({ table: name, added: row.added, changed: row.changed, removed: row.removed });
	}

	const pages = base
		? await tx.execute<ChangedPage & { more: boolean }>(sql`
			with page_changes as (
				select coalesce(n.id, b.id) as id, coalesce(n.title, b.title) as title,
				       case when b.id is null then 'added' when n.id is null then 'removed' else 'changed' end as status
				from ${table(next, 'manual_pages')} n
				full join ${table(base, 'manual_pages')} b on b.id = n.id
				where n.id is null or b.id is null or to_jsonb(n) is distinct from to_jsonb(b)
			), block_pages as (
				select distinct coalesce(n.page_id, b.page_id) as id
				from ${table(next, 'manual_blocks')} n
				full join ${table(base, 'manual_blocks')} b on b.id = n.id
				where n.id is null or b.id is null or to_jsonb(n) is distinct from to_jsonb(b)
			), merged as (
				select id, title, status from page_changes
				union
				select bp.id, coalesce(np.title, bpg.title), 'changed'
				from block_pages bp
				left join ${table(next, 'manual_pages')} np on np.id = bp.id
				left join ${table(base, 'manual_pages')} bpg on bpg.id = bp.id
				where bp.id not in (select id from page_changes)
			)
			select id, title, status, count(*) over () > ${PAGE_LIST_LIMIT} as more
			from merged order by title, id limit ${PAGE_LIST_LIMIT}`)
		: await tx.execute<ChangedPage & { more: boolean }>(sql`
			select id, title, 'added' as status, count(*) over () > ${PAGE_LIST_LIMIT} as more
			from ${table(next, 'manual_pages')} order by title, id limit ${PAGE_LIST_LIMIT}`);

	const list = [...pages];
	const total = tables.reduce((sum, t) => sum + t.added + t.changed + t.removed, 0);
	return {
		tables,
		pages: list.map(({ id, title, status }) => ({ id, title, status })),
		pagesTruncated: Boolean(list[0]?.more),
		total
	};
}
