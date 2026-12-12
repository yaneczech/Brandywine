/**
 * Manual share links (Brand settings → Access, "Secret link" mode). Admin only.
 *
 * GET  — list links, newest first. Tokens are never returned.
 * POST — { label?, expiry: '7d' | '30d' | '90d' | 'never' | 'custom', expiresOn? }
 *        creates a link and returns its URL, the only time it is available.
 */
import type { RequestHandler } from './$types';
import { error, json } from '@sveltejs/kit';
import { getAppUrl } from '$server/email';
import { createManualShareLink, listManualShareLinks } from '$server/share-links';
import { resolveShareLinkExpiry, SHARE_LINK_PATH } from '$server/share-links-core';

const MAX_LABEL_LENGTH = 120;

export const GET: RequestHandler = async ({ locals }) => {
	if (!locals.user || locals.user.role !== 'admin') error(403, 'Forbidden');
	return json(await listManualShareLinks());
};

export const POST: RequestHandler = async ({ request, locals }) => {
	if (!locals.user || locals.user.role !== 'admin') error(403, 'Forbidden');
	const body = await request.json().catch(() => null);
	if (!body || typeof body !== 'object' || Array.isArray(body)) error(400, 'Invalid JSON');

	const rawLabel = typeof body.label === 'string' ? body.label.trim() : '';
	if (rawLabel.length > MAX_LABEL_LENGTH) error(400, `Label must be at most ${MAX_LABEL_LENGTH} characters`);

	const expiresAt = resolveShareLinkExpiry(body.expiry, body.expiresOn);
	if (expiresAt === undefined) error(400, 'Choose a valid expiry in the future');

	const { link, token } = await createManualShareLink({
		label: rawLabel || null,
		expiresAt,
		createdBy: locals.user.id
	});
	return json(
		{ ...link, createdBy: locals.user.name || locals.user.email, url: `${getAppUrl(request)}${SHARE_LINK_PATH}${token}` },
		{ status: 201 }
	);
};
