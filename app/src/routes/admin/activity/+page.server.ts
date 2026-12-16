import type { PageServerLoad } from './$types';
import { error } from '@sveltejs/kit';
import { hasRole } from '$lib/auth/roles';
import { auditActors, parseFilter, queryAudit } from '$server/audit-query';

export const load: PageServerLoad = async ({ locals, url }) => {
	if (!hasRole(locals.user?.role, 'admin')) error(403, 'Forbidden');
	const filter = parseFilter(url.searchParams);
	const page = Math.max(1, Number(url.searchParams.get('page')) || 1);
	const [{ rows, hasMore }, actors] = await Promise.all([queryAudit(filter, page), auditActors()]);
	return { rows, hasMore, page, filter, actors, query: url.searchParams.toString() };
};
