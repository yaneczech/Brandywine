import type { LayoutServerLoad } from './$types';
import { db } from '$lib/db';
import { brandSettings, manualBlocks, manualPages } from '$lib/db/schema';
import { eq, asc, and, ne, sql } from 'drizzle-orm';
import { error, redirect } from '@sveltejs/kit';
import { resolveManualAccess } from '$server/manual-access';
import { withoutManualSecrets } from '$server/brand-settings';
import { loadManualFonts } from '$server/manual-fonts';

export const load: LayoutServerLoad = async ({ locals, cookies, url }) => {
	// Access settings and share links are always read live
	const [settings] = await db.select().from(brandSettings).where(eq(brandSettings.id, 1));
	const mode = settings?.accessMode ?? 'public';

	// ── Access control ──────────────────────────────────────────────────────
	// Single decision shared with exports, uploads and token endpoints
	// (maintainers always pass). The branches below only shape the denial.
	if (!(await resolveManualAccess({ locals, cookies }, settings)).allowed) {
		const returnTo = encodeURIComponent(`${url.pathname}${url.search}`);
		if (mode === 'password' || mode === 'token') redirect(302, `/access?return=${returnTo}`);
		if (mode === 'email_whitelist') {
			if (!locals.user) redirect(302, `/admin/login?redirect=${returnTo}`);
			error(403, 'This email address is not allowed to view the manual');
		}
		error(403, 'Access restricted');
	}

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
