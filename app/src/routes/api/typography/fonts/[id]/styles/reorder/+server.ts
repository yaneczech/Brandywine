import { canEdit } from '$server/permissions';
import type { RequestHandler } from './$types';
import { json, error } from '@sveltejs/kit';
import { db } from '$db';
import { typographyStyles } from '$db/schema';
import { eq } from 'drizzle-orm';
import { orderChanges, planReorder, type ReorderFailure } from '$server/ordering';

/**
 * POST /api/typography/fonts/[id]/styles/reorder
 * Body: { ids: string[], expected?: string[] } — styles of this font in their
 * new order (may be one theme only; other styles keep their slots), plus the
 * order the client saw. All styles of the font are locked and rewritten in one
 * transaction, so a failure never leaves a half-applied order (K5).
 */
export const POST: RequestHandler = async ({ params, request, locals }) => {
	if (!locals.user || !canEdit(locals.user.role)) error(403, 'Forbidden');
	const body = await request.json().catch(() => null);

	const result = await db.transaction(async (tx): Promise<{ ok: true; order: string[] } | ReorderFailure> => {
		const current = await tx
			.select({ id: typographyStyles.id, order: typographyStyles.order })
			.from(typographyStyles)
			.where(eq(typographyStyles.fontId, params.id))
			.for('update');

		const plan = planReorder({ ids: body?.ids, expected: body?.expected }, current);
		if (!plan.ok) return plan;
		for (const change of orderChanges(plan.order, current)) {
			await tx.update(typographyStyles).set({ order: change.order }).where(eq(typographyStyles.id, change.id));
		}
		return plan;
	});

	if (!result.ok) return json({ code: result.code, message: result.message }, { status: result.status });
	return json({ ok: true, order: result.order });
};
