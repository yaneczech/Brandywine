import type { PageServerLoad } from './$types';
import { version } from '../../../package.json';
import { db } from '$db';
import { users, assets, colors, typographyFonts, manualPages, brandSettings } from '$db/schema';
import { count, eq } from 'drizzle-orm';
import { canEdit } from '$server/permissions';
import { loadMediaDiagnostics, type MediaDiagnostics } from '$server/media-diagnostics';

export const load: PageServerLoad = async ({ locals }) => {
	const [[{ userCount }], [{ assetCount }], [{ colorCount }], [{ fontCount }], [{ pageCount }]] = await Promise.all([
		db.select({ userCount: count() }).from(users),
		db.select({ assetCount: count() }).from(assets),
		db.select({ colorCount: count() }).from(colors),
		db.select({ fontCount: count() }).from(typographyFonts),
		db.select({ pageCount: count() }).from(manualPages),
	]);
	// Offer the welcome wizard to administrators until it is finished or skipped
	const [settings] = await db.select({ onboardedAt: brandSettings.onboardedAt }).from(brandSettings).where(eq(brandSettings.id, 1));
	const showOnboarding = locals.user?.role === 'admin' && !settings?.onboardedAt;
	// Only problems are shown; a failed check never breaks the dashboard
	let media: MediaDiagnostics | null = null;
	if (locals.user && canEdit(locals.user.role)) media = await loadMediaDiagnostics().catch(() => null);
	return { stats: { users: userCount, assets: assetCount, colors: colorCount, fonts: fontCount, pages: pageCount }, showOnboarding, media, version };
};
