/**
 * Manual share links for token access mode (admin only).
 *
 * GET  — list manual links (`asset_id IS NULL`), newest first. The token is
 *        stored hashed and never returned.
 * POST — { days: 1…365 } creates a link valid for that many days and returns
 *        its address once.
 */
import { json, error } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { db } from '$db';
import { shareLinks } from '$db/schema';
import { desc, isNull } from 'drizzle-orm';
import {
	hashShareToken,
	isShareLinkActive,
	newShareToken,
	SHARE_LINK_MAX_DAYS
} from '$server/manual-access';

const DAY_MS = 24 * 60 * 60 * 1000;

function requireAdmin(user: App.Locals['user']) {
	if (!user || user.role !== 'admin') error(403, 'Forbidden');
}

function shareLinkPath(token: string): string {
	return `/access?token=${encodeURIComponent(token)}`;
}

export const GET: RequestHandler = async ({ locals }) => {
	requireAdmin(locals.user);
	const rows = await db
		.select({ id: shareLinks.id, createdAt: shareLinks.createdAt, expiresAt: shareLinks.expiresAt, assetId: shareLinks.assetId })
		.from(shareLinks)
		.where(isNull(shareLinks.assetId))
		.orderBy(desc(shareLinks.createdAt));
	const now = new Date();
	return json(rows.map((row) => ({
		id: row.id,
		createdAt: row.createdAt,
		expiresAt: row.expiresAt,
		active: isShareLinkActive(row, now),
	})), { headers: { 'Cache-Control': 'private, no-store' } });
};

export const POST: RequestHandler = async ({ locals, request }) => {
	requireAdmin(locals.user);
	const body = await request.json().catch(() => null) as { days?: unknown } | null;
	const days = Number(body?.days);
	if (!Number.isInteger(days) || days < 1 || days > SHARE_LINK_MAX_DAYS) {
		error(400, `days must be a whole number from 1 to ${SHARE_LINK_MAX_DAYS}`);
	}

	const token = newShareToken();
	const expiresAt = new Date(Date.now() + days * DAY_MS);
	const [row] = await db
		.insert(shareLinks)
		.values({ token: hashShareToken(token), assetId: null, expiresAt })
		.returning({ id: shareLinks.id, createdAt: shareLinks.createdAt, expiresAt: shareLinks.expiresAt });

	return json({
		id: row.id,
		createdAt: row.createdAt,
		expiresAt: row.expiresAt,
		active: true,
		path: shareLinkPath(token),
	}, { status: 201, headers: { 'Cache-Control': 'private, no-store' } });
};
