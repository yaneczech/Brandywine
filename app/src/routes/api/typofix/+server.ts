/**
 * Typofix settings per manual language (brand_settings.typofix).
 * GET  — catalogue, stored settings, effective status per active manual language
 *        and the rule list of one variant (for switching rules off).
 * PATCH — { language, setting } replaces the setting of that one language only.
 * Editors and admins; the admin interface language is never used.
 */
import { error, json } from '@sveltejs/kit';
import { sql, eq } from 'drizzle-orm';
import type { RequestHandler } from './$types';
import { db } from '$db';
import { brandSettings } from '$db/schema';
import { canEdit } from '$server/permissions';
import { emit } from '$server/events';
import { isLanguageCode, normalizeLanguageSetting, normalizeSettings } from '$lib/typofix/shared';
import { loadCatalog, loadVariant, resolveTypofix, typofixLanguageOptions, TYPOFIX_SOURCE } from '$server/typofix';

async function payload(lang: string | null, variantParam: string | null) {
	const [settings] = await db.select().from(brandSettings).where(eq(brandSettings.id, 1));
	const manualLanguage = settings?.defaultLanguage || 'en';
	const activeLanguages = [...new Set([manualLanguage, ...(settings?.activeLanguages ?? [])])];
	const stored = normalizeSettings(settings?.typofix);
	const [catalog, contexts] = await Promise.all([
		loadCatalog().catch(() => []),
		Promise.all(activeLanguages.map((l) => resolveTypofix(l, stored))),
	]);
	const selected = lang && isLanguageCode(lang) ? lang : manualLanguage;
	// Any catalogue language can be configured; only the selected one is resolved beyond the active list
	const found = contexts.find((c) => c.language === selected);
	const ctx = found ?? await resolveTypofix(selected, stored);
	if (!found) contexts.push(ctx);
	const languageOptions = await typofixLanguageOptions([...Object.keys(stored), ...activeLanguages]);
	const variantCode = (variantParam && catalog.some((c) => c.type === variantParam) ? variantParam : null)
		?? ctx.variant?.type ?? null;
	const variant = variantCode ? await loadVariant(variantCode) : null;
	return {
		manualLanguage,
		source: TYPOFIX_SOURCE,
		catalog,
		/** Catalogue languages plus any with stored settings; choosing one needs no rule compilation */
		languageOptions,
		settings: stored,
		languages: contexts.map((c) => ({
			language: c.language, mode: c.mode, status: c.status, variant: c.variant, candidates: c.candidates,
			ruleCount: c.rules.length, disabledCount: c.disabled.length, incompatibleCount: c.incompatible.length,
		})),
		selected,
		rules: variant
			? {
				variant: variant.identity.type,
				items: variant.rules.map((r) => ({
					id: r.id, name: r.name, description: r.description, alertOnly: r.alertOnly,
					available: Boolean(r.regex), example: r.examples[0] ?? null,
				})),
			}
			: null,
	};
}

export const GET: RequestHandler = async ({ locals, url }) => {
	if (!locals.user || !canEdit(locals.user.role)) error(403, 'Forbidden');
	// Lightweight list for the block editor's checkboxes: catalogue only, no rule set is loaded
	if (url.searchParams.get('options') === '1') {
		const [settings] = await db.select({ defaultLanguage: brandSettings.defaultLanguage }).from(brandSettings).where(eq(brandSettings.id, 1));
		return json({ manualLanguage: settings?.defaultLanguage || 'en', languages: await typofixLanguageOptions() });
	}
	return json(await payload(url.searchParams.get('lang'), url.searchParams.get('variant')));
};

export const PATCH: RequestHandler = async ({ locals, request }) => {
	if (!locals.user || !canEdit(locals.user.role)) error(403, 'Forbidden');
	const body = await request.json().catch(() => null) as { language?: unknown; setting?: unknown } | null;
	if (!body || !isLanguageCode(body.language)) error(400, 'Invalid language');
	const setting = normalizeLanguageSetting(body.setting);
	if (!setting) error(400, 'Invalid Typofix setting');
	if (setting.variant) {
		const catalog = await loadCatalog();
		if (!catalog.some((c) => c.type === setting.variant)) error(400, 'Unknown Typofix variant');
	}
	const patch = JSON.stringify({ [body.language]: setting });
	// Merge one language atomically; other languages keep their stored choice.
	await db
		.insert(brandSettings)
		.values({ id: 1, typofix: { [body.language]: setting } })
		.onConflictDoUpdate({
			target: brandSettings.id,
			set: { typofix: sql`coalesce(${brandSettings.typofix}, '{}'::jsonb) || ${patch}::jsonb` },
		});
	emit('settings.changed', { keys: ['typofix'], userId: locals.user.id });
	return json(await payload(body.language, null));
};
