/**
 * Personal access tokens: create, list, revoke, and resolve a request's
 * `Authorization: Bearer bw_…` header to its user. Rules live in
 * `api-tokens-core.ts`; the hook in hooks.server.ts limits the routes.
 */
import { and, desc, eq, isNull, lt, or } from 'drizzle-orm';
import { db } from '$db';
import { apiTokens, users } from '$db/schema';
import { canEdit } from './permissions';
import type { SessionUser } from './auth';
import { hashApiToken, isApiTokenShape, newApiToken, tokenActive, TOKEN_MAX_DAYS } from './api-tokens-core';

const DAY_MS = 24 * 60 * 60 * 1000;
/** `last_used_at` is written at most this often per token */
const TOUCH_MS = 5 * 60 * 1000;

export type ApiTokenListItem = {
	id: string;
	name: string;
	createdAt: Date;
	expiresAt: Date;
	lastUsedAt: Date | null;
	revokedAt: Date | null;
	active: boolean;
};

export async function createApiToken(userId: string, name: string, days: number): Promise<{ token: string; item: ApiTokenListItem }> {
	const label = name.trim().slice(0, 80);
	if (!label) throw new Error('name is required');
	if (!Number.isInteger(days) || days < 1 || days > TOKEN_MAX_DAYS) throw new Error(`days must be 1 to ${TOKEN_MAX_DAYS}`);
	const token = newApiToken();
	const [row] = await db.insert(apiTokens).values({
		userId,
		name: label,
		tokenHash: hashApiToken(token),
		expiresAt: new Date(Date.now() + days * DAY_MS),
	}).returning();
	return { token, item: toItem(row) };
}

export async function listApiTokens(userId: string): Promise<ApiTokenListItem[]> {
	const rows = await db.select().from(apiTokens).where(eq(apiTokens.userId, userId)).orderBy(desc(apiTokens.createdAt));
	return rows.map((row) => toItem(row));
}

/** Revokes one of the user's own tokens; true when it existed and was active. */
export async function revokeApiToken(userId: string, id: string): Promise<boolean> {
	const rows = await db.update(apiTokens)
		.set({ revokedAt: new Date() })
		.where(and(eq(apiTokens.id, id), eq(apiTokens.userId, userId), isNull(apiTokens.revokedAt)))
		.returning({ id: apiTokens.id });
	return rows.length > 0;
}

/** The user a token acts as and the token's name, or null for an unknown, expired or revoked token or a user who cannot edit. */
export async function userForApiToken(token: string, now = new Date()): Promise<{ user: SessionUser; tokenName: string } | null> {
	if (!isApiTokenShape(token)) return null;
	const [row] = await db
		.select({
			tokenId: apiTokens.id,
			tokenName: apiTokens.name,
			expiresAt: apiTokens.expiresAt,
			revokedAt: apiTokens.revokedAt,
			lastUsedAt: apiTokens.lastUsedAt,
			id: users.id,
			email: users.email,
			name: users.name,
			role: users.role,
			createdAt: users.createdAt,
			updatedAt: users.updatedAt,
		})
		.from(apiTokens)
		.innerJoin(users, eq(users.id, apiTokens.userId))
		.where(eq(apiTokens.tokenHash, hashApiToken(token)))
		.limit(1);
	if (!row || !tokenActive(row, now) || !canEdit(row.role)) return null;

	if (!row.lastUsedAt || now.getTime() - row.lastUsedAt.getTime() > TOUCH_MS) {
		await db.update(apiTokens)
			.set({ lastUsedAt: now })
			.where(and(eq(apiTokens.id, row.tokenId), or(isNull(apiTokens.lastUsedAt), lt(apiTokens.lastUsedAt, new Date(now.getTime() - TOUCH_MS)))))
			.catch(() => {});
	}
	return {
		user: { id: row.id, email: row.email, name: row.name, role: row.role, createdAt: row.createdAt, updatedAt: row.updatedAt },
		tokenName: row.tokenName,
	};
}

function toItem(row: typeof apiTokens.$inferSelect): ApiTokenListItem {
	return {
		id: row.id,
		name: row.name,
		createdAt: row.createdAt,
		expiresAt: row.expiresAt,
		lastUsedAt: row.lastUsedAt,
		revokedAt: row.revokedAt,
		active: tokenActive(row),
	};
}
