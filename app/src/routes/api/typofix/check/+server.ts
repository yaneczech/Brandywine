/**
 * GET → { status } of checking for the manual language, so the editor shows
 * its Typography button only when there is something to check.
 * POST { html } → Typofix suggestions for editor content in the manual language.
 * Read-only: nothing is saved or changed; the editor applies only what the
 * user confirms.
 */
import { error, json } from '@sveltejs/kit';
import { eq } from 'drizzle-orm';
import type { RequestHandler } from './$types';
import { db } from '$db';
import { brandSettings } from '$db/schema';
import { canEdit } from '$server/permissions';
import { loadTypofixContext, suggestForHtml } from '$server/typofix';

const MAX_HTML = 200_000;

export const GET: RequestHandler = async ({ locals }) => {
	if (!locals.user || !canEdit(locals.user.role)) error(403, 'Forbidden');
	const [settings] = await db.select().from(brandSettings).where(eq(brandSettings.id, 1));
	const ctx = await loadTypofixContext(settings);
	return json({ status: ctx.status }, { headers: { 'Cache-Control': 'no-store' } });
};

export const POST: RequestHandler = async ({ locals, request }) => {
	if (!locals.user || !canEdit(locals.user.role)) error(403, 'Forbidden');
	const body = await request.json().catch(() => null) as { html?: unknown } | null;
	if (!body || typeof body.html !== 'string' || body.html.length > MAX_HTML) error(400, 'Invalid content');
	const [settings] = await db.select().from(brandSettings).where(eq(brandSettings.id, 1));
	const ctx = await loadTypofixContext(settings);
	return json({
		language: ctx.language,
		status: ctx.status,
		variant: ctx.variant,
		suggestions: suggestForHtml(body.html, ctx),
	}, { headers: { 'Cache-Control': 'no-store' } });
};
