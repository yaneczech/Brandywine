import { describe, expect, it } from 'vitest';
import { fontFaces } from '../../src/lib/manual/font-faces';

const file = (originalName: string) => ({ originalName, storagePath: `fonts/${originalName}`, format: 'woff2', isVariable: false, axes: [] });
const rules = (css: string) => css.split('\n').map((r) => [/fonts\/([^']+)/.exec(r)?.[1], /font-weight: ([^;]+)/.exec(r)?.[1], /font-style: ([^;]+)/.exec(r)?.[1]]);

describe('fontFaces', () => {
	it('gives every static file its own weight and style', () => {
		const font = { name: 'Brand', weights: [400, 700], isVariable: false, variableAxes: [] };
		expect(rules(fontFaces(font, [file('Brand-Regular.woff2'), file('Brand-Bold.woff2'), file('Brand-BoldItalic.woff2')]))).toEqual([
			['Brand-Regular.woff2', '400', 'normal'],
			['Brand-Bold.woff2', '700', 'normal'],
			['Brand-BoldItalic.woff2', '700', 'italic'],
		]);
	});

	it('uses the weight range entered for a variable typeface', () => {
		const font = { name: 'Brand', weights: [400], isVariable: true, variableAxes: [{ tag: 'wght', min: 100, max: 900 }] };
		expect(rules(fontFaces(font, [file('brand.woff2')]))).toEqual([['brand.woff2', '100 900', 'normal']]);
	});
});
