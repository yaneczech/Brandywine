import type { LayoutServerLoad } from './$types';
import { db } from '$lib/db';
import { brandSettings, manualBlocks, manualPages } from '$lib/db/schema';
import { eq, asc, and, ne, sql } from 'drizzle-orm';
import { withoutManualSecrets } from '$server/brand-settings';
import { guardManualAccess } from '$server/manual-guard';
import { loadManualFonts } from '$server/manual-fonts';

export const load: LayoutServerLoad = async ({ locals, cookies, url }) => {
	const [settings] = await db.select().from(brandSettings).where(eq(brandSettings.id, 1));

	// ── Access control ──────────────────────────────────────────────────────
	await guardManualAccess({ locals, cookies, url }, settings ?? null);

	// ── Page tree for sidebar ───────────────────────────────────────────────
	const pages = await db
		.select({
			id: manualPages.id,
			parentId: manualPages.parentId,
			title: manualPages.title,
			slug: manualPages.slug,
			description: manualPages.description,
			sortOrder: manualPages.sortOrder,
			enabled: manualPages.enabled,
			isLanding: manualPages.isLanding,
			subpagesPosition: manualPages.subpagesPosition,
		})
		.from(manualPages)
		.where(eq(manualPages.enabled, true))
		.orderBy(asc(manualPages.sortOrder), asc(manualPages.title));

	// Titled sections per page — chapter numbering puts a page's own sections
	// before its subpages (1.1, 1.2 sections → 1.3 first subpage)
	let sectionCounts: Record<string, number> = {};
	if (settings?.manualNumbering) {
		const rows = await db
			.select({ pageId: manualBlocks.pageId, n: sql<number>`count(*)::int` })
			.from(manualBlocks)
			.where(and(
				eq(manualBlocks.enabled, true),
				ne(manualBlocks.type, 'divider'),
				sql`coalesce(trim(${manualBlocks.config}->>'heading'), '') <> ''`
			))
			.groupBy(manualBlocks.pageId);
		sectionCounts = Object.fromEntries(rows.map((r) => [r.pageId, r.n]));
	}

	if (!settings) return { settings: null, pages, sectionCounts, manualFonts: await loadManualFonts(null, null) };
	const manualFonts = await loadManualFonts(settings.manualHeadingFontId, settings.manualBodyFontId);
	return { settings: withoutManualSecrets(settings), pages, sectionCounts, manualFonts };
};
