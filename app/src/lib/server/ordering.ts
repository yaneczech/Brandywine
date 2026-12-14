/**
 * Whole-list reordering (audit A04/A06, acceptance K5).
 *
 * A client sends the IDs it wants in their new order, optionally with the
 * order it saw before the change (`expected`). The server locks the group,
 * reads its current order and calls `planReorder`, then writes the complete
 * result in the same transaction — so after any failure the stored order is
 * either entirely the old one or entirely the new one.
 *
 * `ids` may be a subset of the group (a filtered view such as one theme of a
 * font's styles). The listed rows are rearranged among the slots they already
 * occupy; every other row keeps its position.
 *
 * Pure and database-free so it can be unit-tested directly.
 */

export type OrderRow = { id: string; order: number };

export type ReorderFailure = {
	ok: false;
	status: 400 | 409;
	code: 'invalid' | 'set_conflict' | 'order_conflict';
	message: string;
};
export type ReorderPlan = { ok: true; order: string[] } | ReorderFailure;

const MAX_IDS = 10_000;

/** A non-empty list of non-empty string IDs, or null */
export function idList(value: unknown): string[] | null {
	if (!Array.isArray(value) || value.length === 0 || value.length > MAX_IDS) return null;
	if (!value.every((id) => typeof id === 'string' && id.length > 0 && id.length <= 200)) return null;
	return value as string[];
}

/** Current rows in their stored order; ties fall back to ID for a stable result */
export function sortRows(rows: readonly OrderRow[]): OrderRow[] {
	return [...rows].sort((a, b) => a.order - b.order || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

function invalid(message: string): ReorderFailure {
	return { ok: false, status: 400, code: 'invalid', message };
}

export function planReorder(input: { ids: unknown; expected?: unknown }, current: readonly OrderRow[]): ReorderPlan {
	const ids = idList(input.ids);
	if (!ids) return invalid('ids must be a non-empty array of IDs');
	if (new Set(ids).size !== ids.length) return invalid('ids must not repeat');

	const rank = new Map(current.map((r) => [r.id, r.order]));
	if (ids.some((id) => !rank.has(id))) {
		return { ok: false, status: 409, code: 'set_conflict', message: 'Some items were moved or deleted elsewhere. Reload and try again.' };
	}

	if (input.expected !== undefined) {
		const expected = idList(input.expected);
		if (!expected) return invalid('expected must be a non-empty array of IDs');
		const listed = new Set(ids);
		if (expected.length !== ids.length || !expected.every((id) => listed.has(id))) {
			return invalid('expected must list the same IDs as ids');
		}
		// The order the client saw must still be the stored one (ties allowed)
		for (let i = 1; i < expected.length; i++) {
			if (rank.get(expected[i - 1])! > rank.get(expected[i])!) {
				return { ok: false, status: 409, code: 'order_conflict', message: 'The order was changed elsewhere. Reload and try again.' };
			}
		}
	}

	const listed = new Set(ids);
	let next = 0;
	const order = sortRows(current).map((r) => (listed.has(r.id) ? ids[next++] : r.id));
	return { ok: true, order };
}

/**
 * Rows whose stored order differs from their slot in `order`. `slot` maps a
 * position to the stored value (colors and styles use 0, 1, 2…; manual blocks
 * use 10, 20, 30…).
 */
export function orderChanges(
	order: readonly string[],
	current: readonly OrderRow[],
	slot: (index: number) => number = (i) => i,
): { id: string; order: number }[] {
	const stored = new Map(current.map((r) => [r.id, r.order]));
	return order.flatMap((id, i) => (stored.get(id) === slot(i) ? [] : [{ id, order: slot(i) }]));
}

/** Manual blocks keep gaps of ten between neighbours */
export const blockSlot = (i: number) => (i + 1) * 10;

/**
 * Full new order after moving `id` directly before or after `target`, or null
 * when either is missing from the group.
 */
export function moveOrder(
	current: readonly OrderRow[],
	id: string,
	place: { beforeId?: string; afterId?: string },
): string[] | null {
	const target = place.beforeId ?? place.afterId;
	if (!target || target === id) return null;
	const ids = sortRows(current).map((r) => r.id);
	if (!ids.includes(id)) return null;
	const rest = ids.filter((x) => x !== id);
	const at = rest.indexOf(target);
	if (at === -1) return null;
	rest.splice(place.beforeId ? at : at + 1, 0, id);
	return rest;
}

/**
 * Version a block edit was based on. Returns null unless it is a positive
 * safe integer (strings from form posts are not accepted).
 */
export function expectedVersion(value: unknown): number | null {
	return typeof value === 'number' && Number.isSafeInteger(value) && value > 0 ? value : null;
}
