import { describe, expect, it } from 'vitest';
import {
	generateShareToken,
	hashShareToken,
	isActiveManualShareLink,
	isWellFormedShareToken,
	resolveShareLinkExpiry,
	SHARE_COOKIE_MAX_AGE,
	shareCookieMaxAge,
	shareGrant,
	shareGrantLinkId,
	shareLinkStatus
} from '../../src/lib/server/share-links-core';
import { hasManualViewAccess } from '../../src/lib/server/manual-access';

const secret = 'test-session-secret-with-32-characters';
const now = new Date('2026-12-12T12:00:00Z');
const DAY = 24 * 60 * 60 * 1000;

describe('share link tokens', () => {
	it('generates unique, URL-safe tokens with 256 bits of entropy', () => {
		const tokens = new Set(Array.from({ length: 50 }, generateShareToken));
		expect(tokens.size).toBe(50);
		for (const token of tokens) {
			expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
			expect(isWellFormedShareToken(token)).toBe(true);
		}
	});

	it('stores only a stable SHA-256 hash of the token', () => {
		const token = generateShareToken();
		expect(hashShareToken(token)).toMatch(/^[0-9a-f]{64}$/);
		expect(hashShareToken(token)).toBe(hashShareToken(token));
		expect(hashShareToken(token)).not.toContain(token);
	});

	it('rejects malformed tokens before any lookup', () => {
		expect(isWellFormedShareToken('')).toBe(false);
		expect(isWellFormedShareToken('short')).toBe(false);
		expect(isWellFormedShareToken('a'.repeat(129))).toBe(false);
		expect(isWellFormedShareToken(`${'a'.repeat(40)}/../`)).toBe(false);
		expect(isWellFormedShareToken(undefined)).toBe(false);
	});
});

describe('share link status', () => {
	const base = { scope: 'manual', expiresAt: null, revokedAt: null };

	it('is active without expiry and before it', () => {
		expect(shareLinkStatus(base, now)).toBe('active');
		expect(shareLinkStatus({ ...base, expiresAt: new Date(now.getTime() + 1000) }, now)).toBe('active');
	});

	it('expires at the expiry instant', () => {
		expect(shareLinkStatus({ ...base, expiresAt: now }, now)).toBe('expired');
	});

	it('reports revocation before expiry', () => {
		expect(shareLinkStatus({ ...base, expiresAt: new Date(0), revokedAt: now }, now)).toBe('revoked');
	});

	it('only opens the manual for active manual links', () => {
		expect(isActiveManualShareLink(base, now)).toBe(true);
		expect(isActiveManualShareLink({ ...base, scope: 'asset' }, now)).toBe(false);
		expect(isActiveManualShareLink({ ...base, revokedAt: now }, now)).toBe(false);
		expect(isActiveManualShareLink(undefined, now)).toBe(false);
	});
});

describe('share grant cookie', () => {
	it('round-trips the link id', () => {
		const grant = shareGrant('link_123', secret);
		expect(grant.startsWith('link_123.')).toBe(true);
		expect(shareGrantLinkId(grant, secret)).toBe('link_123');
	});

	it('rejects tampered, re-targeted or foreign grants', () => {
		const grant = shareGrant('link_123', secret);
		const signature = grant.slice(grant.indexOf('.') + 1);
		expect(shareGrantLinkId(`link_999.${signature}`, secret)).toBeNull();
		expect(shareGrantLinkId(`${grant}x`, secret)).toBeNull();
		expect(shareGrantLinkId(grant, 'another-secret-that-is-32-chars-long')).toBeNull();
		expect(shareGrantLinkId('no-signature', secret)).toBeNull();
		expect(shareGrantLinkId(undefined, secret)).toBeNull();
	});

	it('refuses to sign with a short secret', () => {
		expect(() => shareGrant('link_123', 'short')).toThrow(/SESSION_SECRET/);
	});

	it('lives until the link expires, at most 30 days', () => {
		expect(shareCookieMaxAge(null, now)).toBe(SHARE_COOKIE_MAX_AGE);
		expect(shareCookieMaxAge(new Date(now.getTime() + 2 * 3600 * 1000), now)).toBe(7200);
		expect(shareCookieMaxAge(new Date(now.getTime() + 365 * DAY), now)).toBe(SHARE_COOKIE_MAX_AGE);
		expect(shareCookieMaxAge(new Date(now.getTime() - 1000), now)).toBe(0);
	});
});

describe('share link expiry choice', () => {
	it('resolves presets relative to now', () => {
		expect(resolveShareLinkExpiry('7d', undefined, now)?.getTime()).toBe(now.getTime() + 7 * DAY);
		expect(resolveShareLinkExpiry('30d', undefined, now)?.getTime()).toBe(now.getTime() + 30 * DAY);
		expect(resolveShareLinkExpiry('90d', undefined, now)?.getTime()).toBe(now.getTime() + 90 * DAY);
		expect(resolveShareLinkExpiry('never', undefined, now)).toBeNull();
	});

	it('keeps a custom date valid through the end of that day', () => {
		expect(resolveShareLinkExpiry('custom', '2027-01-31', now)?.toISOString()).toBe('2027-01-31T23:59:59.999Z');
	});

	it('rejects unknown presets and past or invalid dates', () => {
		expect(resolveShareLinkExpiry('1y', undefined, now)).toBeUndefined();
		expect(resolveShareLinkExpiry(undefined, undefined, now)).toBeUndefined();
		expect(resolveShareLinkExpiry('custom', '', now)).toBeUndefined();
		expect(resolveShareLinkExpiry('custom', 'not-a-date', now)).toBeUndefined();
		expect(resolveShareLinkExpiry('custom', '2026-01-01', now)).toBeUndefined();
	});
});

describe('manual access in the secret link mode', () => {
	const settings = { accessMode: 'token' };

	it('lets maintainers and signed-in members in', () => {
		expect(hasManualViewAccess(settings, { role: 'admin', email: 'a@x.test' }, undefined)).toBe(true);
		expect(hasManualViewAccess(settings, { role: 'editor', email: 'e@x.test' }, undefined)).toBe(true);
		expect(hasManualViewAccess(settings, { role: 'member', email: 'm@x.test' }, undefined)).toBe(true);
	});

	it('requires an active share link from anonymous visitors', () => {
		expect(hasManualViewAccess(settings, null, undefined)).toBe(false);
		expect(hasManualViewAccess(settings, null, undefined, true)).toBe(true);
	});

	it('does not let a share link bypass the other modes', () => {
		expect(hasManualViewAccess({ accessMode: 'password', accessPassword: 'hash' }, null, undefined, true)).toBe(false);
		expect(hasManualViewAccess({ accessMode: 'email_whitelist', emailWhitelist: [] }, null, undefined, true)).toBe(false);
	});
});
