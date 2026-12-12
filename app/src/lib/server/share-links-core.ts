/**
 * Share-link tokens and the cookie they grant, free of database access so it
 * can be unit tested. `$server/share-links` adds the queries.
 */
import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

export const MANUAL_SHARE_COOKIE = 'manual_share';
export const SHARE_LINK_PATH = '/s/';

/** A grant cookie never outlives this, even for links without expiry. */
export const SHARE_COOKIE_MAX_AGE = 60 * 60 * 24 * 30;

const DAY_MS = 24 * 60 * 60 * 1000;
export const SHARE_LINK_EXPIRY_PRESETS = ['7d', '30d', '90d', 'custom', 'never'] as const;
export type ShareLinkExpiryPreset = (typeof SHARE_LINK_EXPIRY_PRESETS)[number];
export const DEFAULT_SHARE_LINK_EXPIRY: ShareLinkExpiryPreset = '30d';

export type ShareLinkState = {
	scope: string;
	expiresAt: Date | null;
	revokedAt: Date | null;
};

export type ShareLinkStatus = 'active' | 'expired' | 'revoked';

/** 256 bits of randomness, URL-safe. */
export function generateShareToken(): string {
	return randomBytes(32).toString('base64url');
}

export function hashShareToken(token: string): string {
	return createHash('sha256').update(token, 'utf8').digest('hex');
}

/** Rejects anything that cannot be a token before touching the database. */
export function isWellFormedShareToken(token: string | null | undefined): token is string {
	return typeof token === 'string' && /^[A-Za-z0-9_-]{32,128}$/.test(token);
}

export function shareLinkStatus(link: ShareLinkState, now = new Date()): ShareLinkStatus {
	if (link.revokedAt) return 'revoked';
	if (link.expiresAt && link.expiresAt.getTime() <= now.getTime()) return 'expired';
	return 'active';
}

export function isActiveManualShareLink(link: ShareLinkState | null | undefined, now = new Date()): boolean {
	return Boolean(link && link.scope === 'manual' && shareLinkStatus(link, now) === 'active');
}

function requireSecret(secret: string | undefined): string {
	if (!secret || secret.length < 32) {
		throw new Error('SESSION_SECRET must contain at least 32 characters');
	}
	return secret;
}

function signature(linkId: string, secret: string): string {
	return createHmac('sha256', requireSecret(secret))
		.update(`brandywine:manual-share:${linkId}`)
		.digest('base64url');
}

/** Cookie value `<link id>.<HMAC>`: names the link without exposing its token. */
export function shareGrant(linkId: string, secret: string | undefined): string {
	return `${linkId}.${signature(linkId, requireSecret(secret))}`;
}

/** The link id a grant cookie was signed for, or null when it was tampered with. */
export function shareGrantLinkId(cookieValue: string | undefined, secret: string | undefined): string | null {
	if (!cookieValue) return null;
	const dot = cookieValue.lastIndexOf('.');
	if (dot <= 0) return null;
	const linkId = cookieValue.slice(0, dot);
	const given = Buffer.from(cookieValue.slice(dot + 1));
	const expected = Buffer.from(signature(linkId, requireSecret(secret)));
	return given.length === expected.length && timingSafeEqual(given, expected) ? linkId : null;
}

/** Seconds until the grant cookie should expire: the link's expiry, capped. */
export function shareCookieMaxAge(expiresAt: Date | null, now = new Date()): number {
	if (!expiresAt) return SHARE_COOKIE_MAX_AGE;
	const seconds = Math.floor((expiresAt.getTime() - now.getTime()) / 1000);
	return Math.max(0, Math.min(SHARE_COOKIE_MAX_AGE, seconds));
}

/**
 * Turns the admin's choice into an expiry date. Returns undefined for an
 * invalid choice (unknown preset, unparseable or past custom date).
 */
export function resolveShareLinkExpiry(
	preset: unknown,
	customDate: unknown,
	now = new Date()
): Date | null | undefined {
	switch (preset) {
		case '7d': return new Date(now.getTime() + 7 * DAY_MS);
		case '30d': return new Date(now.getTime() + 30 * DAY_MS);
		case '90d': return new Date(now.getTime() + 90 * DAY_MS);
		case 'never': return null;
		case 'custom': {
			if (typeof customDate !== 'string' || !customDate) return undefined;
			// A bare date means the link works through the end of that day (UTC)
			const value = /^\d{4}-\d{2}-\d{2}$/.test(customDate) ? `${customDate}T23:59:59.999Z` : customDate;
			const date = new Date(value);
			if (Number.isNaN(date.getTime()) || date.getTime() <= now.getTime()) return undefined;
			return date;
		}
		default: return undefined;
	}
}
