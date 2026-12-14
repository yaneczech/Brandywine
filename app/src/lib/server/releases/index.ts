/**
 * Releases (K7): immutable published versions of the manual.
 *
 * Editors keep working in `public` (the draft). An admin publishes: the
 * content tables are copied into a new schema `brandywine_release_<id>` in one
 * REPEATABLE READ transaction and the newest row of `releases` becomes what
 * readers, exports, MCP and /uploads see (hooks.server.ts switches each
 * request with a transaction-local search_path). Rolling back adds a new row
 * that points at an older schema; nothing is copied, edited or dropped.
 *
 * Accounts, teams, permissions and the access fields of brand_settings are
 * never part of a release and stay live.
 */
import { access } from 'node:fs/promises';
import { sql } from 'drizzle-orm';
import { env } from '$env/dynamic/private';
import { baseDb, RELEASE_SCHEMA_RE, type DbTransaction } from '$db';
import { getBlockDefinition } from '$lib/blocks';
import { activeRuntimePlugins } from '$server/runtime-plugins';
import { checkBlocks, uploadFilePath, type BlockRow } from './checks';
import { alignReleaseSchema, createReleaseSchema, diffSchemas, type ReleaseDiff } from './snapshot';

export { RELEASE_TABLES, LIVE_BRAND_COLUMNS, type ReleaseDiff } from './snapshot';

const DRAFT_SCHEMA = 'public';

export type Release = {
	id: number;
	schemaName: string;
	kind: 'publish' | 'rollback';
	sourceReleaseId: number | null;
	note: string | null;
	summary: ReleaseSummary;
	publishedByName: string | null;
	publishedAt: string;
};

export type ReleaseSummary = Partial<ReleaseDiff> & { rolledBackFrom?: number | null };

type ReleaseRow = {
	id: number;
	schema_name: string;
	kind: 'publish' | 'rollback';
	source_release_id: number | null;
	note: string | null;
	summary: ReleaseSummary | null;
	published_by_name: string | null;
	published_at: Date | string;
};

function toRelease(row: ReleaseRow): Release {
	return {
		id: Number(row.id),
		schemaName: row.schema_name,
		kind: row.kind,
		sourceReleaseId: row.source_release_id === null ? null : Number(row.source_release_id),
		note: row.note,
		summary: row.summary ?? {},
		publishedByName: row.published_by_name,
		publishedAt: new Date(row.published_at).toISOString()
	};
}

export function releaseSchemaName(id: number): string {
	if (!Number.isSafeInteger(id) || id < 1) throw new Error(`Invalid release id: ${id}`);
	return `brandywine_release_${id}`;
}

/** Postgres "relation does not exist": migration 0036 not applied yet, so nothing was ever published. */
function isMissingReleasesTable(e: unknown): boolean {
	return typeof e === 'object' && e !== null && (e as { code?: string }).code === '42P01';
}

const RELEASE_COLUMNS = sql.raw('id, schema_name, kind, source_release_id, note, summary, published_by_name, published_at');

type Executor = Pick<DbTransaction, 'execute'>;

async function latestRelease(exec: Executor): Promise<Release | null> {
	const rows = await exec.execute<ReleaseRow>(sql`select ${RELEASE_COLUMNS} from releases order by id desc limit 1`);
	return rows[0] ? toRelease(rows[0]) : null;
}

/**
 * The release readers see now, or null before the first publish. One indexed
 * row per call and deliberately not cached, so a publish or rollback in any
 * process is visible to the next request.
 */
export async function currentRelease(): Promise<Release | null> {
	try {
		return await latestRelease(baseDb);
	} catch (e) {
		if (isMissingReleasesTable(e)) return null;
		throw e;
	}
}

export async function listReleases(limit = 50): Promise<Release[]> {
	try {
		const rows = await baseDb.execute<ReleaseRow>(sql`select ${RELEASE_COLUMNS} from releases order by id desc limit ${limit}`);
		return [...rows].map(toRelease);
	} catch (e) {
		if (isMissingReleasesTable(e)) return [];
		throw e;
	}
}

const ALIGN_LOCK = sql`select pg_advisory_xact_lock(hashtext('brandywine:release-align'))`;
const aligned = new Set<string>();

/**
 * After an upgrade, older release schemas may miss columns the app now
 * selects. Adds them once per schema and process before the first scoped read.
 */
export async function ensureReleaseAligned(schemaName: string): Promise<void> {
	if (aligned.has(schemaName)) return;
	if (!RELEASE_SCHEMA_RE.test(schemaName)) throw new Error(`Invalid release schema: ${schemaName}`);
	await baseDb.transaction(async (tx) => {
		await tx.execute(ALIGN_LOCK);
		await alignReleaseSchema(tx, DRAFT_SCHEMA, schemaName);
	});
	aligned.add(schemaName);
}

/** What publishing now would change, compared with the current release. */
export async function draftChanges(current: Release | null): Promise<ReleaseDiff> {
	return baseDb.transaction(async (tx) => diffSchemas(tx, DRAFT_SCHEMA, DRAFT_SCHEMA, current?.schemaName ?? null), {
		isolationLevel: 'repeatable read',
		accessMode: 'read only'
	});
}

// ── Checks before publishing ───────────────────────────────────────────────────

export type ReleaseIssue = {
	severity: 'error' | 'warning';
	code: 'unknown_block' | 'plugin_block' | 'missing_block_file' | 'missing_page_image' | 'missing_brand_file' | 'missing_font_file';
	href: string;
	fontId?: string;
	fontName?: string;
	pageId?: string;
	pageTitle?: string;
	blockId?: string;
	blockType?: string;
	field?: string;
	path?: string;
};

const UPLOAD_DIR = env.UPLOAD_DIR ?? './uploads';
const BRAND_FILE_FIELDS = [
	['logo_path', 'logoPath'],
	['logo_dark_path', 'logoDarkPath'],
	['favicon_path', 'faviconPath']
] as const;

const uploadFile = (path: string) => uploadFilePath(path, UPLOAD_DIR);

/**
 * Blocking problems and warnings for the current draft: blocks that cannot be
 * frozen (plugins, unknown types), missing local uploads referenced by blocks,
 * pages, brand and fonts. Database reads go through `exec` (the publish
 * transaction when rechecking); file existence is read from disk and is not
 * part of any transaction.
 */
export async function validateDraft(exec: Executor = baseDb): Promise<ReleaseIssue[]> {
	await activeRuntimePlugins(); // registers runtime plugin block types
	const issues: ReleaseIssue[] = [];

	const blockRows = await exec.execute<BlockRow>(sql`
		select b.id, b.type, b.config, b.page_id, p.title from manual_blocks b join manual_pages p on p.id = b.page_id
		where b.enabled and p.enabled order by p.title, b.sort_order, b.id`);
	for (const found of await checkBlocks([...blockRows], getBlockDefinition, UPLOAD_DIR)) {
		const b = found.block;
		issues.push({
			// Plugin output is not frozen in a release, so it blocks; so does a block nobody can render.
			severity: 'error',
			code: found.code,
			href: `/admin/manual/${b.page_id}?block=${b.id}`,
			pageId: b.page_id,
			pageTitle: b.title,
			blockId: b.id,
			blockType: b.type,
			...(found.code === 'missing_block_file' ? { path: found.path } : {})
		});
	}

	const pageImages = await exec.execute<{ id: string; title: string; card_image: string | null; feature_image: string | null }>(sql`
		select id, title, card_image, feature_image from manual_pages
		where enabled and (card_image is not null or feature_image is not null)`);
	for (const p of pageImages) {
		for (const [value, field] of [[p.card_image, 'cardImage'], [p.feature_image, 'featureImage']] as const) {
			const file = value ? uploadFilePath(value, UPLOAD_DIR) : null;
			if (!value || !file) continue;
			if (!(await access(file).then(() => true, () => false))) {
				issues.push({ severity: 'error', code: 'missing_page_image', href: `/admin/manual/${p.id}`, pageId: p.id, pageTitle: p.title, field, path: value });
			}
		}
	}

	const [brand] = await exec.execute<{ logo_path: string | null; logo_dark_path: string | null; favicon_path: string | null }>(sql`
		select logo_path, logo_dark_path, favicon_path from brand_settings where id = 1`);
	if (brand) {
		for (const [column, field] of BRAND_FILE_FIELDS) {
			const value = brand[column];
			const file = value ? uploadFile(value) : null;
			if (!value || !file) continue;
			const exists = await access(file).then(() => true, () => false);
			if (!exists) issues.push({ severity: 'error', code: 'missing_brand_file', href: '/admin/brand', field, path: value });
		}
	}

	const fontFiles = await exec.execute<{ id: string; font_id: string; storage_path: string; name: string }>(sql`
		select f.id, f.font_id, f.storage_path, t.name from typography_font_files f
		join typography_fonts t on t.id = f.font_id order by t.name, f.id limit 500`);
	for (const f of fontFiles) {
		const file = uploadFile(f.storage_path);
		if (!file) continue;
		const exists = await access(file).then(() => true, () => false);
		if (!exists) issues.push({ severity: 'error', code: 'missing_font_file', href: '/admin/typography', fontId: f.font_id, fontName: f.name, path: f.storage_path });
	}
	return issues;
}

// ── Publish and roll back ──────────────────────────────────────────────────────

export type Actor = { id: string; name: string | null; email: string };

/**
 * blocked: the draft has errors. stale: another publish or rollback happened
 * since the admin reviewed the page. no_changes: the draft equals what readers see.
 */
export type ReleaseErrorCode = 'blocked' | 'not_found' | 'already_current' | 'nothing_published' | 'stale' | 'no_changes';

export class ReleaseError extends Error {
	readonly code: ReleaseErrorCode;
	readonly issues: ReleaseIssue[];
	constructor(code: ReleaseErrorCode, issues: ReleaseIssue[] = []) {
		super(code);
		this.code = code;
		this.issues = issues;
	}
}

/** Serialises publish and rollback. LOCK TABLE does not take the snapshot, so the copy sees every earlier publish. */
async function lockReleases(tx: DbTransaction): Promise<void> {
	await tx.execute(sql`lock table releases in share row exclusive mode`);
}

function cleanNote(note: string | null | undefined): string | null {
	const value = (note ?? '').trim().slice(0, 500);
	return value || null;
}

/**
 * `expectedReleaseId` is the release the admin saw when reviewing the changes
 * (null = nothing published yet). If another publish or rollback happened
 * since, nothing is written and the admin has to review again; this also makes
 * a double click harmless. `undefined` skips the check (scripts, tests).
 */
export async function publishRelease(actor: Actor, note?: string | null, expectedReleaseId?: number | null): Promise<Release> {
	const issues = await validateDraft();
	if (issues.some((i) => i.severity === 'error')) throw new ReleaseError('blocked', issues);

	return baseDb.transaction(async (tx) => {
		await lockReleases(tx);
		const previous = await latestRelease(tx);
		if (expectedReleaseId !== undefined && (previous?.id ?? null) !== expectedReleaseId) throw new ReleaseError('stale');
		// Recheck on the snapshot the copy will use. Files are read from disk at this moment; a file removed
		// after this check but before commit is not detected (database and filesystem do not share a transaction).
		const recheck = await validateDraft(tx);
		if (recheck.some((i) => i.severity === 'error')) throw new ReleaseError('blocked', recheck);
		if (previous) {
			// Compare against a schema with today's columns, or every row would look changed after an upgrade
			await tx.execute(ALIGN_LOCK);
			await alignReleaseSchema(tx, DRAFT_SCHEMA, previous.schemaName);
		}
		const summary: ReleaseSummary = await diffSchemas(tx, DRAFT_SCHEMA, DRAFT_SCHEMA, previous?.schemaName ?? null);
		if (previous && summary.total === 0) throw new ReleaseError('no_changes');
		const [{ id }] = await tx.execute<{ id: number }>(sql`select nextval(pg_get_serial_sequence('releases', 'id'))::int as id`);
		const schemaName = releaseSchemaName(id);
		await createReleaseSchema(tx, DRAFT_SCHEMA, schemaName);
		const [row] = await tx.execute<ReleaseRow>(sql`
			insert into releases (id, schema_name, kind, note, summary, published_by, published_by_name)
			values (${id}, ${schemaName}, 'publish', ${cleanNote(note)}, ${JSON.stringify(summary)}::jsonb, ${actor.id}, ${actor.name || actor.email})
			returning ${RELEASE_COLUMNS}`);
		aligned.add(schemaName);
		return toRelease(row);
	}, { isolationLevel: 'repeatable read' });
}

/** Makes an earlier release current again by recording a new release that points at its schema. */
export async function rollbackRelease(actor: Actor, targetId: number, note?: string | null, expectedReleaseId?: number | null): Promise<Release> {
	return baseDb.transaction(async (tx) => {
		await lockReleases(tx);
		const current = await latestRelease(tx);
		if (!current) throw new ReleaseError('nothing_published');
		if (expectedReleaseId !== undefined && current.id !== expectedReleaseId) throw new ReleaseError('stale');
		const [target] = await tx.execute<ReleaseRow>(sql`select ${RELEASE_COLUMNS} from releases where id = ${targetId}`);
		if (!target) throw new ReleaseError('not_found');
		if (target.schema_name === current.schemaName) throw new ReleaseError('already_current');

		await tx.execute(ALIGN_LOCK);
		await alignReleaseSchema(tx, DRAFT_SCHEMA, target.schema_name);
		const diff = await diffSchemas(tx, DRAFT_SCHEMA, target.schema_name, current.schemaName);
		const summary: ReleaseSummary = { ...diff, rolledBackFrom: current.id };
		const sourceId = Number(target.kind === 'rollback' && target.source_release_id ? target.source_release_id : target.id);
		const [row] = await tx.execute<ReleaseRow>(sql`
			insert into releases (schema_name, kind, source_release_id, note, summary, published_by, published_by_name)
			values (${target.schema_name}, 'rollback', ${sourceId}, ${cleanNote(note)}, ${JSON.stringify(summary)}::jsonb, ${actor.id}, ${actor.name || actor.email})
			returning ${RELEASE_COLUMNS}`);
		aligned.add(target.schema_name);
		return toRelease(row);
	});
}

/**
 * The draft was last published as this release. After a rollback it differs
 * from what readers see, and publishing it would bring those edits back.
 */
export async function draftBaseRelease(current: Release | null): Promise<Release | null> {
	if (!current || current.kind !== 'rollback') return current;
	const rows = await baseDb.execute<ReleaseRow>(sql`
		select ${RELEASE_COLUMNS} from releases where kind = 'publish' order by id desc limit 1`);
	return rows[0] ? toRelease(rows[0]) : null;
}

// ── Files ──────────────────────────────────────────────────────────────────────

/**
 * Whether any release still contains this asset. Its files must stay on disk
 * even when the draft row is deleted, or older releases (and rollbacks to
 * them) would serve broken images and downloads. One primary-key probe per
 * release schema.
 */
export async function assetHeldByRelease(assetId: string): Promise<boolean> {
	let schemas: string[];
	try {
		const rows = await baseDb.execute<{ schema_name: string }>(sql`select distinct schema_name from releases`);
		schemas = [...rows].map((r) => r.schema_name).filter((name) => RELEASE_SCHEMA_RE.test(name));
	} catch (e) {
		if (isMissingReleasesTable(e)) return false;
		throw e;
	}
	if (!schemas.length) return false;
	const probes = sql.join(
		schemas.map((name) => sql`select 1 from ${sql.raw(`"${name}"`)}.assets where id = ${assetId}`),
		sql` union all `
	);
	const rows = await baseDb.execute(sql`select exists (${probes}) as held`);
	return Boolean((rows[0] as { held?: boolean } | undefined)?.held);
}
