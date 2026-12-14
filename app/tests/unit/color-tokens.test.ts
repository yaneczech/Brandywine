/**
 * K6: "Dark Blue" and "dark-blue" export as two values, keys survive a palette
 * rename, and CMYK that was not entered is labelled as derived.
 */
import { describe, expect, it } from 'vitest';
import {
	buildColorTokens, cssVariables, designTokensJson, formatCmyk, labelledCmyk, scssVariables, tokenSlug,
} from '../../src/lib/utils/color-tokens';

const palettes = [{ id: 'p1', name: 'Primary' }];
const colors = [
	{ id: 'c1', name: 'Dark Blue', hex: '#003366', paletteId: 'p1', cmyk: { c: 100, m: 60, y: 0, k: 55 } },
	{ id: 'c2', name: 'dark-blue', hex: '#002244', paletteId: 'p1', cmyk: { c: 100, m: 70, y: 20, k: 50 } },
	{ id: 'c3', name: 'Bez CMYK', hex: '#ff8800', paletteId: null, cmyk: null },
];

describe('colour token keys', () => {
	it('keeps colliding names as separate values with id-based keys', () => {
		const tokens = buildColorTokens(colors, palettes);
		expect(tokens.map((t) => t.key)).toEqual(['dark-blue-c1', 'dark-blue-c2', 'bez-cmyk']);
		const json = designTokensJson(tokens).color as Record<string, { $value: string }>;
		expect(json['dark-blue-c1'].$value).toBe('#003366');
		expect(json['dark-blue-c2'].$value).toBe('#002244');
	});

	it('does not depend on row order', () => {
		const forward = buildColorTokens(colors, palettes).map((t) => [t.id, t.key] as const);
		const reversed = buildColorTokens([...colors].reverse(), palettes).map((t) => [t.id, t.key] as const);
		expect(new Map(reversed)).toEqual(new Map(forward));
	});

	it('keeps keys and JSON paths after a palette rename', () => {
		const before = designTokensJson(buildColorTokens(colors, palettes));
		const after = designTokensJson(buildColorTokens(colors, [{ id: 'p1', name: 'Hlavní paleta' }]));
		expect(Object.keys(after.color)).toEqual(Object.keys(before.color));
		const meta = (after.color['dark-blue-c1'] as { $extensions: Record<string, { paletteId: string; palette: string }> })
			.$extensions['app.brandywine'];
		expect(meta).toMatchObject({ paletteId: 'p1', palette: 'Hlavní paleta' });
	});

	it('avoids a suffixed key clashing with another plain name', () => {
		const keys = buildColorTokens([
			{ id: 'a', name: 'Red', hex: '#ff0000', paletteId: null },
			{ id: 'b', name: 'red', hex: '#ee0000', paletteId: null },
			{ id: 'x', name: 'Red A', hex: '#dd0000', paletteId: null },
		]).map((t) => t.key);
		expect(new Set(keys).size).toBe(3);
	});

	it('slugs diacritics and falls back for empty names', () => {
		expect(tokenSlug('Šedá tmavá')).toBe('seda-tmava');
		expect(buildColorTokens([{ id: 'z', name: '***', hex: '#000000', paletteId: null }])[0].key).toBe('color');
	});

	it('emits distinct CSS and SCSS variables', () => {
		const tokens = buildColorTokens(colors, palettes);
		const css = cssVariables(tokens);
		expect(css).toContain('--color-dark-blue-c1: #003366;');
		expect(css).toContain('--color-dark-blue-c2: #002244;');
		const scss = scssVariables(tokens);
		expect(scss).toContain('$dark-blue-c1: #003366;');
		expect(scss).toContain('$dark-blue-c2: #002244;');
	});

	it('keeps palette names from closing CSS comments', () => {
		const css = cssVariables(buildColorTokens(colors, [{ id: 'p1', name: 'x */ body{}' }]));
		expect(css).not.toContain('x */ body');
	});
});

type Input = Parameters<typeof buildColorTokens>[0][number];
const c = (id: string, name: string, hex = '#123456'): Input => ({ id, name, hex, paletteId: null });

function permutations<T>(items: T[]): T[][] {
	if (items.length <= 1) return [items];
	return items.flatMap((item, i) =>
		permutations([...items.slice(0, i), ...items.slice(i + 1)]).map((rest) => [item, ...rest]),
	);
}

function keyById(input: Input[]): Record<string, string> {
	return Object.fromEntries(buildColorTokens(input).map((t) => [t.id, t.key]));
}

function declared(output: string, pattern: RegExp): string[] {
	return [...output.matchAll(pattern)].map((m) => m[1]);
}

describe('colour token key planning', () => {
	it('keeps plain keys for normal names in input order', () => {
		const input = [c('1', 'Primary Blue'), c('2', 'Accent'), c('3', 'Šedá')];
		const tokens = buildColorTokens(input);
		expect(tokens.map((t) => t.id)).toEqual(['1', '2', '3']);
		expect(tokens.map((t) => t.key)).toEqual(['primary-blue', 'accent', 'seda']);
	});

	it('does not let "Blue RGB" collide with the -rgb companion of "Blue"', () => {
		const tokens = buildColorTokens([c('b2', 'Blue RGB', '#0000aa'), c('b1', 'Blue', '#0000ff')]);
		expect(tokens.map((t) => t.key)).toEqual(['blue-rgb-b2', 'blue']);

		const css = cssVariables(tokens);
		const cssNames = declared(css, /^\s*(--[\w-]+):/gm);
		expect(new Set(cssNames).size).toBe(cssNames.length);
		expect(css).toContain('--color-blue: #0000ff;');
		expect(css).toContain('--color-blue-rgb: 0, 0, 255;');
		expect(css).toContain('--color-blue-rgb-b2: #0000aa;');

		const scssNames = declared(scssVariables(tokens), /^\$([\w-]+):/gm);
		expect(new Set(scssNames).size).toBe(scssNames.length);
	});

	it('resolves the -rgb clash the same way for every row order', () => {
		const input = [c('b1', 'Blue'), c('b2', 'Blue RGB'), c('b3', 'blue rgb'), c('b4', 'Blue RGB RGB')];
		const expected = keyById(input);
		expect(expected.b1).toBe('blue');
		for (const order of permutations(input)) expect(keyById(order)).toEqual(expected);
		const names = buildColorTokens(input).flatMap((t) => [t.key, `${t.key}-rgb`]);
		expect(new Set(names).size).toBe(names.length);
	});

	it('prefixes keys that would start with a digit so SCSS variables stay valid', () => {
		const tokens = buildColorTokens([c('g', '100 Grey'), c('h', '2024')]);
		expect(tokens.map((t) => t.key)).toEqual(['color-100-grey', 'color-2024']);
		const scssNames = declared(scssVariables(tokens), /^\$([^:]+):/gm);
		expect(scssNames).toEqual(['color-100-grey', 'color-100-grey-rgb', 'color-2024', 'color-2024-rgb']);
		for (const name of scssNames) expect(name).toMatch(/^[a-z_][a-z0-9_-]*$/);
	});

	it('treats a digit-prefixed key and an equal plain name as one collision group', () => {
		const keys = keyById([c('g', '100 Grey'), c('k', 'Color 100 Grey')]);
		expect(keys).toEqual({ g: 'color-100-grey-g', k: 'color-100-grey-k' });
	});

	it('gives the plain name priority over an equal id-suffixed key regardless of row order', () => {
		const input = [c('a', 'Red'), c('b', 'red'), c('x', 'Red A')];
		const expected = { a: 'red-a-2', b: 'red-b', x: 'red-a' };
		for (const order of permutations(input)) expect(keyById(order)).toEqual(expected);
	});

	it('uses an order-independent suffix when the id has no slug characters', () => {
		const input = [c('***', 'Teal'), c('###', 'teal')];
		const expected = keyById(input);
		expect(expected['***']).toMatch(/^teal-[0-9a-z]+$/);
		expect(expected['***']).not.toBe(expected['###']);
		expect(keyById([...input].reverse())).toEqual(expected);
	});

	it('keeps all keys unique for a mixed set in every row order', () => {
		const input = [c('a', 'Red'), c('b', 'red'), c('x', 'Red A'), c('r', 'Red A RGB'), c('n', '1 Red')];
		const expected = keyById(input);
		const keys = Object.values(expected);
		expect(new Set(keys).size).toBe(keys.length);
		for (const order of permutations(input)) expect(keyById(order)).toEqual(expected);
	});
});

describe('derived CMYK labels', () => {
	it('labels a colour without CMYK as derived', () => {
		const [, , orange] = buildColorTokens(colors, palettes);
		expect(orange.cmykSource).toBe('derived');
		expect(orange.cmyk).toEqual({ c: 0, m: 47, y: 100, k: 0 });
		expect(formatCmyk(orange.cmyk, orange.cmykSource)).toBe('0 47 100 0 (derived from RGB)');
		expect(cssVariables([orange])).toContain('CMYK 0 47 100 0 (derived from RGB)');
	});

	it('labels stored CMYK equal to the RGB conversion as derived', () => {
		expect(labelledCmyk('#ff8800', { c: 0, m: 47, y: 100, k: 0 }).source).toBe('derived');
		expect(labelledCmyk('#003366', { c: 100, m: 50, y: 0, k: 60 }).source).toBe('derived');
	});

	it('keeps stored print values that differ from the conversion as specified', () => {
		const result = labelledCmyk('#003366', { c: 100, m: 60, y: 0, k: 55 });
		expect(result).toEqual({ cmyk: { c: 100, m: 60, y: 0, k: 55 }, source: 'specified' });
		expect(formatCmyk(result.cmyk, result.source)).toBe('100 60 0 55');
	});

	it('exposes the source in the design tokens extension', () => {
		const json = designTokensJson(buildColorTokens(colors, palettes)).color as Record<string, { $extensions: Record<string, { cmykSource: string }> }>;
		expect(json['dark-blue-c1'].$extensions['app.brandywine'].cmykSource).toBe('specified');
		expect(json['bez-cmyk'].$extensions['app.brandywine'].cmykSource).toBe('derived');
	});
});
