import { pgTable, text, timestamp, jsonb, index } from 'drizzle-orm/pg-core';
import { createId } from '../id';

/**
 * Activity log: who changed what, when and how (admin, AI token, sign-in).
 * The actor is copied, not referenced, so entries survive a deleted account.
 * Kept AUDIT_RETENTION_DAYS (default 365) days; see `$server/audit`.
 */
export const auditLog = pgTable('audit_log', {
	id: text('id').primaryKey().$defaultFn(createId),
	at: timestamp('at', { withTimezone: true }).notNull().defaultNow(),
	actorId: text('actor_id'),
	actorName: text('actor_name'),
	actorEmail: text('actor_email'),
	actorRole: text('actor_role'),
	/** admin | ai | system | public */
	via: text('via').notNull(),
	tokenName: text('token_name'),
	action: text('action').notNull(),
	entityType: text('entity_type'),
	entityId: text('entity_id'),
	entityLabel: text('entity_label'),
	changes: jsonb('changes').$type<Record<string, { from: unknown; to: unknown }>>(),
	meta: jsonb('meta').$type<Record<string, unknown>>(),
	ip: text('ip'),
}, (t) => [
	index('idx_audit_log_at').on(t.at),
	index('idx_audit_log_actor').on(t.actorId, t.at),
	index('idx_audit_log_entity').on(t.entityType, t.entityId),
]);
