/**
 * Manual share links: creation, listing, revocation and the access check the
 * manual layout and download endpoints share.
 */
import { and, desc, eq, sql } from 'drizzle-orm';
import type { Cookies } from '@sveltejs/kit';
import { env } from '$env/dynamic/private';
import { db } from '$db';
import { shareLinks, users } from '$db/schema';
import { hasManualViewAccess, MANUAL_ACCESS_COOKIE } from '$server/manual-access';
import {
	generateShareToken,
	hashShareToken,
	isActiveManualShareLink,
	isWellFormedShareToken,
	MANUAL_SHARE_COOKIE,
	shareCookieMaxAge,
	shareGrant,
	shareGrantLinkId,
	shareLinkStatus,
	type ShareLinkStatus
} from './share-links-core';

export type ManualShareLinkSummary = {
	id: string;
	label: string | null;
	status: ShareLinkStatus;
	expiresAt: string | null;
	revokedAt: string | null;
	lastUsedAt: string | null;
	useCount: number;
	createdAt: string;
	createdBy: string | null;
};

type ShareLinkRow = typeof shareLinks.$inferSelect;

function summarize(row: ShareLinkRow & { creator?: string | null }, now = new Date()): ManualShareLinkSummary {
	return {
		id: row.id,
		label: row.label,
		status: shareLinkStatus(row, now),
		expiresAt: row.expiresAt?.toISOString() ?? null,
		revokedAt: row.revokedAt?.toISOString() ?? null,
		lastUsedAt: row.lastUsedAt?.toISOString() ?? null,
		useCount: row.useCount,
		createdAt: row.createdAt.toISOString(),
		createdBy: row.creator ?? null
	};
}

export async function listManualShareLinks(): Promise<ManualShareLinkSummary[]> {
	const rows = await db
		.select({ link: shareLinks, creator: sql<string | null>`coalesce(${users.name}, ${users.email})` })
		.from(shareLinks)
		.leftJoin(users, eq(users.id, shareLinks.createdBy))
		.where(eq(shareLinks.scope, 'manual'))
		.orderBy(desc(shareLinks.createdAt));
	const now = new Date();
	return rows.map(({ link, creator }) => summarize({ ...link, creator }, now));
}

/** Creates a link and returns its token: the only time the token exists in clear. */
export async function createManualShareLink(input: {
	label: string | null;
	expiresAt: Date | null;
	createdBy: string;
}): Promise<{ link: ManualShareLinkSummary; token: string }> {
	const token = generateShareToken();
	const [row] = await db
		.insert(shareLinks)
		.values({
			tokenHash: hashShareToken(token),
			scope: 'manual',
			label: input.label,
			expiresAt: input.expiresAt,
			createdBy: input.createdBy
		})
		.returning();
	return { link: summarize(row), token };
}

/** Revokes a manual link; returns null when there is no such link. */
export async function revokeManualShareLink(id: string): Promise<ManualShareLinkSummary | null> {
	const [row] = await db
		.update(shareLinks)
		.set({ revokedAt: sql`coalesce(${shareLinks.revokedAt}, now())` })
		.where(and(eq(shareLinks.id, id), eq(shareLinks.scope, 'manual')))
		.returning();
	return row ? summarize(row) : null;
}

/**
 * Looks up an opened link. Active links are counted and returned with a grant
 * cookie value; otherwise the status says why the link does not work.
 */
export async function redeemManualShareToken(token: string | null | undefined): Promise<
	| { status: 'active'; grant: string; maxAge: number; link: ShareLinkRow }
	| { status: 'invalid' | 'expired' | 'revoked' }
> {
	if (!isWellFormedShareToken(token)) return { status: 'invalid' };
	const [link] = await db
		.select()
		.from(shareLinks)
		.where(and(eq(shareLinks.tokenHash, hashShareToken(token)), eq(shareLinks.scope, 'manual')))
		.limit(1);
	if (!link) return { status: 'invalid' };

	const now = new Date();
	const status = shareLinkStatus(link, now);
	if (status !== 'active') return { status };

	await db
		.update(shareLinks)
		.set({ lastUsedAt: now, useCount: sql`${shareLinks.useCount} + 1` })
		.where(eq(shareLinks.id, link.id));

	return {
		status: 'active',
		grant: shareGrant(link.id, env.SESSION_SECRET),
		maxAge: shareCookieMaxAge(link.expiresAt, now),
		link
	};
}

/**
 * Whether the request carries a grant for a link that is still active. The
 * link is read on every request, so revoking or expiring it takes effect at
 * once; a stale cookie is removed.
 */
export async function hasActiveManualShareGrant(cookies: Cookies): Promise<boolean> {
	const cookie = cookies.get(MANUAL_SHARE_COOKIE);
	if (!cookie) return false;
	const linkId = shareGrantLinkId(cookie, env.SESSION_SECRET);
	const [link] = linkId
		? await db
			.select({ scope: shareLinks.scope, expiresAt: shareLinks.expiresAt, revokedAt: shareLinks.revokedAt })
			.from(shareLinks)
			.where(eq(shareLinks.id, linkId))
			.limit(1)
		: [];
	if (isActiveManualShareLink(link)) return true;
	cookies.delete(MANUAL_SHARE_COOKIE, { path: '/' });
	return false;
}

type ViewerSettings = Parameters<typeof hasManualViewAccess>[0];

/** The manual's access gate for endpoints outside the manual layout. */
export async function canViewManual(
	settings: ViewerSettings,
	user: App.Locals['user'],
	cookies: Cookies
): Promise<boolean> {
	const needsShareLink = settings?.accessMode === 'token' && !user;
	const shareGranted = needsShareLink ? await hasActiveManualShareGrant(cookies) : false;
	return hasManualViewAccess(settings, user, cookies.get(MANUAL_ACCESS_COOKIE), shareGranted);
}

export function setManualShareCookie(cookies: Cookies, grant: string, maxAge: number) {
	cookies.set(MANUAL_SHARE_COOKIE, grant, {
		path: '/',
		httpOnly: true,
		sameSite: 'lax',
		secure: process.env.NODE_ENV === 'production',
		maxAge
	});
}
