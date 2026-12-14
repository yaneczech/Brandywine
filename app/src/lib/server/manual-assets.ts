/**
 * Files for the asset blocks of one manual page (audit A07).
 *
 * The page used to load the whole library as soon as it had one gallery or
 * download block, and serialise every row to the browser. Here each enabled
 * asset block contributes the selection its Render.svelte makes with
 * `assetsMatching()` (lib/blocks/_shared/assets.ts) and the database returns
 * only the union of those selections. The blocks still run `assetsMatching()`
 * on the result, so what they show is unchanged; the page simply never
 * receives files no block selects.
 */
import { db } from '$db';
import { assets } from '$db/schema';
import { and, asc, eq, like, or, sql, type SQL } from 'drizzle-orm';
import type { AssetRow } from '$lib/blocks';

/**
 * The arguments each asset block's Render.svelte passes to `assetsMatching()`.
 * Carousel reuses the image gallery renderer.
 */
export const ASSET_BLOCK_SELECTION: Readonly<Record<string, { imagesOnly: boolean; requireFolder: boolean }>> = {
	image_gallery: { imagesOnly: true, requireFolder: true },
	carousel:      { imagesOnly: true, requireFolder: true },
	icons:         { imagesOnly: true, requireFolder: true },
	asset_gallery: { imagesOnly: false, requireFolder: false },
	download:      { imagesOnly: false, requireFolder: false },
};

/** One block's selection: every set condition must hold (as in `assetsMatching()`). */
export type AssetFilter = { imagesOnly: boolean; folderId: string | null; tags: string[] };

/**
 * - `none`: no enabled block shows files — no query at all
 * - `all`: some block legitimately shows the whole library (no folder, tags or type limit)
 * - `filtered`: union of the blocks' selections
 */
export type AssetQueryPlan =
	| { kind: 'none' }
	| { kind: 'all' }
	| { kind: 'filtered'; filters: AssetFilter[] };

type BlockLike = { type: string; enabled?: boolean | null; config: Record<string, unknown> | null };

/** The selection of one block, or null when the block shows no files. Same parsing as `assetsMatching()`. */
export function assetFilterForBlock(block: BlockLike): AssetFilter | null {
	if (block.enabled === false) return null;
	const rule = ASSET_BLOCK_SELECTION[block.type];
	if (!rule) return null;
	const config = block.config ?? {};
	const folderId = typeof config.folderId === 'string' && config.folderId ? config.folderId : null;
	if (rule.requireFolder && !folderId) return null;
	const tags = typeof config.tags === 'string'
		? [...new Set(config.tags.split(',').map((tag) => tag.trim().toLowerCase()).filter(Boolean))]
		: [];
	return { imagesOnly: rule.imagesOnly, folderId, tags };
}

export function isUnfiltered(filter: AssetFilter): boolean {
	return !filter.imagesOnly && !filter.folderId && !filter.tags.length;
}

export function planAssetQuery(blocks: readonly BlockLike[]): AssetQueryPlan {
	const filters: AssetFilter[] = [];
	const seen = new Set<string>();
	for (const block of blocks) {
		const filter = assetFilterForBlock(block);
		if (!filter) continue;
		if (isUnfiltered(filter)) return { kind: 'all' };
		const key = JSON.stringify([filter.imagesOnly, filter.folderId, [...filter.tags].sort()]);
		if (seen.has(key)) continue;
		seen.add(key);
		filters.push(filter);
	}
	return filters.length ? { kind: 'filtered', filters } : { kind: 'none' };
}

/**
 * SQL equivalent of one filter:
 * - `mime.startsWith('image/')` → `mime LIKE 'image/%'`
 * - `folderId === x`            → `folder_id = x`
 * - every tag in `tags`         → `tags @> jsonb_build_array(…)` (JSONB containment, case-sensitive like `includes`;
 *                                 NULL tags never match, as `[].includes` never does)
 */
export function assetFilterSql(filter: AssetFilter): SQL {
	const parts: SQL[] = [];
	if (filter.imagesOnly) parts.push(like(assets.mime, 'image/%'));
	if (filter.folderId) parts.push(eq(assets.folderId, filter.folderId));
	if (filter.tags.length) {
		const items = sql.join(filter.tags.map((tag) => sql`${tag}::text`), sql`, `);
		parts.push(sql`${assets.tags} @> jsonb_build_array(${items})`);
	}
	// planAssetQuery never yields an unfiltered filter; keep it total anyway
	return parts.length ? and(...parts)! : sql`true`;
}

/** WHERE clause for a plan; undefined means "whole library". Not meaningful for `none`. */
export function assetPlanWhere(plan: AssetQueryPlan): SQL | undefined {
	if (plan.kind !== 'filtered') return undefined;
	return plan.filters.length === 1 ? assetFilterSql(plan.filters[0]) : or(...plan.filters.map(assetFilterSql));
}

/** Rows the asset blocks of a page need, ordered by filename as before. */
export async function loadBlockAssets(blocks: readonly BlockLike[]): Promise<AssetRow[]> {
	const plan = planAssetQuery(blocks);
	if (plan.kind === 'none') return [];
	// where(undefined) adds no condition (plan `all`)
	return db.select({
		id: assets.id, filename: assets.filename, mime: assets.mime, size: assets.size,
		storagePath: assets.storagePath, thumbnailPath: assets.thumbnailPath,
		folderId: assets.folderId, tags: assets.tags,
	}).from(assets).where(assetPlanWhere(plan)).orderBy(asc(assets.filename));
}
