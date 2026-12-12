/**
 * The manual's access gate, run by the manual layout and by every manual page
 * load. Page loads must run it themselves: on client-side navigation SvelteKit
 * reruns only the page load, so a gate in the layout alone would let a visitor
 * whose share link was revoked keep browsing until the next full reload.
 */
import { error, redirect, type Cookies } from '@sveltejs/kit';
import { eq } from 'drizzle-orm';
import { db } from '$db';
import { brandSettings } from '$db/schema';
import { hasManualAccessGrant, isEmailAllowed, MANUAL_ACCESS_COOKIE } from '$server/manual-access';
import { hasActiveManualShareGrant } from '$server/share-links';

type GuardSettings = {
	accessMode?: string | null;
	accessPassword?: string | null;
	emailWhitelist?: string[] | null;
} | null | undefined;

type GuardEvent = { locals: App.Locals; cookies: Cookies; url: URL };

/** Throws a redirect or 403 when the request may not read the manual. */
export async function guardManualAccess(event: GuardEvent, settings?: GuardSettings): Promise<void> {
	const { locals, cookies, url } = event;
	if (settings === undefined) {
		[settings] = await db
			.select({
				accessMode: brandSettings.accessMode,
				accessPassword: brandSettings.accessPassword,
				emailWhitelist: brandSettings.emailWhitelist
			})
			.from(brandSettings)
			.where(eq(brandSettings.id, 1));
	}
	const mode = settings?.accessMode ?? 'public';
	const returnTo = () => encodeURIComponent(`${url.pathname}${url.search}`);

	if (mode === 'password') {
		if (!hasManualAccessGrant(cookies.get(MANUAL_ACCESS_COOKIE), settings?.accessPassword ?? null)) {
			redirect(302, `/access?return=${returnTo()}`);
		}
	} else if (mode === 'email_whitelist') {
		if (!locals.user) redirect(302, `/admin/login?redirect=${returnTo()}`);
		if (!['admin', 'editor'].includes(locals.user.role) && !isEmailAllowed(locals.user.email, settings?.emailWhitelist)) {
			error(403, 'This email address is not allowed to view the manual');
		}
	} else if (mode === 'token') {
		// Signed-in users of any role, or visitors who opened an active share link
		if (!locals.user && !(await hasActiveManualShareGrant(cookies))) {
			redirect(302, `/access?return=${returnTo()}`);
		}
	}
}
