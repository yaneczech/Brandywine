import { pgTable, text, timestamp, index, integer } from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';
import { createId } from '../id';
import { assets } from './assets';
import { users } from './users';

export const shareLinkScopeEnum = ['manual', 'asset'] as const;
export type ShareLinkScope = (typeof shareLinkScopeEnum)[number];

/**
 * Secret links. Only a SHA-256 hash of the token is stored: the full link is
 * shown once, when it is created. `manual` links open the brand manual in the
 * `token` access mode; `asset` links are reserved for asset sharing.
 */
export const shareLinks = pgTable('share_links', {
	id: text('id').primaryKey().$defaultFn(createId),
	tokenHash: text('token_hash').notNull().unique(),
	scope: text('scope').$type<ShareLinkScope>().notNull().default('manual'),
	label: text('label'),
	assetId: text('asset_id').references(() => assets.id, { onDelete: 'cascade' }),
	passwordHash: text('password_hash'),
	expiresAt: timestamp('expires_at', { withTimezone: true }),
	revokedAt: timestamp('revoked_at', { withTimezone: true }),
	lastUsedAt: timestamp('last_used_at', { withTimezone: true }),
	useCount: integer('use_count').notNull().default(0),
	createdBy: text('created_by').references(() => users.id, { onDelete: 'set null' }),
	createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow()
}, (t) => [
	index('idx_share_links_expires_at').on(t.expiresAt).where(sql`${t.expiresAt} IS NOT NULL`),
	index('idx_share_links_scope_created').on(t.scope, t.createdAt),
]);
