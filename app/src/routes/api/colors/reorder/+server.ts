import { canEdit } from '$server/permissions';
import type { RequestHandler } from './$types';
import { json, error } from '@sveltejs/kit';
import { db } from '$db';
import { colors } from '$db/schema';
import { eq, inArray, isNull } from 'drizzle-orm';
import { idList, orderChanges, planReorder, type ReorderFailure } from '$server/ordering';

/**
 * Body: { ids: string[], expected?: string[] } — the colours of one palette
 * group (or the unassigned group) in their new order, plus the order the
 * client saw. The group is locked and rewritten in one transaction, so after
 * any failure it keeps either the whole old or the whole new order (K5).
 * A stale `expected` or a vanished colour answers 409.
 */
export const POST: RequestHandler = async ({ request, locals }) => {
	if (!locals.user || !canEdit(locals.user.role)) error(403, 'Forbidden');
	const body = await request.json().catch(() => null);
	const ids = idList(body?.ids);
	if (!ids) error(400, 'ids must be a non-empty array of IDs');

	const result = await db.transaction(async (tx): Promise<{ ok: true; order: string[] } | ReorderFailure> => {
		const listed = await tx.select({ paletteId: colors.paletteId }).from(colors).where(inArray(colors.id, ids));
		const groups = new Set(listed.map((r) => r.paletteId ?? null));
		if (groups.size > 1) {
			return { ok: false, status: 400, code: 'invalid', message: 'ids must belong to one palette' };
		}
		const paletteId = listed[0]?.paletteId ?? null;
		const current = await tx
			.select({ id: colors.id, order: colors.order })
			.from(colors)
			.where(paletteId === null ? isNull(colors.paletteId) : eq(colors.paletteId, paletteId))
			.for('update');

		const plan = planReorder({ ids, expected: body?.expected }, current);
		if (!plan.ok) return plan;
		for (const change of orderChanges(plan.order, current)) {
			await tx.update(colors).set({ order: change.order }).where(eq(colors.id, change.id));
		}
		return plan;
	});

	if (!result.ok) return json({ code: result.code, message: result.message }, { status: result.status });
	return json({ ok: true, order: result.order });
};
