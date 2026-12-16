/**
 * GET /api/activity/export — the activity log as CSV with the filters of the
 * Activity page (administrators only; at most 10 000 newest entries).
 */
import { error } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { hasRole } from '$lib/auth/roles';
import { parseFilter, queryAudit } from '$server/audit-query';

const MAX_ROWS = 10_000;

function cell(value: unknown): string {
	const text = value === null || value === undefined ? '' : typeof value === 'string' ? value : JSON.stringify(value);
	// Spreadsheet formula injection: a leading = + - @ is made inert
	const safe = /^[=+\-@]/.test(text) ? `'${text}` : text;
	return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

export const GET: RequestHandler = async ({ locals, url }) => {
	if (!hasRole(locals.user?.role, 'admin') || locals.viaToken) error(403, 'Forbidden');
	const { rows } = await queryAudit(parseFilter(url.searchParams), 1, MAX_ROWS);
	const header = ['time', 'person', 'email', 'role', 'via', 'token', 'action', 'area', 'item id', 'item', 'changes', 'details', 'ip'];
	const lines = rows.map((r) => [
		r.at.toISOString(), r.actorName, r.actorEmail, r.actorRole, r.via, r.tokenName, r.action, r.entityType, r.entityId, r.entityLabel, r.changes, r.meta, r.ip,
	].map(cell).join(','));
	const day = new Date().toISOString().slice(0, 10);
	return new Response(`\uFEFF${[header.join(','), ...lines].join('\r\n')}\r\n`, {
		headers: {
			'Content-Type': 'text/csv; charset=utf-8',
			'Content-Disposition': `attachment; filename="brandywine-activity-${day}.csv"`,
			'Cache-Control': 'private, no-store',
		},
	});
};
