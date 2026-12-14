import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { env } from '$env/dynamic/private';
import { and, eq, isNull } from 'drizzle-orm';
import { db } from '$db';
import { brandSettings, shareLinks } from '$db/schema';
import { verifyPassword } from '$server/auth';

export const MANUAL_ACCESS_COOKIE = 'manual_access';
/** Holds the raw share-link token after a reader opened `/access?token=…`. */
export const MANUAL_SHARE_COOKIE = 'manual_share';
export const SHARE_LINK_MAX_DAYS = 365;

function safeEqual(left: string, right: string): boolean {
	const a = Buffer.from(left);
	const b = Buffer.from(right);
	return a.length === b.length && timingSafeEqual(a, b);
}

export function manualAccessGrant(passwordHash: string, secret = env.SESSION_SECRET): string {
	if (!secret || secret.length < 32) {
		throw new Error('SESSION_SECRET must contain at least 32 characters');
	}
	return createHmac('sha256', secret)
		.update(`brandywine:manual-access:${passwordHash}`)
		.digest('base64url');
}

export function hasManualAccessGrant(cookieValue: string | undefined, passwordHash: string | null, secret = env.SESSION_SECRET): boolean {
	if (!cookieValue || !passwordHash) return false;
	return safeEqual(cookieValue, manualAccessGrant(passwordHash, secret));
}

export async function verifyManualPassword(input: string, stored: string | null): Promise<boolean> {
	if (!stored) return false;
	if (stored.startsWith('$2a$') || stored.startsWith('$2b$') || stored.startsWith('$2y$')) {
		return verifyPassword(input, stored);
	}
	// Compatibility for instances that saved a password before hashing was added.
	return safeEqual(input, stored);
}

export function isEmailAllowed(email: string, whitelist: string[] | null | undefined): boolean {
	const candidate = email.trim().toLowerCase();
	if (!candidate) return false;

	return (whitelist ?? []).some((rawEntry) => {
		const entry = rawEntry.trim().toLowerCase();
		if (!entry) return false;
		if (entry.startsWith('*@')) return candidate.endsWith(entry.slice(1));
		return candidate === entry;
	});
}

type AccessSettings = {
	accessMode?: string | null;
	accessPassword?: string | null;
	emailWhitelist?: string[] | null;
} | null | undefined;

type AccessUser = { role: string; email: string } | null | undefined;

export function isMaintainer(user: { role: string } | null | undefined): boolean {
	return Boolean(user && (user.role === 'admin' || user.role === 'editor'));
}

/**
 * The pure access decision. Maintainers always pass. In token mode only a
 * valid, unrevoked manual share link admits a reader — a signed-in member
 * without one does not (membership does not replace the link).
 * `shareLinkValid` is resolved against the database by `resolveManualAccess`.
 */
export function hasManualViewAccess(
	settings: AccessSettings,
	user: AccessUser,
	accessCookie: string | undefined,
	shareLinkValid = false
): boolean {
	if (isMaintainer(user)) return true;
	const mode = settings?.accessMode ?? 'public';
	if (mode === 'password') return hasManualAccessGrant(accessCookie, settings?.accessPassword ?? null);
	if (mode === 'email_whitelist') return Boolean(user && isEmailAllowed(user.email, settings?.emailWhitelist));
	if (mode === 'token') return shareLinkValid;
	return true;
}

// ── Manual share links (token mode) ─────────────────────────────────────────
// Rows of `share_links` with `asset_id IS NULL` grant access to the manual.
// Only the SHA-256 of the token is stored, so the link is shown to the admin
// once. Revocation deletes the row; every request re-checks the table, so it
// takes effect on the next request.

export function newShareToken(): string {
	return randomBytes(32).toString('base64url');
}

export function hashShareToken(token: string): string {
	return createHash('sha256').update(`brandywine:manual-share:${token}`).digest('hex');
}

/** Tokens are 32 random bytes in base64url; anything else is rejected before a lookup. */
export function isShareTokenShape(token: string | null | undefined): token is string {
	return typeof token === 'string' && /^[A-Za-z0-9_-]{43}$/.test(token);
}

export type ManualShareLink = { id: string; expiresAt: Date | null; assetId: string | null; createdAt?: Date };

/** A manual link is active while it has an expiry in the future. Links without expiry are not accepted. */
export function isShareLinkActive(link: Pick<ManualShareLink, 'expiresAt' | 'assetId'>, now = new Date()): boolean {
	if (link.assetId !== null) return false;
	if (!link.expiresAt) return false;
	return new Date(link.expiresAt).getTime() > now.getTime();
}

/** Live lookup of an active manual share link by its raw token. */
export async function findActiveManualShareLink(token: string | null | undefined, now = new Date()): Promise<ManualShareLink | null> {
	if (!isShareTokenShape(token)) return null;
	const [link] = await db
		.select({ id: shareLinks.id, expiresAt: shareLinks.expiresAt, assetId: shareLinks.assetId })
		.from(shareLinks)
		.where(and(eq(shareLinks.token, hashShareToken(token)), isNull(shareLinks.assetId)))
		.limit(1);
	return link && isShareLinkActive(link, now) ? link : null;
}

// ── Centralised check for every manual read ─────────────────────────────────

type LiveSettings = typeof brandSettings.$inferSelect;
type CookieReader = { get(name: string): string | undefined };
export type ManualAccessEvent = { locals: { user?: AccessUser }; cookies: CookieReader };
export type ManualAccess = {
	allowed: boolean;
	mode: string;
	settings: LiveSettings | undefined;
	/** True when a share link (not a role or password) admitted the reader. */
	viaShareLink: boolean;
};

/** Access settings are always read live, never from a published release, so a rollback cannot restore old rules. */
export async function loadAccessSettings(): Promise<LiveSettings | undefined> {
	const [settings] = await db.select().from(brandSettings).where(eq(brandSettings.id, 1));
	return settings;
}

/**
 * The single access decision for the manual pages, exports (Markdown,
 * llms.txt, tokens, MCP), uploads and downloads. Pass `settings` when the
 * caller already read the live row.
 */
export async function resolveManualAccess(event: ManualAccessEvent, settings?: LiveSettings | undefined): Promise<ManualAccess> {
	const live = settings ?? (await loadAccessSettings());
	const user = event.locals.user ?? null;
	const mode = live?.accessMode ?? 'public';
	let shareLinkValid = false;
	if (mode === 'token' && !isMaintainer(user)) {
		const token = event.cookies.get(MANUAL_SHARE_COOKIE);
		shareLinkValid = token ? Boolean(await findActiveManualShareLink(token)) : false;
	}
	return {
		allowed: hasManualViewAccess(live, user, event.cookies.get(MANUAL_ACCESS_COOKIE), shareLinkValid),
		mode,
		settings: live,
		viaShareLink: shareLinkValid,
	};
}

export function safeReturnPath(value: string | null | undefined, fallback = '/'): string {
	if (!value || !value.startsWith('/') || value.startsWith('//')) return fallback;
	if (value === '/access' || value.startsWith('/access?')) return fallback;
	return value;
}
