/**
 * GET /s/<token> — opens the brand manual through a share link.
 *
 * An active link sets a signed cookie naming the link and redirects to the
 * manual, so the token leaves the address bar (and every later Referer). A
 * link that does not work leads to the access page, which explains why.
 */
import type { RequestHandler } from './$types';
import { eq } from 'drizzle-orm';
import { db } from '$db';
import { brandSettings } from '$db/schema';
import * as m from '$lib/paraglide/messages';
import { toManualLanguage } from '$lib/manual/ui-strings';
import { redeemManualShareToken, setManualShareCookie } from '$server/share-links';
import { checkRateLimits, clientAddress, RATE_LIMITS, retryAfterMinutes } from '$server/rate-limit';

const PRIVATE_HEADERS = { 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' };

function seeOther(location: string): Response {
	return new Response(null, { status: 303, headers: { ...PRIVATE_HEADERS, Location: location } });
}

export const GET: RequestHandler = async (event) => {
	const { params, cookies } = event;

	const [settings] = await db
		.select({ accessMode: brandSettings.accessMode, defaultLanguage: brandSettings.defaultLanguage })
		.from(brandSettings)
		.where(eq(brandSettings.id, 1));

	const limit = await checkRateLimits([[RATE_LIMITS.shareLinkByIp, [clientAddress(event)]]]);
	if (!limit.ok) {
		const locale = toManualLanguage(settings?.defaultLanguage);
		return new Response(m.auth_rate_limited({ minutes: retryAfterMinutes(limit.retryAfter) }, { locale }), {
			status: 429,
			headers: {
				'Content-Type': 'text/plain; charset=utf-8',
				...PRIVATE_HEADERS,
				'Retry-After': String(limit.retryAfter)
			}
		});
	}

	// Share links only open the manual in the "Secret link" mode; in any other
	// mode the manual's own gate decides.
	if (settings?.accessMode !== 'token') return seeOther('/');

	const result = await redeemManualShareToken(params.token);
	if (result.status !== 'active') {
		return seeOther(`/access?link=${result.status === 'invalid' ? 'invalid' : 'expired'}`);
	}

	setManualShareCookie(cookies, result.grant, result.maxAge);
	return seeOther('/');
};
