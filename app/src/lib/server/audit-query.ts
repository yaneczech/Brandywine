/**
 * Reading the activity log for administrators: one filter definition shared by
 * the Activity page and its CSV export.
 */
import { and, desc, eq, gte, ilike, lt, or, sql, type SQL } from 'drizzle-orm';
import { db } from '$db';
import { auditLog } from '$db/schema';

export type AuditFilter = {
	actor: string | null;
	area: string | null;
	via: string | null;
	from: string | null;
	to: string | null;
	q: string | null;
};

export const AUDIT_AREAS = ['page', 'block', 'color', 'palette', 'gradient', 'font', 'font_file', 'text_style', 'asset', 'folder', 'release', 'settings', 'user', 'api_token', 'share_link', 'webhook', 'plugin'] as const;
export const AUDIT_VIA = ['admin', 'ai', 'public', 'system'] as const;
export const PAGE_SIZE = 50;

const DATE = /^\d{4}-\d{2}-\d{2}$/;

export function parseFilter(params: URLSearchParams): AuditFilter {
	const pick = (key: string) => params.get(key)?.trim() || null;
	const area = pick('area');
	const via = pick('via');
	const from = pick('from');
	const to = pick('to');
	return {
		actor: pick('actor'),
		area: area && (AUDIT_AREAS as readonly string[]).includes(area) ? area : null,
		via: via && (AUDIT_VIA as readonly string[]).includes(via) ? via : null,
		from: from && DATE.test(from) ? from : null,
		to: to && DATE.test(to) ? to : null,
		q: pick('q')?.slice(0, 100) ?? null,
	};
}

function where(f: AuditFilter): SQL | undefined {
	const parts: SQL[] = [];
	if (f.actor) parts.push(eq(auditLog.actorId, f.actor));
	if (f.area) parts.push(eq(auditLog.entityType, f.area));
	if (f.via) parts.push(eq(auditLog.via, f.via));
	if (f.from) parts.push(gte(auditLog.at, new Date(`${f.from}T00:00:00Z`)));
	if (f.to) parts.push(lt(auditLog.at, new Date(new Date(`${f.to}T00:00:00Z`).getTime() + 86_400_000)));
	if (f.q) {
		const like = `%${f.q.replace(/[%_\\]/g, (c) => `\\${c}`)}%`;
		parts.push(or(ilike(auditLog.entityLabel, like), ilike(auditLog.action, like), ilike(auditLog.actorEmail, like), ilike(auditLog.actorName, like))!);
	}
	return parts.length ? and(...parts) : undefined;
}

export async function queryAudit(f: AuditFilter, page = 1, limit = PAGE_SIZE) {
	const rows = await db.select().from(auditLog).where(where(f))
		.orderBy(desc(auditLog.at)).limit(limit + 1).offset((Math.max(1, page) - 1) * limit);
	return { rows: rows.slice(0, limit), hasMore: rows.length > limit };
}

/** Everyone who appears in the log, for the person filter. */
export async function auditActors() {
	return db.selectDistinctOn([auditLog.actorId], { id: auditLog.actorId, name: auditLog.actorName, email: auditLog.actorEmail })
		.from(auditLog).where(sql`${auditLog.actorId} IS NOT NULL`).orderBy(auditLog.actorId);
}
