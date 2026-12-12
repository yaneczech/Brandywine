import { toManualLanguage } from '$lib/manual/ui-strings';
import * as m from '$lib/paraglide/messages';
import type { Actions, PageServerLoad } from './$types';
import { db } from '$db';
import { brandSettings } from '$db/schema';
import { eq } from 'drizzle-orm';
import { fail, redirect } from '@sveltejs/kit';
import { hashPassword } from '$server/auth';
import {
	hasManualAccessGrant,
	manualAccessGrant,
	MANUAL_ACCESS_COOKIE,
	safeReturnPath,
	verifyManualPassword
} from '$server/manual-access';
import { hasActiveManualShareGrant } from '$server/share-links';
import { checkRateLimits, clientAddress, RATE_LIMITS, retryAfterMinutes } from '$server/rate-limit';

const COOKIE_MAX_AGE = 60 * 60 * 12;

export const load: PageServerLoad = async ({ cookies, url, locals }) => {
	const [settings] = await db.select().from(brandSettings).where(eq(brandSettings.id, 1));
	const returnTo = safeReturnPath(url.searchParams.get('return'));
	const mode = settings?.accessMode;

	if (!settings || (mode !== 'password' && mode !== 'token')) redirect(302, returnTo);
	if (mode === 'password' && hasManualAccessGrant(cookies.get(MANUAL_ACCESS_COOKIE), settings.accessPassword)) {
		redirect(302, returnTo);
	}
	// A broken link is reported even to visitors who hold another, working grant
	const link = url.searchParams.get('link');
	const linkProblem = link === 'invalid' || link === 'expired' ? link : null;
	if (mode === 'token' && !linkProblem && (locals.user || (await hasActiveManualShareGrant(cookies)))) {
		redirect(302, returnTo);
	}

	return {
		mode,
		linkProblem,
		signInHref: `/admin/login?redirect=${encodeURIComponent(returnTo)}`,
		returnTo,
		language: toManualLanguage(settings.defaultLanguage),
		brand: {
			name: settings.name,
			logoPath: settings.logoPath,
			primaryColor: settings.primaryColor
		}
	};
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
