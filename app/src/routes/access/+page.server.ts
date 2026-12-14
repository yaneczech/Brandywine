import { toManualLanguage } from '$lib/manual/ui-strings';
import * as m from '$lib/paraglide/messages';
import type { Actions, PageServerLoad } from './$types';
import { db } from '$db';
import { brandSettings } from '$db/schema';
import { eq } from 'drizzle-orm';
import { fail, redirect } from '@sveltejs/kit';
import { hashPassword } from '$server/auth';
import {
	findActiveManualShareLink,
	hasManualAccessGrant,
	manualAccessGrant,
	MANUAL_ACCESS_COOKIE,
	MANUAL_SHARE_COOKIE,
	safeReturnPath,
	verifyManualPassword
} from '$server/manual-access';
import { checkRateLimits, clientAddress, RATE_LIMITS, retryAfterMinutes } from '$server/rate-limit';

const COOKIE_MAX_AGE = 60 * 60 * 12;

export const load: PageServerLoad = async (event) => {
	const { cookies, url } = event;
	const [settings] = await db.select().from(brandSettings).where(eq(brandSettings.id, 1));
	const returnTo = safeReturnPath(url.searchParams.get('return'));
	const mode = settings?.accessMode ?? 'public';

	const brandData = settings && {
		returnTo,
		language: toManualLanguage(settings.defaultLanguage),
		brand: {
			name: settings.name,
			logoPath: settings.logoPath,
			primaryColor: settings.primaryColor
		}
	};

	// ── Share link (token mode) ─────────────────────────────────────────────
	// /access?token=… exchanges the link for an httpOnly cookie and drops the
	// token from the address bar. The cookie is re-checked on every request.
	if (mode === 'token' && brandData) {
		const token = url.searchParams.get('token');
		if (token) {
			const limit = await checkRateLimits([[RATE_LIMITS.shareLinkByIp, [clientAddress(event)]]]);
			if (!limit.ok) {
				event.setHeaders({ 'Retry-After': String(limit.retryAfter) });
				return {
					...brandData,
					mode: 'token' as const,
					linkState: 'limited' as const,
					limitMessage: m.auth_rate_limited({ minutes: retryAfterMinutes(limit.retryAfter) }, { locale: brandData.language })
				};
			}
			const link = await findActiveManualShareLink(token);
			if (link?.expiresAt) {
				cookies.set(MANUAL_SHARE_COOKIE, token, {
					path: '/',
					httpOnly: true,
					sameSite: 'lax',
					secure: process.env.NODE_ENV === 'production',
					expires: new Date(link.expiresAt)
				});
				redirect(303, returnTo);
			}
			cookies.delete(MANUAL_SHARE_COOKIE, { path: '/' });
			return { ...brandData, mode: 'token' as const, linkState: 'invalid' as const };
		}
		if (await findActiveManualShareLink(cookies.get(MANUAL_SHARE_COOKIE))) redirect(302, returnTo);
		return { ...brandData, mode: 'token' as const, linkState: 'missing' as const };
	}

	if (!settings || mode !== 'password' || !brandData) redirect(302, returnTo);
	if (hasManualAccessGrant(cookies.get(MANUAL_ACCESS_COOKIE), settings.accessPassword)) {
		redirect(302, returnTo);
	}

	return { ...brandData, mode: 'password' as const, linkState: null };
};

export const actions: Actions = {
	default: async (event) => {
		const { request, cookies } = event;
		const form = await request.formData();
		const password = form.get('password')?.toString() ?? '';
		const returnTo = safeReturnPath(form.get('returnTo')?.toString());
		const [settings] = await db.select().from(brandSettings).where(eq(brandSettings.id, 1));

		if (!settings || settings.accessMode !== 'password') redirect(302, returnTo);
		const limit = await checkRateLimits([[RATE_LIMITS.manualPasswordByIp, [clientAddress(event)]]]);
		if (!limit.ok) {
			const locale = toManualLanguage(settings.defaultLanguage);
			return fail(429, { error: m.auth_rate_limited({ minutes: retryAfterMinutes(limit.retryAfter) }, { locale }), returnTo });
		}
		if (!password || !(await verifyManualPassword(password, settings.accessPassword))) {
			await new Promise((resolve) => setTimeout(resolve, 300));
			const locale = toManualLanguage(settings.defaultLanguage);
			return fail(401, { error: m.access_wrong_password({}, { locale }), returnTo });
		}

		let passwordHash = settings.accessPassword!;
		if (!passwordHash.startsWith('$2')) {
			passwordHash = await hashPassword(password);
			await db.update(brandSettings)
				.set({ accessPassword: passwordHash })
				.where(eq(brandSettings.id, 1));
		}

		cookies.set(MANUAL_ACCESS_COOKIE, manualAccessGrant(passwordHash), {
			path: '/',
			httpOnly: true,
			sameSite: 'lax',
			secure: process.env.NODE_ENV === 'production',
			maxAge: COOKIE_MAX_AGE
		});

		redirect(303, returnTo);
	}
};
