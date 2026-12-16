import { pgTable, text, timestamp, index } from 'drizzle-orm/pg-core';
import { createId } from '../id';
import { users } from './users';

/**
 * Personal access tokens for AI tools (MCP). Only the SHA-256 of a token is
 * stored; the token itself is shown once when created. A token acts as its
 * user and is limited to the paths in `$server/api-tokens-core`.
 */
export const apiTokens = pgTable('api_tokens', {
	id: text('id').primaryKey().$defaultFn(createId),
	userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
	name: text('name').notNull(),
	tokenHash: text('token_hash').notNull().unique(),
	expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
	lastUsedAt: timestamp('last_used_at', { withTimezone: true }),
	revokedAt: timestamp('revoked_at', { withTimezone: true }),
	createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
	index('idx_api_tokens_user').on(t.userId),
]);
