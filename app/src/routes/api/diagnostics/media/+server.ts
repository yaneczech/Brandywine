/**
 * GET /api/diagnostics/media — media processing health for admins and editors:
 * whether the worker is running (heartbeat), waiting and running jobs, the age
 * of the oldest waiting job and failures in the last 24 hours.
 */
import { error, json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { canEdit } from '$server/permissions';
import { loadMediaDiagnostics } from '$server/media-diagnostics';

export const GET: RequestHandler = async ({ locals }) => {
	if (!locals.user || !canEdit(locals.user.role)) error(403, 'Forbidden');
	return json(await loadMediaDiagnostics(), { headers: { 'Cache-Control': 'no-store' } });
};
