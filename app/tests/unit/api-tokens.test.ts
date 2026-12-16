import { describe, expect, it } from 'vitest';
import {
	bearerToken, hashApiToken, isApiTokenShape, newApiToken, tokenActive, tokenAllows,
} from '../../src/lib/server/api-tokens-core';

describe('personal access tokens', () => {
	it('creates bw_ tokens of a fixed shape and stores only a stable hash', () => {
		const token = newApiToken();
		expect(isApiTokenShape(token)).toBe(true);
		expect(newApiToken()).not.toBe(token);
		expect(hashApiToken(token)).toBe(hashApiToken(token));
		expect(hashApiToken(token)).not.toContain(token.slice(3));
		expect(isApiTokenShape('bw_short')).toBe(false);
		expect(isApiTokenShape(null)).toBe(false);
	});

	it('reads only bearer tokens with the bw_ prefix', () => {
		const token = newApiToken();
		expect(bearerToken(`Bearer ${token}`)).toBe(token);
		expect(bearerToken(`bearer   ${token} `)).toBe(token);
		expect(bearerToken('Bearer something-else')).toBeNull();
		expect(bearerToken('Basic abc')).toBeNull();
		expect(bearerToken(null)).toBeNull();
	});

	it('is active until it expires or is revoked', () => {
		const now = new Date('2026-12-16T12:00:00Z');
		expect(tokenActive({ expiresAt: new Date('2027-01-01'), revokedAt: null }, now)).toBe(true);
		expect(tokenActive({ expiresAt: new Date('2026-12-01'), revokedAt: null }, now)).toBe(false);
		expect(tokenActive({ expiresAt: new Date('2027-01-01'), revokedAt: new Date('2026-12-10') }, now)).toBe(false);
	});

	it('reaches the MCP endpoint and the content APIs its write tools use', () => {
		for (const [method, path] of [
			['POST', '/api/mcp'],
			['GET', '/api/manual/pages'], ['POST', '/api/manual/pages'], ['PATCH', '/api/manual/pages/abc'],
			['GET', '/api/manual/pages/abc/blocks'], ['POST', '/api/manual/pages/abc/blocks'],
			['PATCH', '/api/manual/blocks/abc'],
			['GET', '/api/colors'], ['POST', '/api/colors'], ['PATCH', '/api/colors/abc'],
			['GET', '/api/colors/palettes'], ['POST', '/api/colors/palettes'],
			['GET', '/api/typography/fonts'], ['GET', '/api/typography/fonts/f/styles'],
			['POST', '/api/typography/fonts/f/styles'], ['PATCH', '/api/typography/fonts/f/styles/s'],
		]) expect(tokenAllows(method, path), `${method} ${path}`).toBe(true);
	});

	it('never deletes, publishes, configures or manages tokens', () => {
		for (const [method, path] of [
			['DELETE', '/api/manual/pages/abc'], ['DELETE', '/api/manual/blocks/abc'], ['DELETE', '/api/colors/abc'],
			['PATCH', '/api/colors/palettes'], ['PATCH', '/api/colors/reorder'], ['PATCH', '/api/typography/fonts/f/styles/reorder'],
			['PATCH', '/api/settings'], ['GET', '/api/users'], ['POST', '/api/assets'],
			['GET', '/api/tokens'], ['POST', '/api/tokens'], ['DELETE', '/api/tokens/abc'],
			['GET', '/admin'], ['POST', '/admin/releases'], ['GET', '/api/manual/pages/abc/blocks/extra'],
		]) expect(tokenAllows(method, path), `${method} ${path}`).toBe(false);
	});
});
