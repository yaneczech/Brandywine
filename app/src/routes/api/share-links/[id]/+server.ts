/**
 * DELETE /api/share-links/[id] — revoke a manual share link (admin only).
 * The row is deleted; readers holding the link lose access on their next
 * request. Files they already downloaded cannot be recalled.
 */
import { error } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { db } from '$db';
import { shareLinks } from '$db/schema';
import { and, eq, isNull } from 'drizzle-orm';

export const DELETE: RequestHandler = async ({ locals, params }) => {
	if (!locals.user || locals.user.role !== 'admin') error(403, 'Forbidden');
	const removed = await db
		.delete(shareLinks)
		.where(and(eq(shareLinks.id, params.id), isNull(shareLinks.assetId)))
		.returning({ id: shareLinks.id });
	if (!removed.length) error(404, 'Share link not found');
	return new Response(null, { status: 204 });
};
