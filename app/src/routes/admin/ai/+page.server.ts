import type { PageServerLoad } from './$types';
import { error } from '@sveltejs/kit';
import { canEdit } from '$server/permissions';
import { listApiTokens } from '$server/api-tokens';

export const load: PageServerLoad = async ({ locals, url }) => {
	if (!locals.user || !canEdit(locals.user.role)) error(403, 'Forbidden');
	return { tokens: await listApiTokens(locals.user.id), mcpUrl: `${url.origin}/api/mcp` };
};
