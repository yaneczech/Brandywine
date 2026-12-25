/**
 * Makes the files of the Brandywine demo manual into files/: logos, cover,
 * pattern, examples (SVG) and applications (HTML boards → WebP, macOS only).
 * The result is committed; run it again only after changing the artwork:
 *
 *   node scripts/demo/brandywine/art.mjs
 */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { BOTTLE, BOTTLE_H, BOTTLE_W, LOCKUP, bottle, lockup, rect, svg } from './marks.mjs';
import { COLORS as C } from './colors.mjs';

const here = import.meta.dirname;
const files = join(here, 'files');
const save = (name, body) => writeFileSync(join(files, name), body);

// ── Logos ────────────────────────────────────────────────────────────────────
for (const [name, fill] of [['raspberry', C.raspberry], ['pearl', C.pearl], ['ink', C.ink]]) {
	save(`brandywine-logo-${name}.svg`, svg(LOCKUP.w, LOCKUP.h, lockup(0, 0, LOCKUP.w, fill)));
	save(`brandywine-bottle-${name}.svg`, svg(146.35, 425.73, bottle(0, 0, BOTTLE_H, fill)));
}
save('brandywine-icon.svg', svg(512, 512, rect(512, 512, C.raspberry, 0, 0, 112) + bottle(256 - 58.4, 86, 340, C.pearl)));

// ── Cover and pattern ────────────────────────────────────────────────────────
save('cover.svg', svg(1600, 400, rect(1600, 400, C.cellar) + bottle(1120, 36, 1080, C.raspberry)));
save('card-logo.svg', svg(640, 480, rect(640, 480, C.raspberry) + bottle(320 - 55, 80, 320, C.pearl)));
const tile = (x, y, flip, fill) => `<g transform="translate(${x} ${y})${flip ? ' rotate(180)' : ''}"><path transform="scale(.42) translate(${-BOTTLE_W / 2} ${-BOTTLE_H / 2})" fill="${fill}" d="${BOTTLE}"/></g>`;
const row = (w, h, step, fill) => {
	let out = '';
	for (let y = 0, r = 0; y < h + 220; y += 212, r++) for (let x = 0, c = 0; x < w + step; x += step, c++) out += tile(x, y + 40, (r + c) % 2, fill);
	return out;
};
save('pattern.svg', svg(1600, 800, rect(1600, 800, C.cellar) + `<g>${row(1600, 800, 80, C.raspberry)}</g>`));
save('card-graphics.svg', svg(640, 480, rect(640, 480, C.cellar) + row(640, 480, 80, C.raspberry)));

// ── Right and wrong ──────────────────────────────────────────────────────────
const example = (name, ground, body) => save(`example-${name}.svg`, svg(800, 500, rect(800, 500, ground) + body));
const [lw, lx, ly] = [480, 160, 175];
example('pearl', C.pearl, lockup(lx, ly, lw, C.raspberry));
example('cellar', C.cellar, lockup(lx, ly, lw, C.pearl));
example('stretched', C.paper, `<g transform="translate(110 205) scale(1.2 .6)">${lockup(0, 0, lw, C.raspberry)}</g>`);
example('recoloured', C.paper, lockup(lx, ly, lw, '#3C7BD9'));
example('low-contrast', C.raspberry, lockup(lx, ly, lw, C.cellar));
example('outlined', C.paper, `<g fill-opacity="0" stroke="${C.raspberry}" stroke-width="9">${lockup(lx, ly, lw, C.raspberry)}</g>`);
example('crop-large', C.cellar, bottle(400, 40, 1100, C.raspberry));
example('crop-many', C.cellar, [69, 209, 489, 629].map((x) => bottle(x, 100, 300, C.raspberry)).join('') + bottle(349, 100, 300, C.rose));

// ── Applications ─────────────────────────────────────────────────────────────
const tmp = mkdtempSync(join(tmpdir(), 'brandywine-art-'));
try {
	const names = ['poster', 'cards', 'slide', 'release', 'tote', 'screen'];
	// Cards in the manual are 4 : 3
	const height = (name) => (['poster', 'screen'].includes(name) ? 1000 : 1200);
	const shots = names.map((name) => ({ name, path: `art.html?${name}`, script: '', width: 1600, height: height(name), admin: false }));
	writeFileSync(join(tmp, 'shots.json'), JSON.stringify({ base: `${pathToFileURL(here)}/`, out: tmp, cookies: [], shots }));
	execFileSync('swiftc', ['-O', join(here, '../shoot.swift'), '-o', join(tmp, 'shoot')], { stdio: 'inherit' });
	execFileSync(join(tmp, 'shoot'), [join(tmp, 'shots.json')], { stdio: 'inherit' });
	const sharp = createRequire(join(here, '../../../worker/package.json'))('sharp');
	for (const name of names) await sharp(join(tmp, `${name}.png`)).resize({ width: 1600 }).webp({ quality: 88 }).toFile(join(files, `use-${name}.webp`));
} finally {
	rmSync(tmp, { recursive: true, force: true });
}
