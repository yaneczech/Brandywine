/**
 * Filtering, searching and sorting the asset library in the database. Shared
 * by Admin → Assets and GET /api/assets (the file picker), so both reach every
 * file however large the library is.
 */
import { and, asc, desc, eq, or, sql, type SQL } from 'drizzle-orm';
import { assets, folders } from '$db/schema';

export const ASSET_TYPES = ['image', 'video', 'font', 'document', 'other'] as const;
export type AssetType = (typeof ASSET_TYPES)[number];
export const ASSET_SORTS = ['date', 'name', 'size'] as const;
export type AssetSort = (typeof ASSET_SORTS)[number];

export type AssetFilters = {
	folder: string | null;
	tag: string | null;
	search: string;
	type: AssetType | 'all';
	sort: AssetSort;
};

const oneOf = <T extends string>(list: readonly T[], value: string | null): T | null =>
	list.find((item) => item === value) ?? null;

/** Filters from an address; unknown values fall back to "no filter". */
export function parseAssetFilters(params: URLSearchParams): AssetFilters {
	return {
		folder: params.get('folder') || null,
		tag: params.get('tag')?.trim().toLowerCase() || null,
		search: (params.get('q') ?? '').trim().slice(0, 200),
		type: oneOf(ASSET_TYPES, params.get('type')) ?? 'all',
		sort: oneOf(ASSET_SORTS, params.get('sort')) ?? 'date',
	};
}

/** The type tabs of the library, as SQL: one definition for filtering and counting. */
export const assetTypeSql = sql<AssetType>`CASE
	WHEN ${assets.mime} LIKE 'image/%' THEN 'image'
	WHEN ${assets.mime} LIKE 'video/%' THEN 'video'
	WHEN ${assets.mime} LIKE 'font/%' THEN 'font'
	WHEN ${assets.mime} LIKE 'application/%' THEN 'document'
	ELSE 'other' END`;

/** Format badges whose text is not part of the MIME type. */
const FORMAT_LABELS: Record<string, string> = {
	jpg: 'image/jpeg', mov: 'video/quicktime', ai: 'application/postscript', eps: 'application/postscript',
};

/** `%` and `_` typed by a person are ordinary characters. */
export function likePattern(text: string): string {
	return `%${text.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
}

function searchCondition(search: string): SQL {
	const pattern = likePattern(search);
	const labelled = FORMAT_LABELS[search.toLowerCase()];
	return or(
		sql`${assets.filename} ILIKE ${pattern}`,
		sql`EXISTS (SELECT 1 FROM jsonb_array_elements_text(${assets.tags}) AS t(tag) WHERE t.tag ILIKE ${pattern})`,
		sql`EXISTS (SELECT 1 FROM ${folders} WHERE ${folders.id} = ${assets.folderId} AND ${folders.name} ILIKE ${pattern})`,
		// "png" or "pdf", but not every image for "image" or "a"
		sql`split_part(${assets.mime}, '/', 2) ILIKE ${`${search.replace(/[\\%_]/g, (c) => `\\${c}`)}%`}`,
		labelled ? eq(assets.mime, labelled) : undefined,
	)!;
}

/** Folder, tag and search; the type is separate so its tabs can show counts. */
export function assetConditions(filters: AssetFilters): SQL[] {
	const conditions: SQL[] = [];
	if (filters.folder) conditions.push(eq(assets.folderId, filters.folder));
	if (filters.tag) conditions.push(sql`${assets.tags} @> ${JSON.stringify([filters.tag])}::jsonb`);
	if (filters.search) conditions.push(searchCondition(filters.search));
	return conditions;
}

export function assetWhere(filters: AssetFilters, ...extra: SQL[]): SQL | undefined {
	const conditions = [...assetConditions(filters), ...extra];
	if (filters.type !== 'all') conditions.push(sql`${assetTypeSql} = ${filters.type}`);
	return conditions.length ? and(...conditions) : undefined;
}

/** The id settles ties, so pages neither repeat nor skip a file. */
export function assetOrder(sort: AssetSort): SQL[] {
	if (sort === 'name') return [sql`${assets.filename} COLLATE "und-x-icu"`, asc(assets.id)];
	if (sort === 'size') return [desc(assets.size), asc(assets.id)];
	return [desc(assets.createdAt), asc(assets.id)];
}
