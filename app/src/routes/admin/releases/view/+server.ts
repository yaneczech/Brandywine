import { redirect } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { RELEASE_VIEW_COOKIE, safeViewReturn } from '$lib/server/releases/scope';

/**
 * Admins and editors switch between the draft and the published release in
 * the public manual. The choice is a cookie; readers never have one that
 * matters, because hooks.server.ts only honours it for maintainers.
 */
export const GET: RequestHandler = ({ url, cookies, locals, request }) => {
	const role = locals.user?.role;
	if (role !== 'admin' && role !== 'editor') redirect(302, '/');
	const mode = url.searchParams.get('mode') === 'published' ? 'published' : 'draft';
	cookies.set(RELEASE_VIEW_COOKIE, mode, { path: '/', httpOnly: true, sameSite: 'lax', maxAge: 60 * 60 * 24 * 30 });
	redirect(303, safeViewReturn(request.headers.get('referer'), url.origin));
};
