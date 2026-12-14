#!/usr/bin/env node
// Codemod: remove negative tracking (letter-spacing) everywhere.
// Run from app/:  node scripts/normalize-spacing.mjs [--dry]
// Scans ./src and ../plugins (.ts .css .svelte .js). Positive values are untouched.
// Negative values with a unit become `0em`; unitless ones become `0` so calc() stays valid.
import { readdirSync, readFileSync, statSync, writeFileSync, existsSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';

const ROOTS = ['src', '../plugins'].map((p) => resolve(process.cwd(), p));
const EXTS = new Set(['.ts', '.css', '.svelte', '.js']);
const SKIP = new Set(['node_modules', '.svelte-kit', 'build', 'dist', '.git']);
const DRY = process.argv.includes('--dry');

const NAME = String.raw`(?:letter-spacing|--tracking-[\w-]+|--manual-heading-tracking)`;
const NUM = String.raw`(\d*\.?\d+(?:e-?\d+)?)([a-zA-Z%]*)`;
const zero = (unit) => (unit ? '0em' : '0');

// Negative literal inside a declaration value (not subtraction: `a - b` has a space after '-').
const NEG_IN_VALUE = new RegExp(String.raw`(^|[\s(,*/+])-` + NUM, 'g');

const RULES = [
	// CSS/inline declarations and token definitions: `letter-spacing: -.02em`, `--tracking-x: -0.02em`,
	// `style="letter-spacing:-1px"`, `'--tracking-x': '-0.02em'`, incl. calc()/var() fallbacks in the value.
	[
		new RegExp(String.raw`(${NAME}['"]?\s*:\s*['"\`]?)([^;"'\`}\n]*)`, 'g'),
		(_m, head, value) => head + value.replace(NEG_IN_VALUE, (_n, p, _num, unit) => p + zero(unit))
	],
	// Nested var fallbacks anywhere: var(--manual-heading-tracking, -.028em)
	[
		new RegExp(String.raw`(var\(\s*(?:--tracking-[\w-]+|--manual-heading-tracking)\s*,\s*)-` + NUM, 'g'),
		(_m, head, _num, unit) => head + zero(unit)
	],
	// Svelte directive: style:letter-spacing="-.02em" / style:letter-spacing={'-0.02em'}
	[
		new RegExp(String.raw`(style:letter-spacing\s*=\s*["'{]?\s*['"\`]?)-` + NUM, 'g'),
		(_m, head, _num, unit) => head + zero(unit)
	],
	// JS style objects: letterSpacing: '-0.02em'
	[
		new RegExp(String.raw`(letterSpacing['"]?\s*[:=]\s*['"\`]?)-` + NUM, 'g'),
		(_m, head, _num, unit) => head + zero(unit)
	],
	// el.style.setProperty('--tracking-x' | 'letter-spacing', '-0.02em')
	[
		new RegExp(String.raw`(setProperty\(\s*['"\`]${NAME}['"\`]\s*,\s*['"\`])-` + NUM, 'g'),
		(_m, head, _num, unit) => head + zero(unit)
	]
];

export function normalize(source) {
	return RULES.reduce((out, [re, fn]) => out.replace(re, fn), source);
}

function* walk(dir) {
	for (const name of readdirSync(dir)) {
		if (SKIP.has(name)) continue;
		const full = join(dir, name);
		const st = statSync(full);
		if (st.isDirectory()) yield* walk(full);
		else if (EXTS.has(name.slice(name.lastIndexOf('.')))) yield full;
	}
}

let changed = 0;
for (const root of ROOTS) {
	if (!existsSync(root)) {
		console.warn(`skip (missing): ${root}`);
		continue;
	}
	for (const file of walk(root)) {
		const before = readFileSync(file, 'utf8');
		const after = normalize(before);
		if (after === before) continue;
		changed++;
		const a = before.split('\n');
		const b = after.split('\n');
		console.log(relative(process.cwd(), file));
		for (let i = 0; i < b.length; i++) if (a[i] !== b[i]) console.log(`  ${i + 1}: ${b[i].trim()}`);
		if (!DRY) writeFileSync(file, after);
	}
}
console.log(`${DRY ? '[dry] would update' : 'updated'} ${changed} file(s)`);
