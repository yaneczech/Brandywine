import type { RequestHandler } from './$types';
import { json, error } from '@sveltejs/kit';
import { db } from '$db';
import { users } from '$db/schema';
import { eq } from 'drizzle-orm';
import { verifyPassword, createSession } from '$server/auth';
import { emit } from '$server/events';
import * as m from '$lib/paraglide/messages';
import { checkRateLimits, clientAddress, RATE_LIMITS, retryAfterMinutes, tooManyRequests } from '$server/rate-limit';
import { auditSignIn, auditSignInFailed } from '$server/audit';

export const POST: RequestHandler = async (event) => {
	const { request, cookies } = event;
	const body = await request.json().catch(() => null);
	if (!body || typeof body !== 'object') error(400, 'Invalid JSON');
	const { email, password } = body as { email?: string; password?: string };
	if (!email || !password) error(400, 'Email and password required');

	const ip = clientAddress(event);
	const limit = await checkRateLimits([
		[RATE_LIMITS.loginByIp, [ip]],
		[RATE_LIMITS.loginByAccount, [ip, email]]
	]);
	if (!limit.ok) {
		await auditSignInFailed(email, ip, 'rate_limited');
		return tooManyRequests(limit.retryAfter, m.auth_rate_limited({ minutes: retryAfterMinutes(limit.retryAfter) }));
	}

	const [user] = await db.select().from(users).where(eq(users.email, email)).limit(1);
	if (!user?.passwordHash) {
		await auditSignInFailed(email, ip, 'unknown_account');
		error(401, 'Invalid credentials');
	}

	const valid = await verifyPassword(password, user.passwordHash);
	if (!valid) {
		await auditSignInFailed(email, ip, 'wrong_password');
		error(401, 'Invalid credentials');
	}

	const sessionId = await createSession(user.id);
	await auditSignIn(user, 'password', ip);
	emit('user.signedIn', { user: { id: user.id, email: user.email, role: user.role }, method: 'password' });
	cookies.set('session', sessionId, {
		path: '/',
		httpOnly: true,
		sameSite: 'lax',
		secure: process.env.NODE_ENV === 'production',
		maxAge: 60 * 60 * 24 * 30
	});

	return json({ ok: true, role: user.role });
};
