import * as m from '$lib/paraglide/messages';
import type { PageServerLoad, Actions } from './$types';
import { redirect, fail } from '@sveltejs/kit';
import { db } from '$db';
import { users } from '$db/schema';
import { eq, count } from 'drizzle-orm';
import { verifyPassword, createSession } from '$server/auth';
import { safeReturnPath } from '$server/manual-access';
import { emit } from '$server/events';
import { checkRateLimits, clientAddress, RATE_LIMITS, retryAfterMinutes } from '$server/rate-limit';
import { auditSignIn, auditSignInFailed } from '$server/audit';

export const load: PageServerLoad = async ({ locals, url }) => {
	if (locals.user) redirect(302, '/admin');

	// Fresh install — no users yet → redirect to setup
	const [{ value }] = await db.select({ value: count() }).from(users);
	if (value === 0) redirect(302, '/admin/setup');

	return { redirectTo: safeReturnPath(url.searchParams.get('redirect'), '/admin') };
};

export const actions: Actions = {
	default: async (event) => {
		const { request, cookies } = event;
		const form = await request.formData();
		const email = form.get('email')?.toString().trim();
		const password = form.get('password')?.toString();

		if (!email || !password) return fail(400, { error: m.auth_email_password_required() });

		const ip = clientAddress(event);
		const limit = await checkRateLimits([
			[RATE_LIMITS.loginByIp, [ip]],
			[RATE_LIMITS.loginByAccount, [ip, email]]
		]);
		if (!limit.ok) {
			await auditSignInFailed(email, ip, 'rate_limited');
			return fail(429, { error: m.auth_rate_limited({ minutes: retryAfterMinutes(limit.retryAfter) }) });
		}

		const [user] = await db.select().from(users).where(eq(users.email, email)).limit(1);
		if (!user?.passwordHash || !(await verifyPassword(password, user.passwordHash))) {
			await auditSignInFailed(email, ip, user ? 'wrong_password' : 'unknown_account');
			return fail(401, { error: m.auth_invalid_credentials() });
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

		const redirectTo = safeReturnPath(form.get('redirectTo')?.toString(), '/admin');
		redirect(302, redirectTo);
	}
};
