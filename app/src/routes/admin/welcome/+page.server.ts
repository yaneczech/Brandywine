/**
 * Welcome wizard: the first administrator sets up the brand (name, colour,
 * manual language, logo), who may read the manual, and optionally an
 * example manual. Shown once after /admin/setup; also reachable later.
 */
import { error, fail, redirect } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { eq } from 'drizzle-orm';
import { db } from '$db';
import { brandSettings } from '$db/schema';
import { hasRole } from '$lib/auth/roles';
import { hashPassword } from '$server/auth';
import { invalidateLangCache } from '$server/lang-cache';
import { createSampleManual, lockWelcomeSetup, type DbTransaction } from '$server/sample-manual';
import { getLocale } from '$lib/paraglide/runtime';
import { recordAudit, whoFrom } from '$server/audit';

export const load: PageServerLoad = async ({ locals }) => {
	if (!hasRole(locals.user?.role, 'admin')) redirect(302, '/admin');
	const [settings] = await db.select().from(brandSettings).where(eq(brandSettings.id, 1));
	return {
		name: settings?.name && settings.name !== 'My Brand' ? settings.name : '',
		primaryColor: settings?.primaryColor ?? '#92234A',
		language: settings?.defaultLanguage ?? (getLocale() === 'cs' ? 'cs' : 'en'),
		accessMode: settings?.accessMode ?? 'public',
		logoPath: settings?.logoPath ?? '',
		onboarded: Boolean(settings?.onboardedAt),
	};
};

async function saveSettings(values: Partial<typeof brandSettings.$inferInsert>, executor: Pick<DbTransaction, 'insert'> = db) {
	await executor.insert(brandSettings)
		.values({ id: 1, primaryColor: '#92234A', ...values })
		.onConflictDoUpdate({ target: brandSettings.id, set: values });
}

export const actions: Actions = {
	finish: async ({ request, locals }) => {
		if (!hasRole(locals.user?.role, 'admin')) error(403, 'Forbidden');
		const form = await request.formData();
		const name = form.get('name')?.toString().trim() ?? '';
		const primaryColor = form.get('primaryColor')?.toString().trim() ?? '';
		const language = form.get('language')?.toString() === 'cs' ? 'cs' : 'en';
		const accessMode = form.get('accessMode')?.toString() === 'password' ? 'password' : 'public';
		const password = form.get('password')?.toString() ?? '';
		const logoPath = form.get('logoPath')?.toString().trim() ?? '';
		const sample = form.get('sample')?.toString() === 'yes';

		if (!name) return fail(400, { step: 0, error: 'name' });
		if (!/^#[0-9a-fA-F]{6}$/.test(primaryColor)) return fail(400, { step: 0, error: 'color' });
		if (logoPath && !/^\/uploads\/[\w./-]+$/.test(logoPath)) return fail(400, { step: 0, error: 'logo' });
		if (accessMode === 'password' && (password.length < 8 || password.length > 200)) return fail(400, { step: 1, error: 'password' });

		const accessPassword = accessMode === 'password' ? await hashPassword(password) : null;

		// One transaction: the wizard counts as finished (onboardedAt) only together
		// with the sample, so a failure rolls both back and the admin can retry.
		// The advisory lock makes repeated/concurrent submissions run one after
		// another; createSampleManual skips whatever already exists.
		await db.transaction(async (tx) => {
			await lockWelcomeSetup(tx);
			if (sample) await createSampleManual({ lang: language, brandName: name, primary: primaryColor, logoUrl: logoPath || null }, tx);
			await saveSettings({
				name,
				primaryColor: primaryColor.toLowerCase(),
				defaultLanguage: language,
				activeLanguages: ['en', 'cs'],
				accessMode,
				...(accessPassword ? { accessPassword } : {}),
				...(logoPath ? { logoPath } : {}),
				onboardedAt: new Date(),
			}, tx);
		});
		invalidateLangCache();
		await recordAudit(whoFrom(locals), { action: 'settings.onboarded', entityType: 'settings', entityLabel: name, meta: { language, accessMode, sample, primaryColor: primaryColor.toLowerCase() } });
		return { done: true, sample };
	},

	skip: async ({ locals }) => {
		if (!hasRole(locals.user?.role, 'admin')) error(403, 'Forbidden');
		await saveSettings({ onboardedAt: new Date() });
		await recordAudit(whoFrom(locals), { action: 'settings.onboarding_skipped', entityType: 'settings' });
		redirect(303, '/admin');
	},
};
