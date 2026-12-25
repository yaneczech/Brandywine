/**
 * Who may receive an asset's original file (cíl, role matrix "Stažení originálu").
 *
 * - admin, editor: always
 * - member: the folder's `download` permission, or a published download
 * - any reader with manual access: only a published download
 *
 * A preview (thumbnail, converted WebP/AVIF) does not entitle anyone to the
 * original. "Published download" means the manual currently offers the file:
 * an enabled block on an enabled page selects the asset (asset blocks, see
 * manual-assets.ts) or names its path (logo variants, images), a page uses it
 * as its image, or the brand settings use it as logo/favicon. A font file
 * counts when the manual is set in that font or shows it in a type block:
 * the page cannot be drawn without it.
 *
 * Manual access itself is decided by `resolveManualAccess` from live settings
 * and share links; this module only adds the original-file rule on top.
 */
import { db } from '$db';
import { assetVersions, assets, brandSettings, manualBlocks, manualPages, typographyFontFiles } from '$db/schema';
import { and, eq, inArray, or, sql } from 'drizzle-orm';
import { ASSET_BLOCK_SELECTION, assetFilterForBlock, type AssetFilter } from '$server/manual-assets';
import { can } from '$server/permissions';
import { isMaintainer } from '$server/manual-access';

export type OriginalFile = {
	assetId: string;
	storagePath: string;
	mime: string;
	folderId: string | null;
	tags: string[] | null;
	/** False for an older version from asset_versions: block selections only offer the current file. */
	current: boolean;
};

export type OriginalGrant = 'role' | 'permission' | 'published' | null;

type User = { id: string; role: string } | null | undefined;

/** Same matching as `assetsMatching()` in lib/blocks/_shared/assets.ts. */
export function assetMatchesFilter(asset: Pick<OriginalFile, 'mime' | 'folderId' | 'tags'>, filter: AssetFilter): boolean {
	if (filter.imagesOnly && !asset.mime.startsWith('image/')) return false;
	if (filter.folderId && asset.folderId !== filter.folderId) return false;
	if (filter.tags.length && !filter.tags.every((tag) => (asset.tags ?? []).includes(tag))) return false;
	return true;
}

/** The original whose stored file is `relativePath`, current or older version; null for previews and other uploads. */
export async function findOriginalByPath(relativePath: string): Promise<OriginalFile | null> {
	const columns = {
		assetId: assets.id, storagePath: assets.storagePath, mime: assets.mime,
		folderId: assets.folderId, tags: assets.tags,
	};
	const [current] = await db.select(columns).from(assets).where(eq(assets.storagePath, relativePath)).limit(1);
	if (current) return { ...current, current: true };
	const [older] = await db
		.select({ ...columns, storagePath: assetVersions.storagePath })
		.from(assetVersions)
		.innerJoin(assets, eq(assets.id, assetVersions.assetId))
		.where(eq(assetVersions.storagePath, relativePath))
		.limit(1);
	return older ? { ...older, current: false } : null;
}

function likeContains(value: string): string {
	return `%${value.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
}

/** Blocks that render text in the brand fonts */
const FONT_BLOCKS = ['typography', 'text_styles', 'font_usage'];

/** Whether readers need this font file to see the live manual. */
async function isManualFont(storagePath: string): Promise<boolean> {
	const [file] = await db
		.select({ fontId: typographyFontFiles.fontId })
		.from(typographyFontFiles)
		.where(eq(typographyFontFiles.storagePath, storagePath))
		.limit(1);
	if (!file) return false;

	const [brand] = await db
		.select({ heading: brandSettings.manualHeadingFontId, body: brandSettings.manualBodyFontId })
		.from(brandSettings)
		.where(eq(brandSettings.id, 1));
	if (brand?.heading === file.fontId || brand?.body === file.fontId) return true;

	const blocks = await db
		.select({ type: manualBlocks.type, config: manualBlocks.config })
		.from(manualBlocks)
		.innerJoin(manualPages, eq(manualPages.id, manualBlocks.pageId))
		.where(and(
			eq(manualBlocks.enabled, true),
			eq(manualPages.enabled, true),
			inArray(manualBlocks.type, FONT_BLOCKS),
		));
	return blocks.some(({ type, config }) => {
		if (type === 'font_usage') return JSON.stringify(config ?? {}).includes(file.fontId);
		// A type specimen shows all fonts unless some are picked
		const picked = type === 'typography' ? (config as { fontIds?: unknown } | null)?.fontIds : null;
		return !Array.isArray(picked) || !picked.length || picked.includes(file.fontId);
	});
}

/** Whether the live manual offers this original to its readers. */
export async function isPublishedOriginal(file: OriginalFile): Promise<boolean> {
	if (file.current) {
		const blocks = await db
			.select({ type: manualBlocks.type, config: manualBlocks.config })
			.from(manualBlocks)
			.innerJoin(manualPages, eq(manualPages.id, manualBlocks.pageId))
			.where(and(
				eq(manualBlocks.enabled, true),
				eq(manualPages.enabled, true),
				inArray(manualBlocks.type, Object.keys(ASSET_BLOCK_SELECTION)),
			));
		for (const block of blocks) {
			const filter = assetFilterForBlock({ type: block.type, enabled: true, config: block.config });
			if (filter && assetMatchesFilter(file, filter)) return true;
		}
	}

	const pattern = likeContains(file.storagePath);
	const [blockRef] = await db
		.select({ id: manualBlocks.id })
		.from(manualBlocks)
		.innerJoin(manualPages, eq(manualPages.id, manualBlocks.pageId))
		.where(and(
			eq(manualBlocks.enabled, true),
			eq(manualPages.enabled, true),
			sql`${manualBlocks.config}::text LIKE ${pattern}`,
		))
		.limit(1);
	if (blockRef) return true;

	const [pageRef] = await db
		.select({ id: manualPages.id })
		.from(manualPages)
		.where(and(
			eq(manualPages.enabled, true),
			or(sql`${manualPages.featureImage} LIKE ${pattern}`, sql`${manualPages.cardImage} LIKE ${pattern}`),
		))
		.limit(1);
	if (pageRef) return true;

	const [brandRef] = await db
		.select({ id: brandSettings.id })
		.from(brandSettings)
		.where(and(
			eq(brandSettings.id, 1),
			or(
				sql`${brandSettings.logoPath} LIKE ${pattern}`,
				sql`${brandSettings.logoDarkPath} LIKE ${pattern}`,
				sql`${brandSettings.faviconPath} LIKE ${pattern}`,
			),
		))
		.limit(1);
	if (brandRef) return true;

	return isManualFont(file.storagePath);
}

/**
 * Why `user` may receive the original, or null. Callers must have checked
 * manual access first when the grant is `published`.
 */
export async function originalGrant(user: User, file: OriginalFile, hasManualAccess: boolean): Promise<OriginalGrant> {
	if (isMaintainer(user)) return 'role';
	if (user && (await can(user, 'download', 'folder', file.folderId ?? '__root__'))) return 'permission';
	if (hasManualAccess && (await isPublishedOriginal(file))) return 'published';
	return null;
}
