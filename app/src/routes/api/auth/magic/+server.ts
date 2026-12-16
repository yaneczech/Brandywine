import type { RequestHandler } from './$types';
import { json, error, redirect } from '@sveltejs/kit';
import { db } from '$db';
import { users } from '$db/schema';
import { eq } from 'drizzle-orm';
import { createMagicToken, createSession } from '$server/auth';
import { sendEmail, getAppUrl, actionEmail } from '$server/email';
import * as m from '$lib/paraglide/messages';
import { emit } from '$server/events';
import { checkRateLimits, clientAddress, RATE_LIMITS, retryAfterMinutes, tooManyRequests } from '$server/rate-limit';
import { auditSignIn, auditSignInFailed, recordAudit } from '$server/audit';

export const POST: RequestHandler = async (event) => {
	const { request } = event;
	const body = await request.json().catch(() => null);
	if (!body || typeof body !== 'object') error(400, 'Invalid JSON');
	const { email } = body as { email?: string };
	if (!email) error(400, 'Email required');

	const limit = await checkRateLimits([
		[RATE_LIMITS.emailLinkByIp, [clientAddress(event)]],
		[RATE_LIMITS.emailLinkByAccount, [String(email)]]
	]);
	if (!limit.ok) return tooManyRequests(limit.retryAfter, m.auth_rate_limited({ minutes: retryAfterMinutes(limit.retryAfter) }));

	const [user] = await db.select().from(users).where(eq(users.email, email)).limit(1);
	await recordAudit({ user: null, via: 'public' }, { action: 'auth.sign_in_link_requested', entityType: 'user', entityId: user?.id ?? null, entityLabel: String(email).slice(0, 200), meta: { knownAccount: !!user }, ip: clientAddress(event) });
	if (!user) {
		// Don't reveal if email exists
		return json({ ok: true });
	}

	const { token, expiresAt } = createMagicToken();
	await db
		.update(users)
		.set({ magicToken: token, magicTokenExpiresAt: expiresAt })
		.where(eq(users.id, user.id));

	const appUrl = getAppUrl(request);
	const link = `${appUrl}/api/auth/magic?token=${token}`;

	await sendEmail({
		to: email,
		subject: m.email_magic_subject(),
		...actionEmail({
			title: m.email_magic_title(), body: m.email_magic_body(), action: m.email_magic_action(),
			footer: m.email_magic_footer(), textIntro: m.email_magic_text_intro(), link,
		}),
	});

	return json({ ok: true });
};

export const GET: RequestHandler = async (event) => {
	const { url, cookies } = event;
	const token = url.searchParams.get('token');
	if (!token) error(400, 'Token required');

	const limit = await checkRateLimits([[RATE_LIMITS.tokenCheckByIp, [clientAddress(event)]]]);
	if (!limit.ok) return tooManyRequests(limit.retryAfter, m.auth_rate_limited({ minutes: retryAfterMinutes(limit.retryAfter) }));

	const [user] = await db.select().from(users).where(eq(users.magicToken, token)).limit(1);
	if (!user?.magicTokenExpiresAt || user.magicTokenExpiresAt < new Date()) {
		await auditSignInFailed(user?.email ?? '(unknown link)', clientAddress(event), 'expired_link');
		error(401, 'Invalid or expired token');
	}

	await db
		.update(users)
		.set({ magicToken: null, magicTokenExpiresAt: null })
		.where(eq(users.id, user.id));

	const sessionId = await createSession(user.id);
	await auditSignIn(user, 'magic_link', clientAddress(event));
	emit('user.signedIn', { user: { id: user.id, email: user.email, role: user.role }, method: 'magic-link' });
	cookies.set('session', sessionId, {
		path: '/',
		httpOnly: true,
		sameSite: 'lax',
		secure: process.env.NODE_ENV === 'production',
		maxAge: 60 * 60 * 24 * 30
	});

	redirect(302, '/admin');
};
