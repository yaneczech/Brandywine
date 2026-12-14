/**
 * Original files that a published release still references. Deleting a draft
 * asset, font file or logo must not remove such a file from disk, or older
 * releases (and rollbacks to them) would serve broken images and downloads.
 *
 * Kept free of SvelteKit imports so $server/storage can use it.
 */
import { sql } from 'drizzle-orm';
import { baseDb, RELEASE_SCHEMA_RE } from '$db';

/** Postgres "relation does not exist": migration 0036 not applied, nothing was ever published. */
function missingReleasesTable(e: unknown): boolean {
	return typeof e === 'object' && e !== null && (e as { code?: string }).code === '42P01';
}

/** Per release schema: which of `paths` appear in its assets, versions, font files or brand paths. */
export function releaseHeldPathsQuery(schemaName: string, paths: string[]) {
	const s = sql.raw(`"${schemaName}"`);
	const list = sql.join(paths.map((path) => sql`${path}`), sql`, `);
	return sql`
		select p.path from unnest(array[${list}]::text[]) as p(path)
		where exists (select 1 from ${s}.assets a
		              where a.storage_path = p.path or a.thumbnail_path = p.path
		                 or exists (select 1 from jsonb_each_text(coalesce(a.converted_paths, '{}'::jsonb)) c where c.value = p.path)
		                 or jsonb_exists(a.metadata -> 'pageThumbs', p.path))
		   or exists (select 1 from ${s}.asset_versions v where v.storage_path = p.path)
		   or exists (select 1 from ${s}.typography_font_files f where f.storage_path = p.path)
		   or exists (select 1 from ${s}.brand_settings_release b
		              where b.logo_path in (p.path, '/uploads/' || p.path)
		                 or b.logo_dark_path in (p.path, '/uploads/' || p.path)
		                 or b.favicon_path in (p.path, '/uploads/' || p.path))`;
}

/**
 * The subset of `paths` (relative to the upload directory) that any release
 * still contains. Waits for a publish in flight (same table lock) so a file
 * that is being snapshotted right now is seen as held. Throws on database
 * errors: callers must then keep the file.
 */
export async function pathsHeldByReleases(paths: string[]): Promise<Set<string>> {
	const wanted = [...new Set(paths.filter(Boolean))];
	if (!wanted.length) return new Set();
	try {
		return await baseDb.transaction(async (tx) => {
			await tx.execute(sql`lock table releases in share row exclusive mode`);
			const names = [...(await tx.execute<{ schema_name: string }>(sql`select distinct schema_name from releases`))]
				.map((r) => r.schema_name)
				.filter((name) => RELEASE_SCHEMA_RE.test(name));
			const held = new Set<string>();
			for (const name of names) {
				const rows = await tx.execute<{ path: string }>(releaseHeldPathsQuery(name,wanted.filter((p) => !held.has(p))));
				for (const row of rows) held.add(row.path);
				if (held.size === wanted.length) break;
			}
			return held;
		});
	} catch (e) {
		if (missingReleasesTable(e)) return new Set();
		throw e;
	}
}
