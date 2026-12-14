import { canEdit } from '$server/permissions';
/**
 * GET  /api/manual/pages/[id]/blocks  — list blocks for a page (ordered)
 * POST /api/manual/pages/[id]/blocks  — add a new block
 */
import type { RequestHandler } from './$types';
import { json, error } from '@sveltejs/kit';
import { db } from '$db';
import { manualPages, manualBlocks } from '$db/schema';
import { eq, asc } from 'drizzle-orm';
import { blockSlot, orderChanges, sortRows } from '$server/ordering';
import { isBlockType } from '$lib/blocks';
import { createId } from '$lib/db/id';
import { emit } from '$server/events';

// ── GET ────────────────────────────────────────────────────────────────────────
export const GET: RequestHandler = async ({ params, locals }) => {
	if (!locals.user) error(401, 'Unauthorized');
	if (!canEdit(locals.user.role)) error(403, 'Forbidden');

	const blocks = await db
		.select()
		.from(manualBlocks)
		.where(eq(manualBlocks.pageId, params.id))
		.orderBy(asc(manualBlocks.sortOrder));

	return json(blocks);
};

// ── POST ───────────────────────────────────────────────────────────────────────
export const POST: RequestHandler = async ({ params, locals, request }) => {
	if (!locals.user) error(401, 'Unauthorized');
	if (!canEdit(locals.user.role)) error(403, 'Forbidden');

	// Verify page exists
	const [page] = await db.select({ id: manualPages.id }).from(manualPages).where(eq(manualPages.id, params.id));
	if (!page) error(404, 'Page not found');

	const body = await request.json() as {
		type: string;
		config?: Record<string, unknown>;
		anchor?: string;
		afterId?: string; // insert after this block id
	};

	if (!body.type) error(400, 'type is required');
	if (!isBlockType(body.type)) {
		error(400, `Unknown block type: ${body.type}`);
	}

	// Insert and renumber the whole page in one transaction (audit A04, K5):
	// a failure leaves the previous order untouched.
	const fresh = await db.transaction(async (tx) => {
		const rows = await tx
			.select({ id: manualBlocks.id, order: manualBlocks.sortOrder })
			.from(manualBlocks)
			.where(eq(manualBlocks.pageId, params.id))
			.for('update');
		const ids = sortRows(rows).map((r) => r.id);
		const id = createId();
		const at = body.afterId ? ids.indexOf(body.afterId) : -1;
		if (at === -1) ids.push(id);
		else ids.splice(at + 1, 0, id);

		await tx.insert(manualBlocks).values({
			id,
			pageId: params.id,
			type: body.type,
			config: body.config ?? {},
			anchor: body.anchor ?? null,
			sortOrder: blockSlot(ids.indexOf(id)),
		});
		for (const change of orderChanges(ids, rows, blockSlot)) {
			if (change.id === id) continue;
			await tx.update(manualBlocks).set({ sortOrder: change.order }).where(eq(manualBlocks.id, change.id));
		}
		const [created] = await tx.select().from(manualBlocks).where(eq(manualBlocks.id, id));
		return created;
	});

	emit('block.saved', { block: { id: fresh.id, pageId: fresh.pageId, type: fresh.type }, created: true, userId: locals.user.id });
	return json(fresh, { status: 201 });
};
