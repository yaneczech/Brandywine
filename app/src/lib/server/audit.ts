/**
 * Activity log: writes entries and records every successful change made
 * through the API (`auditApiChange`, called from hooks.server.ts). For an API
 * route listed in ENTITY_ROUTES the row is read before and after the change and
 * the difference is stored field by field; ACTION_ROUTES are logged without a
 * difference. Sign-ins, releases and form actions call `recordAudit` directly.
 *
 * Writing the log never fails the request that caused it.
 */
import type { RequestEvent } from '@sveltejs/kit';
import { eq, lt, type InferSelectModel } from 'drizzle-orm';
import type { PgTable, PgColumn } from 'drizzle-orm/pg-core';
import { env } from '$env/dynamic/private';
import { db } from '$db';
import {
	apiTokens, assets, auditLog, brandSettings, colorGradients, colorPalettes, colors, folders, manualBlocks,
	manualPages, runtimePlugins, shareLinks, typographyFontFiles, typographyFonts, typographyStyles, users, webhooks,
} from '$db/schema';
import { actionFor, diffRows, retentionDays, rowLabel, type AuditChanges, type AuditVia } from './audit-core';

export type AuditEntry = {
	action: string;
	entityType?: string | null;
	entityId?: string | null;
	entityLabel?: string | null;
	changes?: AuditChanges | null;
	meta?: Record<string, unknown> | null;
	ip?: string | null;
};

type Actor = { id: string; name: string | null; email: string; role: string } | null | undefined;
type Who = { user?: Actor; via?: AuditVia; tokenName?: string | null };

/** Who did it, from the request: a session user (admin), a token (ai) or nobody (public). */
export function whoFrom(locals: App.Locals): Who {
	return {
		user: locals.user ?? null,
		via: locals.viaToken ? 'ai' : locals.user ? 'admin' : 'public',
		tokenName: locals.viaToken ? locals.tokenName ?? null : null,
	};
}

let lastPrune = 0;
const DAY_MS = 24 * 60 * 60 * 1000;

export async function recordAudit(who: Who, entry: AuditEntry): Promise<void> {
	try {
		await db.insert(auditLog).values({
			actorId: who.user?.id ?? null,
			actorName: who.user?.name ?? null,
			actorEmail: who.user?.email ?? null,
			actorRole: who.user?.role ?? null,
			via: who.via ?? (who.user ? 'admin' : 'system'),
			tokenName: who.tokenName ?? null,
			action: entry.action,
			entityType: entry.entityType ?? null,
			entityId: entry.entityId ?? null,
			entityLabel: entry.entityLabel ?? null,
			changes: entry.changes && Object.keys(entry.changes).length ? entry.changes : null,
			meta: entry.meta ?? null,
			ip: entry.ip ?? null,
		});
		await pruneDaily();
	} catch (e) {
		console.error('[audit] could not write the activity log:', (e as Error).message);
	}
}

async function pruneDaily(now = Date.now()) {
	if (now - lastPrune < DAY_MS) return;
	lastPrune = now;
	const days = retentionDays(env.AUDIT_RETENTION_DAYS);
	if (days === 0) return;
	await db.delete(auditLog).where(lt(auditLog.at, new Date(now - days * DAY_MS)));
}

// ── Automatic recording of API changes ──────────────────────────────────────

type Table = PgTable & { id: PgColumn };
type EntityRoute = { entity: string; table: Table; param?: string; singleton?: number };

const ENTITY_ROUTES: Record<string, EntityRoute> = {
	'/api/manual/pages': { entity: 'page', table: manualPages },
	'/api/manual/pages/[id]': { entity: 'page', table: manualPages, param: 'id' },
	'/api/manual/pages/[id]/blocks': { entity: 'block', table: manualBlocks },
	'/api/manual/blocks/[id]': { entity: 'block', table: manualBlocks, param: 'id' },
	'/api/colors': { entity: 'color', table: colors },
	'/api/colors/[id]': { entity: 'color', table: colors, param: 'id' },
	'/api/colors/palettes': { entity: 'palette', table: colorPalettes },
	'/api/colors/palettes/[id]': { entity: 'palette', table: colorPalettes, param: 'id' },
	'/api/colors/gradients': { entity: 'gradient', table: colorGradients },
	'/api/colors/gradients/[id]': { entity: 'gradient', table: colorGradients, param: 'id' },
	'/api/folders': { entity: 'folder', table: folders },
	'/api/folders/[id]': { entity: 'folder', table: folders, param: 'id' },
	'/api/folders/[id]/move': { entity: 'folder', table: folders, param: 'id' },
	'/api/assets': { entity: 'asset', table: assets },
	'/api/assets/[id]': { entity: 'asset', table: assets, param: 'id' },
	'/api/typography/fonts': { entity: 'font', table: typographyFonts },
	'/api/typography/fonts/[id]': { entity: 'font', table: typographyFonts, param: 'id' },
	'/api/typography/fonts/[id]/files': { entity: 'font_file', table: typographyFontFiles },
	'/api/typography/fonts/[id]/files/[fileId]': { entity: 'font_file', table: typographyFontFiles, param: 'fileId' },
	'/api/typography/fonts/[id]/styles': { entity: 'text_style', table: typographyStyles },
	'/api/typography/fonts/[id]/styles/[styleId]': { entity: 'text_style', table: typographyStyles, param: 'styleId' },
	'/api/users': { entity: 'user', table: users },
	'/api/users/[id]': { entity: 'user', table: users, param: 'id' },
	'/api/share-links': { entity: 'share_link', table: shareLinks },
	'/api/share-links/[id]': { entity: 'share_link', table: shareLinks, param: 'id' },
	'/api/webhooks': { entity: 'webhook', table: webhooks },
	'/api/webhooks/[id]': { entity: 'webhook', table: webhooks, param: 'id' },
	'/api/plugins': { entity: 'plugin', table: runtimePlugins as unknown as Table },
	'/api/plugins/[id]': { entity: 'plugin', table: runtimePlugins as unknown as Table, param: 'id' },
	'/api/tokens': { entity: 'api_token', table: apiTokens },
	'/api/tokens/[id]': { entity: 'api_token', table: apiTokens, param: 'id' },
	'/api/settings': { entity: 'settings', table: brandSettings as unknown as Table, singleton: 1 },
	'/api/typofix': { entity: 'settings', table: brandSettings as unknown as Table, singleton: 1 },
};

const ACTION_ROUTES: Record<string, string> = {
	'/api/colors/reorder': 'colors.reordered',
	'/api/typography/fonts/[id]/styles/reorder': 'text_styles.reordered',
	'/api/assets/[id]/convert': 'asset.converted',
	'/api/assets/[id]/retry': 'asset.retried',
	'/api/users/[id]/magic-link': 'user.sign_in_link_sent',
	'/api/webhooks/[id]/test': 'webhook.tested',
	'/api/x/[plugin]/[...path]': 'plugin.request',
};

const MUTATING = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

async function loadRow(route: EntityRoute, id: string | number | null): Promise<Record<string, unknown> | null> {
	if (id === null || id === undefined || id === '') return null;
	const [row] = await db.select().from(route.table).where(eq(route.table.id, id as never)).limit(1);
	return (row as InferSelectModel<typeof route.table> | undefined) ?? null;
}

function createdId(data: unknown): string | null {
	if (!data || typeof data !== 'object') return null;
	const d = data as Record<string, unknown>;
	const nested = (d.item ?? d.created ?? null) as Record<string, unknown> | null;
	const id = d.id ?? nested?.id;
	return typeof id === 'string' || typeof id === 'number' ? String(id) : null;
}

async function blockLabel(row: Record<string, unknown> | null): Promise<string | null> {
	if (!row?.pageId) return row ? String(row.type ?? 'block') : null;
	const [page] = await db.select({ title: manualPages.title }).from(manualPages).where(eq(manualPages.id, String(row.pageId))).limit(1);
	return `${row.type} · ${page?.title ?? '?'}`;
}

/**
 * Wraps one API request: reads the row before, lets the request run and, if it
 * succeeded, reads the row after and records the difference.
 */
export async function auditApiChange(
	event: Pick<RequestEvent, 'request' | 'route' | 'params' | 'locals' | 'url'>,
	resolve: () => Response | Promise<Response>,
): Promise<Response> {
	const method = event.request.method.toUpperCase();
	const routeId = event.route.id ?? '';
	if (!MUTATING.has(method) || !routeId.startsWith('/api/')) return await resolve();

	const entityRoute = ENTITY_ROUTES[routeId];
	const action = ACTION_ROUTES[routeId];
	if (!entityRoute && !action) return await resolve();

	const params = event.params as Record<string, string | undefined>;
	const id = entityRoute ? (entityRoute.singleton ?? (entityRoute.param ? params[entityRoute.param] ?? null : null)) : null;
	const before = entityRoute && id !== null ? await loadRow(entityRoute, id).catch(() => null) : null;

	const response = await resolve();
	if (!response.ok) return response;

	const who = whoFrom(event.locals);
	try {
		if (!entityRoute) {
			const target = params.id ?? params.plugin ?? null;
			await recordAudit(who, {
				action,
				entityType: action.split('.')[0].replace(/s$/, ''),
				entityId: target,
				meta: routeId === '/api/x/[plugin]/[...path]' ? { method, path: event.url.pathname } : null,
			});
			return response;
		}
		const created = id === null;
		const afterId: string | number | null = created ? createdId(await response.clone().json().catch(() => null)) : id;
		const after = method === 'DELETE' ? null : await loadRow(entityRoute, afterId).catch(() => null);
		const row = after ?? before;
		const label = entityRoute.entity === 'block' ? await blockLabel(row) : entityRoute.entity === 'settings' ? null : rowLabel(row);
		const changes = diffRows(before, after);
		// A PATCH that changed nothing (or only bookkeeping) is not worth an entry
		if (method === 'PATCH' && !Object.keys(changes).length) return response;
		await recordAudit(who, {
			action: routeId === '/api/typofix' ? 'typofix.updated' : actionFor(entityRoute.entity, method, created),
			entityType: entityRoute.entity,
			entityId: afterId === null ? null : String(afterId),
			entityLabel: label,
			changes,
			meta: entityRoute.entity === 'block' && row?.pageId ? { pageId: row.pageId } : null,
		});
	} catch (e) {
		console.error('[audit] could not record', routeId, (e as Error).message);
	}
	return response;
}

// ── Sign-ins ────────────────────────────────────────────────────────────────

type SignInUser = { id: string; name: string | null; email: string; role: string };

export function auditSignIn(user: SignInUser, method: 'password' | 'magic_link' | 'password_reset' | 'setup', ip: string) {
	return recordAudit({ user, via: 'admin' }, {
		action: 'auth.signed_in', entityType: 'user', entityId: user.id, entityLabel: user.email, meta: { method }, ip,
	});
}

/** A failed sign-in. The e-mail as typed is kept so attacks on an account show up. */
export function auditSignInFailed(email: string, ip: string, reason: 'wrong_password' | 'unknown_account' | 'expired_link' | 'rate_limited') {
	return recordAudit({ user: null, via: 'public' }, {
		action: 'auth.sign_in_failed', entityType: 'user', entityLabel: email.slice(0, 200), meta: { reason }, ip,
	});
}
