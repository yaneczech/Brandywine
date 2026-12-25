import { describe, expect, it } from 'vitest';
import logoSpec from '../../src/lib/blocks/logo_spec';
import code from '../../src/lib/blocks/code';

const helpers = { str: (v: unknown) => (typeof v === 'string' ? v : ''), abs: (v: string) => v } as never;

describe('logo_spec export', () => {
	it('lists only the sizes that are set', () => {
		expect(logoSpec.toMarkdown!({ minSizeMm: 12 }, helpers)).toBe('Minimum size: 12 mm');
		expect(logoSpec.toMarkdown!({ minSizePx: 24, minSizeMm: 10 }, helpers)).toBe('Minimum size: 24 px / 10 mm');
		expect(logoSpec.toMarkdown!({ minSizePx: null, minSizeMm: null }, helpers)).toBe('');
	});
});

describe('code export', () => {
	it('leaves out a block without code', () => {
		expect(code.toMarkdown!({ language: 'css' }, helpers)).toBe('');
	});
});
