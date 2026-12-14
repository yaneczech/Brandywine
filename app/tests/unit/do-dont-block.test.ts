import { describe, expect, it } from 'vitest';
import { getBlockDefinition } from '../../src/lib/blocks';
import { imageAltText, normalizeItem, normalizeItems, safeBackground, usageState } from '../../src/lib/blocks/do_dont/model';

const abs = (url: string) => (/^https?:/.test(url) ? url : `https://brand.test${url.startsWith('/') ? '' : '/uploads/'}${url}`);
const md = (items: unknown) =>
	getBlockDefinition('do_dont')!.toMarkdown!({ items }, {
		blockId: 'b1', origin: 'https://brand.test', abs,
		str: (v: unknown) => (typeof v === 'string' ? v : ''),
		arr: <T>(v: unknown) => (Array.isArray(v) ? (v as T[]) : []),
	} as never);

describe('do_dont model', () => {
	it('keeps legacy do/dont records unchanged', () => {
		expect(normalizeItem({ type: 'do', text: 'Use the logo' })).toEqual({ type: 'do', text: 'Use the logo' });
		expect(normalizeItem({ type: 'dont', text: 'Stretch', imageUrl: '/uploads/a.svg', imageBg: '#112233' }))
			.toEqual({ type: 'dont', text: 'Stretch', imageUrl: '/uploads/a.svg', imageBg: '#112233' });
	});

	it('treats unknown types as do and tolerates junk', () => {
		expect(usageState('whatever')).toBe('do');
		expect(usageState('conditional')).toBe('conditional');
		expect(normalizeItems(null)).toEqual([]);
		expect(normalizeItem(null)).toEqual({ type: 'do', text: '' });
	});

	it('accepts only plain hex backgrounds', () => {
		expect(safeBackground('#0a1B2c')).toBe('#0a1B2c');
		expect(safeBackground('red;background:url(x)')).toBe('');
		expect(safeBackground('url(javascript:x)')).toBe('');
		expect(normalizeItem({ type: 'do', text: 'x', imageUrl: 'a.png', imageBg: 'expression(1)' }).imageBg).toBeUndefined();
	});

	it('uses the rule as alt text only for legacy items; empty alt stays decorative', () => {
		expect(imageAltText(normalizeItem({ type: 'do', text: 'Rule', imageUrl: 'a.png' }))).toBe('Rule');
		expect(imageAltText(normalizeItem({ type: 'do', text: 'Rule', imageUrl: 'a.png', imageAlt: 'Logo on dark' }))).toBe('Logo on dark');
		expect(imageAltText(normalizeItem({ type: 'do', text: 'Rule', imageUrl: 'a.png', imageAlt: '' }))).toBe('');
	});

	it('drops image fields when there is no image', () => {
		expect(normalizeItem({ type: 'do', text: 'x', imageAlt: 'a', imageBg: '#fff' })).toEqual({ type: 'do', text: 'x' });
	});
});

describe('do_dont Markdown (export and MCP share toMarkdown)', () => {
	it('keeps the legacy one-line form for plain items', () => {
		expect(md([{ type: 'do', text: 'Keep clear space' }, { type: 'dont', text: 'Stretch the logo' }]))
			.toBe("- ✅ Do: Keep clear space\n- ❌ Don't: Stretch the logo");
	});

	it('writes state, rule, context, image and approved alternative', () => {
		const out = md([{
			type: 'conditional', text: 'Use the white logo', context: 'Only on dark photos',
			imageUrl: '/uploads/white.svg', imageAlt: 'White logo on a dark photo',
			alternativeLabel: 'Primary logo', alternativeUrl: '/uploads/primary.svg',
		}]);
		expect(out).toContain('⚠️ Only under this condition: Use the white logo');
		expect(out).toContain('Context: Only on dark photos');
		expect(out).toContain('![White logo on a dark photo](https://brand.test/uploads/white.svg)');
		expect(out).toContain('Approved alternative: [Primary logo](https://brand.test/uploads/primary.svg)');
	});

	it('supports standalone negative and positive examples, without image', () => {
		expect(md([{ type: 'dont', text: 'Do not recolor' }])).toBe("- ❌ Don't: Do not recolor");
		expect(md([{ type: 'do', text: 'Use the symbol alone', alternativeLabel: 'Symbol' }])).toContain('Approved alternative: Symbol');
	});

	it('never turns the example image into a download link', () => {
		const out = md([{ type: 'dont', text: 'Stretch', imageUrl: '/uploads/bad.svg' }]);
		expect(out).toContain('![Stretch](https://brand.test/uploads/bad.svg)');
		expect(out).not.toMatch(/(?<!!)\[[^\]]*\]\(https:\/\/brand\.test\/uploads\/bad\.svg\)/);
	});

	it('returns empty text for no items', () => {
		expect(md(undefined)).toBe('');
	});
});
