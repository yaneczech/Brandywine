/**
 * Personal access tokens for AI tools, independent of SvelteKit and the
 * database so the rules can be unit tested. `$server/api-tokens` stores them.
 *
 * A token acts as its user (an editor or admin), but only on the routes below:
 * the MCP endpoint and the content APIs its write tools call. Nothing can be
 * deleted, published, rolled back or configured with a token, and a token
 * cannot create or revoke tokens.
 */
import { createHash, randomBytes } from 'node:crypto';

export const TOKEN_PREFIX = 'bw_';
export const TOKEN_MAX_DAYS = 365;
export const TOKEN_DAYS = [30, 90, 365] as const;

/** `bw_` + 32 random bytes in base64url (43 characters). */
export function newApiToken(): string {
	return TOKEN_PREFIX + randomBytes(32).toString('base64url');
}

export function hashApiToken(token: string): string {
	return createHash('sha256').update(`brandywine:api-token:${token}`).digest('hex');
}

export function isApiTokenShape(token: string | null | undefined): token is string {
	return typeof token === 'string' && /^bw_[A-Za-z0-9_-]{43}$/.test(token);
}

/** The token of an `Authorization: Bearer bw_…` header, or null. */
export function bearerToken(header: string | null | undefined): string | null {
	const match = /^Bearer\s+(\S+)\s*$/i.exec(header ?? '');
	return match && match[1].startsWith(TOKEN_PREFIX) ? match[1] : null;
}

const ID = '[^/]+';
const ALLOWED: [method: string, pattern: RegExp][] = [
	['POST', /^\/api\/mcp$/],
	['GET', /^\/api\/manual\/pages$/],
	['POST', /^\/api\/manual\/pages$/],
	['GET', new RegExp(`^/api/manual/pages/${ID}$`)],
	['PATCH', new RegExp(`^/api/manual/pages/${ID}$`)],
	['GET', new RegExp(`^/api/manual/pages/${ID}/blocks$`)],
	['POST', new RegExp(`^/api/manual/pages/${ID}/blocks$`)],
	['PATCH', new RegExp(`^/api/manual/blocks/${ID}$`)],
	['GET', /^\/api\/colors$/],
	['POST', /^\/api\/colors$/],
	['PATCH', new RegExp(`^/api/colors/(?!palettes$|reorder$|gradients$)${ID}$`)],
	['GET', /^\/api\/colors\/palettes$/],
	['POST', /^\/api\/colors\/palettes$/],
	['GET', /^\/api\/typography\/fonts$/],
	['GET', new RegExp(`^/api/typography/fonts/${ID}/styles$`)],
	['POST', new RegExp(`^/api/typography/fonts/${ID}/styles$`)],
	['PATCH', new RegExp(`^/api/typography/fonts/${ID}/styles/(?!reorder$)${ID}$`)],
];

/** Whether a request authenticated by a token may reach this route. */
export function tokenAllows(method: string, pathname: string): boolean {
	const m = method.toUpperCase();
	return ALLOWED.some(([allowed, pattern]) => allowed === m && pattern.test(pathname));
}

export type TokenRow = { expiresAt: Date; revokedAt: Date | null };

export function tokenActive(row: TokenRow, now = new Date()): boolean {
	return !row.revokedAt && row.expiresAt.getTime() > now.getTime();
}
