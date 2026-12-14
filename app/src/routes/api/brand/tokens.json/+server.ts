/**
 * GET /api/brand/tokens.json — colour design tokens. Manual content, so it is
 * behind the same gate as the Markdown export and never cached.
 */
import type { RequestHandler } from './$types';
import { error, json } from '@sveltejs/kit';
import { canReadManual, loadManualColors } from '$server/manual-export';
import { buildColorTokens, designTokensJson } from '$lib/utils/color-tokens';

export const GET: RequestHandler = async ({ locals, cookies }) => {
	if (!(await canReadManual(locals.user, cookies))) error(403, 'Manual access required');
	const { colors, palettes } = await loadManualColors();
	return json(designTokensJson(buildColorTokens(colors, palettes)), { headers: { 'Cache-Control': 'private, no-store' } });
};
