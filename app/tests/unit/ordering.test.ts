/**
 * K5 · pure reorder planning and block version parsing ($server/ordering).
 */
import { describe, expect, it } from 'vitest';
import {
	blockSlot, expectedVersion, idList, moveOrder, orderChanges, planReorder, sortRows,
} from '../../src/lib/server/ordering';

const rows = [
	{ id: 'c', order: 2 },
	{ id: 'a', order: 0 },
	{ id: 'b', order: 1 },
	{ id: 'd', order: 3 },
];

describe('planReorder', () => {
	it('returns the complete new order of the group', () => {
		expect(planReorder({ ids: ['c', 'a', 'b', 'd'] }, rows)).toEqual({ ok: true, order: ['c', 'a', 'b', 'd'] });
	});

	it('rearranges a subset among its own slots and leaves the rest in place', () => {
		// b and d swap; a and c stay where they are
		expect(planReorder({ ids: ['d', 'b'], expected: ['b', 'd'] }, rows)).toEqual({ ok: true, order: ['a', 'd', 'c', 'b'] });
	});

	it('accepts the order the client saw when it is still stored', () => {
		expect(planReorder({ ids: ['b', 'a', 'c', 'd'], expected: ['a', 'b', 'c', 'd'] }, rows)).toMatchObject({ ok: true });
	});

	it('rejects a stale expected order with 409 order_conflict', () => {
		expect(planReorder({ ids: ['a', 'b', 'c', 'd'], expected: ['b', 'a', 'c', 'd'] }, rows))
			.toMatchObject({ ok: false, status: 409, code: 'order_conflict' });
	});

	it('rejects IDs that are no longer in the group with 409 set_conflict', () => {
		expect(planReorder({ ids: ['a', 'gone'] }, rows)).toMatchObject({ ok: false, status: 409, code: 'set_conflict' });
	});

	it.each([
		[{ ids: [] }],
		[{ ids: 'a' }],
		[{ ids: ['a', 'a'] }],
		[{ ids: ['a', 1] }],
		[{ ids: ['a', 'b'], expected: ['a'] }],
		[{ ids: ['a', 'b'], expected: ['a', 'c'] }],
		[{ ids: ['a', 'b'], expected: 'a,b' }],
	])('rejects malformed input %j with 400', (input) => {
		expect(planReorder(input, rows)).toMatchObject({ ok: false, status: 400, code: 'invalid' });
	});

	it('tolerates tied stored orders and resolves them by ID', () => {
		const tied = [{ id: 'y', order: 0 }, { id: 'x', order: 0 }];
		expect(sortRows(tied).map((r) => r.id)).toEqual(['x', 'y']);
		expect(planReorder({ ids: ['y', 'x'], expected: ['y', 'x'] }, tied)).toEqual({ ok: true, order: ['y', 'x'] });
	});
});

describe('orderChanges', () => {
	it('writes only rows whose slot changed and normalises the rest', () => {
		expect(orderChanges(['a', 'c', 'b', 'd'], rows)).toEqual([{ id: 'c', order: 1 }, { id: 'b', order: 2 }]);
	});

	it('uses the block slot spacing of ten', () => {
		const blocks = [{ id: 'a', order: 10 }, { id: 'b', order: 20 }, { id: 'c', order: 25 }];
		expect(orderChanges(['a', 'b', 'c'], blocks, blockSlot)).toEqual([{ id: 'c', order: 30 }]);
	});

	it('produces a gap-free result that matches the planned order', () => {
		const plan = planReorder({ ids: ['d', 'c', 'b', 'a'] }, rows);
		if (!plan.ok) throw new Error('plan failed');
		const stored = new Map(rows.map((r) => [r.id, r.order]));
		for (const c of orderChanges(plan.order, rows)) stored.set(c.id, c.order);
		expect(sortRows([...stored].map(([id, order]) => ({ id, order }))).map((r) => r.id)).toEqual(['d', 'c', 'b', 'a']);
	});
});

describe('moveOrder', () => {
	const page = [{ id: 'a', order: 10 }, { id: 'b', order: 20 }, { id: 'c', order: 30 }];

	it('moves a block before or after another one', () => {
		expect(moveOrder(page, 'c', { beforeId: 'a' })).toEqual(['c', 'a', 'b']);
		expect(moveOrder(page, 'a', { afterId: 'b' })).toEqual(['b', 'a', 'c']);
		expect(moveOrder(page, 'a', { afterId: 'c' })).toEqual(['b', 'c', 'a']);
	});

	it('returns null for a missing, foreign or self target', () => {
		expect(moveOrder(page, 'a', {})).toBeNull();
		expect(moveOrder(page, 'a', { beforeId: 'a' })).toBeNull();
		expect(moveOrder(page, 'a', { beforeId: 'elsewhere' })).toBeNull();
		expect(moveOrder(page, 'elsewhere', { beforeId: 'a' })).toBeNull();
	});
});

describe('expectedVersion / idList', () => {
	it('accepts positive safe integers only', () => {
		expect(expectedVersion(3)).toBe(3);
		for (const bad of [0, -1, 1.5, '3', null, undefined, Number.MAX_SAFE_INTEGER + 1]) {
			expect(expectedVersion(bad)).toBeNull();
		}
	});

	it('accepts non-empty string ID lists only', () => {
		expect(idList(['a'])).toEqual(['a']);
		expect(idList([''])).toBeNull();
		expect(idList({})).toBeNull();
	});
});
