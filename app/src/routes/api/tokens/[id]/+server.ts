/** DELETE /api/tokens/[id] — revoke one of your own tokens; it stops working at once. */
import { error } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { canEdit } from '$server/permissions';
import { revokeApiToken } from '$server/api-tokens';

export const DELETE: RequestHandler = async ({ locals, params }) => {
	if (!locals.user) error(401, 'Unauthorized');
	if (!canEdit(locals.user.role) || locals.viaToken) error(403, 'Forbidden');
	if (!(await revokeApiToken(locals.user.id, params.id))) error(404, 'Token not found');
	return new Response(null, { status: 204 });
};
