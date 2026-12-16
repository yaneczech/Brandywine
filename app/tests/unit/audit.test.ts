import { describe, expect, it } from 'vitest';
import { actionFor, compact, diffRows, MAX_VALUE_CHARS, REDACTED, retentionDays, rowLabel } from '../../src/lib/server/audit-core';

describe('activity log', () => {
	it('records only the fields that changed, with before and after', () => {
		const before = { id: 'c1', name: 'Moss', hex: '#8da77b', order: 1, updatedAt: new Date('2026-12-01') };
		const after = { id: 'c1', name: 'Moss green', hex: '#8da77b', order: 1, updatedAt: new Date('2026-12-16') };
		expect(diffRows(before, after)).toEqual({ name: { from: 'Moss', to: 'Moss green' } });
	});

	it('records every field of a created or deleted row', () => {
		expect(diffRows(null, { id: 'p1', title: 'Logo' })).toEqual({ id: { from: null, to: 'p1' }, title: { from: null, to: 'Logo' } });
		expect(diffRows({ id: 'p1', title: 'Logo' }, null)).toEqual({ id: { from: 'p1', to: null }, title: { from: 'Logo', to: null } });
	});

	it('looks one level into JSON such as a block config', () => {
		const before = { config: { heading: 'Tone', items: [{ type: 'do', text: 'A' }] } };
		const after = { config: { heading: 'Tone', items: [{ type: 'do', text: 'B' }] } };
		expect(diffRows(before, after)).toEqual({
			'config.items': { from: [{ type: 'do', text: 'A' }], to: [{ type: 'do', text: 'B' }] },
		});
	});

	it('never stores passwords, tokens or secrets, only that they changed', () => {
		const changes = diffRows(
			{ passwordHash: '$2a$old', accessPassword: null, tokenHash: 'abc', secret: 's1', name: 'A' },
			{ passwordHash: '$2a$new', accessPassword: '$2a$x', tokenHash: 'abc', secret: 's2', name: 'A' },
		);
		expect(changes).toEqual({
			passwordHash: { from: REDACTED, to: REDACTED },
			accessPassword: { from: null, to: REDACTED },
			secret: { from: REDACTED, to: REDACTED },
		});
		expect(JSON.stringify(changes)).not.toMatch(/\$2a|s1|s2/);
	});

	it('ignores bookkeeping fields and cuts long values', () => {
		expect(diffRows({ version: 1, updatedAt: 'a', lastUsedAt: null }, { version: 2, updatedAt: 'b', lastUsedAt: 'c' })).toEqual({});
		const long = 'x'.repeat(MAX_VALUE_CHARS + 50);
		expect(String(compact(long)).length).toBe(MAX_VALUE_CHARS + 1);
		expect(compact(new Date('2026-12-16T10:00:00Z'))).toBe('2026-12-16T10:00:00.000Z');
	});

	it('names rows and actions', () => {
		expect(rowLabel({ title: 'Logo', name: 'x' })).toBe('Logo');
		expect(rowLabel({ email: 'a@b.cz' })).toBe('a@b.cz');
		expect(rowLabel(null)).toBeNull();
		expect(actionFor('color', 'POST', true)).toBe('color.created');
		expect(actionFor('color', 'PATCH', false)).toBe('color.updated');
		expect(actionFor('color', 'DELETE', false)).toBe('color.deleted');
	});

	it('keeps entries 365 days unless configured; 0 keeps them for ever', () => {
		expect(retentionDays(undefined)).toBe(365);
		expect(retentionDays('')).toBe(365);
		expect(retentionDays('90')).toBe(90);
		expect(retentionDays('0')).toBe(0);
		expect(retentionDays('soon')).toBe(365);
	});
});
