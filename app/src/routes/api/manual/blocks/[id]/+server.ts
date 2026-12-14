import { canEdit } from '$server/permissions';
/**
 * PATCH  /api/manual/blocks/[id]  — update config / anchor / enabled / move (sortOrder)
 * DELETE /api/manual/blocks/[id]  — remove block
 *
 * Content changes (config, anchor, enabled) carry the `version` they were based
 * on (audit A04, acceptance K5). A stale version gets 409 with the stored block
 * in `current`, so a second tab never silently overwrites the first one and the
 * client still holds its own draft. Moves rewrite the page's whole order in one
 * transaction: after a failure the page has either the old or the new order.
 */
import type { RequestHandler } from './$types';
import { json, error } from '@sveltejs/kit';
import { db } from '$db';
import { manualBlocks } from '$db/schema';
import { eq, and, sql } from 'drizzle-orm';
import { emit } from '$server/events';
import { blockSlot, expectedVersion, moveOrder, orderChanges } from '$server/ordering';

type Body = Partial<{
	config: Record<string, unknown>;
	anchor: string | null;
	enabled: boolean;
	sortOrder: number;
	version: number;
	// Reorder helpers
	beforeId: string;
	afterId: string;
}>;

const isPlainObject = (v: unknown): v is Record<string, unknown> =>
	typeof v === 'object' && v !== null && !Array.isArray(v);

// ── PATCH ──────────────────────────────────────────────────────────────────────
export const PATCH: RequestHandler = async ({ params, locals, request }) => {
	if (!locals.user) error(401, 'Unauthorized');
	if (!canEdit(locals.user.role)) error(403, 'Forbidden');

	const body = (await request.json().catch(() => null)) as Body | null;
	if (!isPlainObject(body)) error(400, 'JSON object expected');

	const updates: Partial<Pick<typeof manualBlocks.$inferInsert, 'config' | 'anchor' | 'enabled'>> = {};
	if (body.config !== undefined) {
		if (!isPlainObject(body.config)) error(400, 'config must be an object');
		updates.config = body.config;
	}
	if ('anchor' in body) {
		if (body.anchor != null && typeof body.anchor !== 'string') error(400, 'anchor must be a string or null');
		updates.anchor = body.anchor ?? null;
	}
	if (body.enabled !== undefined) {
		if (typeof body.enabled !== 'boolean') error(400, 'enabled must be a boolean');
		updates.enabled = body.enabled;
	}
	const contentChange = Object.keys(updates).length > 0;
	const move = body.beforeId || body.afterId
		? { beforeId: body.beforeId || undefined, afterId: body.beforeId ? undefined : body.afterId || undefined }
		: null;
	if (!move && body.sortOrder !== undefined && !Number.isSafeInteger(body.sortOrder)) error(400, 'sortOrder must be an integer');

	const version = contentChange ? expectedVersion(body.version) : null;
	if (contentChange && version === null) {
		return json(
			{ code: 'version_required', message: 'Send the block version this change is based on.' },
			{ status: 428 },
		);
	}

	type Outcome =
		| { kind: 'missing' }
		| { kind: 'conflict'; current: typeof manualBlocks.$inferSelect }
		| { kind: 'bad_target' }
		| { kind: 'ok'; block: typeof manualBlocks.$inferSelect };

	const outcome = await db.transaction(async (tx): Promise<Outcome> => {
		const [existing] = await tx.select().from(manualBlocks).where(eq(manualBlocks.id, params.id)).for('update');
		if (!existing) return { kind: 'missing' };

		let block = existing;
		if (contentChange) {
			const [updated] = await tx
				.update(manualBlocks)
				.set({ ...updates, version: sql`${manualBlocks.version} + 1`, updatedAt: new Date() })
				.where(and(eq(manualBlocks.id, params.id), eq(manualBlocks.version, version!)))
				.returning();
			if (!updated) return { kind: 'conflict', current: existing };
			block = updated;
		}

		if (move) {
			// Lock the whole page so concurrent moves serialise
			const rows = await tx
				.select({ id: manualBlocks.id, order: manualBlocks.sortOrder })
				.from(manualBlocks)
				.where(eq(manualBlocks.pageId, existing.pageId))
				.for('update');
			const order = moveOrder(rows, params.id, move);
			if (!order) throw new BadTarget();
			for (const change of orderChanges(order, rows, blockSlot)) {
				await tx.update(manualBlocks).set({ sortOrder: change.order }).where(eq(manualBlocks.id, change.id));
			}
			[block] = await tx.select().from(manualBlocks).where(eq(manualBlocks.id, params.id));
		} else if (body.sortOrder !== undefined) {
			[block] = await tx
				.update(manualBlocks)
				.set({ sortOrder: body.sortOrder })
				.where(eq(manualBlocks.id, params.id))
				.returning();
		}

		return { kind: 'ok', block };
	}).catch((e) => {
		// Rolled back: any content change made before the failed move is undone too
		if (e instanceof BadTarget) return { kind: 'bad_target' } as const;
		throw e;
	});

	if (outcome.kind === 'missing') error(404, 'Block not found');
	if (outcome.kind === 'bad_target') error(400, 'beforeId/afterId must be another block on the same page');
	if (outcome.kind === 'conflict') {
		return json(
			{
				code: 'version_conflict',
				message: 'This block was changed elsewhere. Your version was not saved.',
				current: outcome.current,
			},
			{ status: 409 },
		);
	}

	const updated = outcome.block;
	emit('block.saved', { block: { id: updated.id, pageId: updated.pageId, type: updated.type }, created: false, userId: locals.user.id });
	return json(updated);
};

class BadTarget extends Error {}

// ── DELETE ─────────────────────────────────────────────────────────────────────
export const DELETE: RequestHandler = async ({ params, locals }) => {
	if (!locals.user) error(401, 'Unauthorized');
	if (!canEdit(locals.user.role)) error(403, 'Forbidden');

	const existing = await db.transaction(async (tx) => {
		const [row] = await tx.select({ id: manualBlocks.id, pageId: manualBlocks.pageId, type: manualBlocks.type })
			.from(manualBlocks).where(eq(manualBlocks.id, params.id)).for('update');
		if (!row) return null;
		await tx.delete(manualBlocks).where(eq(manualBlocks.id, params.id));
		await renumberBlocks(tx, row.pageId);
		return row;
	});
	if (!existing) error(404, 'Block not found');

	emit('block.deleted', { block: existing, userId: locals.user.id });
	return new Response(null, { status: 204 });
};

// ── helpers ────────────────────────────────────────────────────────────────────
type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

async function renumberBlocks(tx: Tx, pageId: string): Promise<void> {
	// Single query using a numbered CTE instead of N individual UPDATEs
	await tx.execute(sql`
		WITH ranked AS (
			SELECT id, (ROW_NUMBER() OVER (ORDER BY sort_order, id)) * 10 AS new_order
			FROM manual_blocks
			WHERE page_id = ${pageId}
		)
		UPDATE manual_blocks mb
		SET sort_order = r.new_order
		FROM ranked r
		WHERE mb.id = r.id AND mb.sort_order IS DISTINCT FROM r.new_order
	`);
}
