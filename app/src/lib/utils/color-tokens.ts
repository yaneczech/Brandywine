/**
 * Stable colour token keys and labelled CMYK for exports (K6).
 *
 * Keys come from the colour name; when two colours slug to the same key
 * ("Dark Blue" and "dark-blue") every member of the collision gets a suffix
 * from its stable id, so no value overwrites another and the result does not
 * depend on row order. Keys also avoid the `<key>-rgb` companions emitted in
 * CSS/SCSS and never start with a digit. Keys never include the palette name,
 * so renaming a palette does not change them.
 *
 * The database has no flag for CMYK provenance and the colour API always
 * derives CMYK from HEX. A stored CMYK that is missing or equal to the RGB
 * conversion is therefore reported as `derived`; only a value that differs
 * (e.g. imported or seeded print values) is reported as `specified`.
 */
import { hexToRgb, rgbToCmyk, type CMYK, type RGB } from './colors';

export type CmykSource = 'specified' | 'derived';

export type TokenColorInput = {
	id: string;
	name: string;
	hex: string;
	paletteId: string | null;
	cmyk?: CMYK | null;
	pantoneRef?: string | null;
	ralRef?: string | null;
};

export type TokenPaletteInput = { id: string; name: string };

export type ColorToken = {
	id: string;
	key: string;
	name: string;
	hex: string;
	rgb: RGB;
	cmyk: CMYK;
	cmykSource: CmykSource;
	palette: TokenPaletteInput | null;
	description?: string;
};

export function tokenSlug(value: string): string {
	return value
		.normalize('NFKD')
		.replace(/[̀-ͯ]/g, '')
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, '-')
		.replace(/^-|-$/g, '');
}

export function labelledCmyk(hex: string, stored?: CMYK | null): { cmyk: CMYK; source: CmykSource } {
	const derived = rgbToCmyk(hexToRgb(hex));
	if (!stored) return { cmyk: derived, source: 'derived' };
	const same = stored.c === derived.c && stored.m === derived.m && stored.y === derived.y && stored.k === derived.k;
	return { cmyk: stored, source: same ? 'derived' : 'specified' };
}

/** "0 40 100 0" for specified values, "0 40 100 0 (derived from RGB)" otherwise. */
export function formatCmyk({ c, m, y, k }: CMYK, source: CmykSource): string {
	const value = `${c} ${m} ${y} ${k}`;
	return source === 'derived' ? `${value} (derived from RGB)` : value;
}

/** Every key also emits `<key>-rgb` in CSS and SCSS, so both names are reserved. */
const RGB_SUFFIX = '-rgb';

/** Base key from the name: never empty and never starting with a digit (invalid SCSS identifier). */
function baseKey(name: string): string {
	const slug = tokenSlug(name) || 'color';
	return /^[0-9]/.test(slug) ? `color-${slug}` : slug;
}

/** Order-independent suffix from the id; a short hash when the id has no slug characters. */
function idSuffix(id: string): string {
	const slug = tokenSlug(id);
	if (slug) return slug;
	let h = 0x811c9dc5;
	for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 0x01000193);
	return (h >>> 0).toString(36);
}

function compare(a: string, b: string): number {
	return a < b ? -1 : a > b ? 1 : 0;
}

/**
 * Plans keys independently of row order:
 * 1. Same base slug: every member gets `<base>-<id>`.
 * 2. Remaining clashes (a suffixed key equal to another plain name, or `blue-rgb`
 *    shadowing the `-rgb` companion of `blue`) are resolved in a sorted order:
 *    plain keys before suffixed ones, then by key, then by id. The later entry
 *    gets its id suffix, then a numeric suffix if still taken.
 * Names that do not clash keep their plain slug.
 */
function planKeys(colors: TokenColorInput[]): string[] {
	const base = colors.map((c) => baseKey(c.name));
	const count = new Map<string, number>();
	for (const b of base) count.set(b, (count.get(b) ?? 0) + 1);

	const entries = colors.map((c, i) => {
		const grouped = count.get(base[i])! > 1;
		return { i, id: c.id, suffixed: grouped, candidate: grouped ? `${base[i]}-${idSuffix(c.id)}` : base[i] };
	});
	entries.sort(
		(a, b) =>
			Number(a.suffixed) - Number(b.suffixed) ||
			compare(a.candidate, b.candidate) ||
			compare(a.id, b.id) ||
			a.i - b.i,
	);

	const taken = new Set<string>();
	const free = (key: string) => !taken.has(key) && !taken.has(key + RGB_SUFFIX);
	const keys: string[] = new Array(colors.length);
	for (const e of entries) {
		let key = e.candidate;
		if (!free(key) && !e.suffixed) key = `${e.candidate}-${idSuffix(e.id)}`;
		const stem = key;
		for (let n = 2; !free(key); n++) key = `${stem}-${n}`;
		taken.add(key);
		taken.add(key + RGB_SUFFIX);
		keys[e.i] = key;
	}
	return keys;
}

/** Assigns collision-free keys (also across CSS/SCSS `-rgb` companions). Rows keep their input order. */
export function buildColorTokens(colors: TokenColorInput[], palettes: TokenPaletteInput[] = []): ColorToken[] {
	const paletteById = new Map(palettes.map((p) => [p.id, p]));
	const keys = planKeys(colors);

	return colors.map((c, i) => {
		const unique = keys[i];
		const { cmyk, source } = labelledCmyk(c.hex, c.cmyk);
		const palette = c.paletteId ? paletteById.get(c.paletteId) ?? null : null;
		const description = [c.pantoneRef, c.ralRef].filter(Boolean).join(' / ') || undefined;
		return {
			id: c.id,
			key: unique,
			name: c.name,
			hex: c.hex.toLowerCase(),
			rgb: hexToRgb(c.hex),
			cmyk,
			cmykSource: source,
			palette: palette ? { id: palette.id, name: palette.name } : null,
			...(description ? { description } : {}),
		};
	});
}

export const TOKEN_EXTENSION = 'app.brandywine';

/** W3C Design Tokens document. Flat under `color` so palette renames keep paths stable. */
export function designTokensJson(tokens: ColorToken[]): { color: Record<string, unknown> } {
	const color: Record<string, unknown> = {};
	for (const t of tokens) {
		color[t.key] = {
			$value: t.hex,
			$type: 'color',
			...(t.description ? { $description: t.description } : {}),
			$extensions: {
				[TOKEN_EXTENSION]: {
					id: t.id,
					name: t.name,
					paletteId: t.palette?.id ?? null,
					palette: t.palette?.name ?? null,
					cmyk: t.cmyk,
					cmykSource: t.cmykSource,
				},
			},
		};
	}
	return { color };
}

function comment(text: string): string {
	return text.replace(/\*\//g, '* /').replace(/[\r\n]+/g, ' ');
}

/** Groups by palette id (not name), so two palettes with the same name stay apart. */
function groupByPalette(tokens: ColorToken[]) {
	const groups = new Map<string, { name: string; items: ColorToken[] }>();
	for (const t of tokens) {
		const id = t.palette?.id ?? '';
		if (!groups.has(id)) groups.set(id, { name: t.palette?.name ?? 'Global', items: [] });
		groups.get(id)!.items.push(t);
	}
	return [...groups.values()];
}

function cmykComment(t: ColorToken): string {
	return `CMYK ${formatCmyk(t.cmyk, t.cmykSource)}`;
}

export function cssVariables(tokens: ColorToken[]): string {
	const lines = [':root {'];
	for (const g of groupByPalette(tokens)) {
		lines.push(`\n  /* ${comment(g.name)} */`);
		for (const t of g.items) {
			lines.push(`  --color-${t.key}: ${t.hex}; /* ${comment(t.name)}; ${cmykComment(t)} */`);
			lines.push(`  --color-${t.key}-rgb: ${t.rgb.r}, ${t.rgb.g}, ${t.rgb.b};`);
		}
	}
	lines.push('}');
	return lines.join('\n');
}

export function scssVariables(tokens: ColorToken[]): string {
	const lines: string[] = [];
	for (const g of groupByPalette(tokens)) {
		lines.push(`// ${comment(g.name)}`);
		for (const t of g.items) {
			lines.push(`$${t.key}: ${t.hex}; // ${comment(t.name)}; ${cmykComment(t)}`);
			lines.push(`$${t.key}-rgb: ${t.rgb.r}, ${t.rgb.g}, ${t.rgb.b};`);
		}
		lines.push('');
	}
	return lines.join('\n');
}
