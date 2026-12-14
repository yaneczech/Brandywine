import type { PageServerLoad } from './$types';
import { redirect } from '@sveltejs/kit';
import { db } from '$db';
import { brandSettings } from '$db/schema';
import { eq } from 'drizzle-orm';
import { withoutManualSecrets } from '$server/brand-settings';
import { loadTypofixContext, typofixLanguageOptions, TYPOFIX_SOURCE } from '$server/typofix';

type SafeBrandSettings = Omit<typeof brandSettings.$inferSelect, 'accessPassword' | 'emailWhitelist'>;

const DEFAULTS: SafeBrandSettings = {
	id: 1,
	systemName: 'Brandywine',
	logoPath: '/logo.svg',
	logoDarkPath: null,
	faviconPath: '/favicon.svg',
	primaryColor: '#92234A',
	name: 'My Brand',
	manualThemeMode: 'light',
	manualBackgroundColor: '#FBFAF8',
	manualBackgroundColorDark: null,
	manualSurfaceColor: '#FFFFFF',
	manualSurfaceColorDark: null,
	manualTextColor: '#171717',
	manualTextColorDark: null,
	manualMutedColor: '#737373',
	manualMutedColorDark: null,
	manualAccentColor: null,
	manualAccentColorDark: null,
	manualBorderRadius: 8,
	manualTypographyPreset: 'neutral',
	manualLandingLayout: 'grid',
	manualNumbering: false,
	manualHeadingFontId: null,
	manualBodyFontId: null,
	onboardedAt: null,
	showAttribution: true,
	customFooterText: null,
	accessMode: 'public',
	activeLanguages: ['en', 'cs'],
	defaultLanguage: 'en',
	unitDigital: 'px',
	unitPrint: 'mm',
	unitType: 'px',
	localeRules: {},
	typofix: {}
};

export const load: PageServerLoad = async ({ locals }) => {
	if (locals.user?.role !== 'admin') redirect(302, '/admin');
	const [row] = await db.select().from(brandSettings).where(eq(brandSettings.id, 1));
	const settings = row ? withoutManualSecrets(row) : DEFAULTS;
	const [context, typofixLanguages] = await Promise.all([loadTypofixContext(settings), typofixLanguageOptions()]);
	return {
		settings,
		typofixLanguages,
		typofixSource: TYPOFIX_SOURCE,
		typofix: { language: context.language, status: context.status, variant: context.variant?.type ?? null },
	};
};
