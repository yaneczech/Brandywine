import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

// Negative tracking is forbidden everywhere. Fix violations with `node scripts/normalize-spacing.mjs`.
const SRC = fileURLToPath(new URL('../../src', import.meta.url));
const EXTS = ['.ts', '.css', '.svelte', '.js'];
const SKIP = new Set(['node_modules', '.svelte-kit', 'build', 'dist']);

const NAME = String.raw`(?:letter-spacing|letterSpacing|--tracking-[\w-]+|--manual-heading-tracking)`;
const NEG = String.raw`-(?:\d*\.)?\d`;
const DECL = new RegExp(String.raw`${NAME}['"]?\s*[:=]\s*['"\`{]?\s*['"\`]?([^;"'\`}\n]*)`, 'g');
const NEG_IN_VALUE = new RegExp(String.raw`(?:^|[\s(,*/+])${NEG}`);
const FALLBACK = new RegExp(String.raw`var\(\s*(?:--tracking-[\w-]+|--manual-heading-tracking)\s*,\s*${NEG}`, 'g');
const SET_PROPERTY = new RegExp(String.raw`setProperty\(\s*['"\`]${NAME}['"\`]\s*,\s*['"\`]${NEG}`, 'g');

export function findNegativeTracking(source: string): { line: number; text: string }[] {
	const hits = new Map<number, string>();
	const add = (index: number) => {
		const line = source.slice(0, index).split('\n').length;
		hits.set(line, source.split('\n')[line - 1].trim());
	};
	for (const m of source.matchAll(DECL)) if (NEG_IN_VALUE.test(m[1])) add(m.index!);
	for (const m of source.matchAll(FALLBACK)) add(m.index!);
	for (const m of source.matchAll(SET_PROPERTY)) add(m.index!);
	return [...hits].map(([line, text]) => ({ line, text }));
}

function walk(dir: string): string[] {
	return readdirSync(dir).flatMap((name) => {
		if (SKIP.has(name)) return [];
		const full = join(dir, name);
		if (statSync(full).isDirectory()) return walk(full);
		return EXTS.some((e) => name.endsWith(e)) ? [full] : [];
	});
}

describe('negative tracking detector', () => {
	it('flags direct, token, fallback and inline negatives', () => {
		const samples = [
			'h1 { letter-spacing: -.02em; }',
			'h1 { letter-spacing: -0.02em !important; }',
			':root { --tracking-tight: -0.02em; }',
			'.x { --manual-heading-tracking: -.028em; }',
			'h2 { letter-spacing: var(--manual-heading-tracking, -.028em); }',
			'h2 { letter-spacing: calc(var(--manual-heading-tracking, -.028em) * 1.25); }',
			'.y { --a: var(--tracking-display, -0.035em); }',
			'<h1 style="letter-spacing:-1px">',
			'<h1 style:letter-spacing="-.02em">',
			"const s = { letterSpacing: '-0.02em' };",
			"el.style.setProperty('--tracking-tight', '-0.02em');"
		];
		for (const s of samples) expect(findNegativeTracking(s), s).toHaveLength(1);
	});

	it('ignores positive, zero, token references and subtraction', () => {
		const samples = [
			'h1 { letter-spacing: .08em; }',
			'h1 { letter-spacing: 0em; }',
			':root { --tracking-wide: 0.04em; }',
			'h2 { letter-spacing: var(--manual-heading-tracking, 0em); }',
			'h2 { letter-spacing: var(--tracking-tight); }',
			'h2 { letter-spacing: calc(1em - 2px); }',
			'a { transition: letter-spacing .2s; margin: -4px; }'
		];
		for (const s of samples) expect(findNegativeTracking(s), s).toEqual([]);
	});
});

describe('spacing policy', () => {
	it('has no negative tracking in src', () => {
		const violations = walk(SRC).flatMap((file) =>
			findNegativeTracking(readFileSync(file, 'utf8')).map(
				({ line, text }) => `${relative(SRC, file)}:${line}  ${text}`
			)
		);
		expect(violations, violations.join('\n')).toEqual([]);
	});
});
