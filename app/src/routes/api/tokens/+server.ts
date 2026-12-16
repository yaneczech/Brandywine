/**
 * Personal access tokens of the signed-in editor or admin (AI tools over MCP).
 * GET  — own tokens, newest first; the token itself is never returned.
 * POST — { name, days } creates a token and returns it once.
 * Session only: a token cannot list or create tokens (api-tokens-core).
 */
import { error, json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { canEdit } from '$server/permissions';
import { createApiToken, listApiTokens } from '$server/api-tokens';
import { TOKEN_MAX_DAYS } from '$server/api-tokens-core';

function requireEditor(locals: App.Locals) {
	if (!locals.user) error(401, 'Unauthorized');
	if (!canEdit(locals.user.role) || locals.viaToken) error(403, 'Forbidden');
	return locals.user;
}

export const GET: RequestHandler = async ({ locals }) => {
	const user = requireEditor(locals);
	return json(await listApiTokens(user.id), { headers: { 'Cache-Control': 'private, no-store' } });
};

export const POST: RequestHandler = async ({ locals, request }) => {
	const user = requireEditor(locals);
	const body = await request.json().catch(() => null) as { name?: unknown; days?: unknown } | null;
	const name = typeof body?.name === 'string' ? body.name.trim() : '';
	const days = Number(body?.days);
	if (!name) error(400, 'name is required');
	if (!Number.isInteger(days) || days < 1 || days > TOKEN_MAX_DAYS) error(400, `days must be a whole number from 1 to ${TOKEN_MAX_DAYS}`);
	const created = await createApiToken(user.id, name, days);
	return json(created, { status: 201, headers: { 'Cache-Control': 'private, no-store' } });
};
