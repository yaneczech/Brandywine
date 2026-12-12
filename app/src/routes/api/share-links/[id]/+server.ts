/**
 * DELETE /api/share-links/:id — revokes a manual share link. Admin only.
 * The link stops working at once, including for visitors who already opened it.
 */
import type { RequestHandler } from './$types';
import { error, json } from '@sveltejs/kit';
import { revokeManualShareLink } from '$server/share-links';

export const DELETE: RequestHandler = async ({ params, locals }) => {
	if (!locals.user || locals.user.role !== 'admin') error(403, 'Forbidden');
	const link = await revokeManualShareLink(params.id);
	if (!link) error(404, 'Share link not found');
	return json(link);
};
