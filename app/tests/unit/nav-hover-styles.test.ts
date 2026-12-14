import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// Static checks on the component <style> blocks. They cover the hover and
// active rules that are easy to regress. They do not check rendered pixels.

function styleOf(relative: string): string {
	const source = readFileSync(fileURLToPath(new URL(relative, import.meta.url)), 'utf8');
	const match = source.match(/<style>([\s\S]*?)<\/style>/);
	if (!match) throw new Error(`no <style> in ${relative}`);
	return match[1].replace(/\/\*[\s\S]*?\*\//g, '');
}

/** Declarations of the first rule whose selector list matches exactly. */
function rule(css: string, selector: string): string {
	const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
	const match = css.match(new RegExp(`(?:^|[}\\s])${escaped}\\s*\\{([^}]*)\\}`));
	if (!match) throw new Error(`rule not found: ${selector}`);
	return match[1];
}

function reducedMotion(css: string): string {
	const match = css.match(/@media \(prefers-reduced-motion: reduce\)\s*\{([\s\S]*?)\n\t\}/);
	if (!match) throw new Error('no reduced-motion block');
	return match[1];
}

describe('manual home chapter link hover', () => {
	const css = styleOf('../../src/routes/(manual)/+page.svelte');

	it('tints the whole link on a background layer instead of underlining the title', () => {
		expect(rule(css, '.chapter:hover::before')).toMatch(/opacity:\s*1/);
		const layer = rule(css, '.chapter::before');
		expect(layer).toMatch(/position:\s*absolute/);
		expect(layer).toMatch(/z-index:\s*-1/);
		expect(layer).toMatch(/background:\s*color-mix\(in srgb, var\(--manual-ink\)/);
		expect(css).not.toMatch(/\.chapter:hover[^{]*\{[^}]*text-decoration/);
	});

	it('keeps geometry: hover changes no padding, size or font metrics', () => {
		const hoverRules = [...css.matchAll(/\.chapter:hover[^{]*\{([^}]*)\}/g)].map((m) => m[1]).join(';');
		expect(hoverRules).not.toMatch(/\b(padding|margin|width|height|font-size|font-weight|border(-width)?)\s*:/);
		expect(rule(css, '.chapter')).toMatch(/padding:\s*0;/);
	});

	it('shows a flush 4:3 thumbnail rounded on the left only, with a 20px / 16px text gap', () => {
		const thumb = rule(css, '.ch-thumb');
		expect(thumb).toMatch(/aspect-ratio:\s*4 \/ 3/);
		expect(thumb).toMatch(/align-self:\s*start/);
		expect(thumb).toMatch(/border-radius:\s*var\(--manual-radius\) 0 0 var\(--manual-radius\)/);
		const [w, h] = [/width:\s*(\d+)px/, /height:\s*(\d+)px/].map((r) => Number(thumb.match(r)?.[1]));
		expect(w * 3).toBe(h * 4);
		expect(rule(css, '.chapter')).toMatch(/gap:\s*20px/);
		const mobile = css.match(/@media \(max-width: 900px\)\s*\{([\s\S]*?)\n\t\}/)![1];
		expect(mobile).toMatch(/\.chapter\s*\{[^}]*gap:\s*16px/);
		const mw = Number(mobile.match(/\.ch-thumb\s*\{[^}]*width:\s*(\d+)px/)?.[1]);
		const mh = Number(mobile.match(/\.ch-thumb\s*\{[^}]*height:\s*(\d+)px/)?.[1]);
		expect(mw * 3).toBe(mh * 4);
	});

	it('keeps the default row transparent and clamps long text', () => {
		expect(rule(css, '.chapter')).not.toMatch(/background/);
		expect(rule(css, '.chapter::before')).toMatch(/opacity:\s*0/);
		expect(rule(css, '.ch-title')).toMatch(/line-clamp:\s*2/);
		expect(rule(css, '.ch-title')).toMatch(/overflow-wrap:\s*anywhere/);
		expect(rule(css, '.ch-text')).toMatch(/min-width:\s*0/);
	});

	it('keeps the focus-visible outline and honours reduced motion', () => {
		expect(rule(css, '.chapter:focus-visible')).toMatch(/outline-offset:\s*4px/);
		expect(reducedMotion(css)).toMatch(/\.chapter::before\s*\{\s*transition:\s*none/);
	});
});

describe('admin sidebar half-pill marker', () => {
	const css = styleOf('../../src/routes/admin/+layout.svelte');

	it('replaces the 2px edge rule with a half-pill behind the icon only', () => {
		const pill = rule(css, '.nav-item::before');
		expect(pill).not.toMatch(/width:\s*2px/);
		expect(pill).toMatch(/border-radius:\s*0 var\(--radius-full\) var\(--radius-full\) 0/);
		expect(pill).toMatch(/left:\s*calc\(-1 \* var\(--space-3\)\)/);
		// Ends 6px past the 16px icon, short of the label (gap 10px)
		expect(pill).toMatch(/width:\s*calc\(var\(--space-3\) \+ var\(--space-2\) \+ 16px \+ 6px\)/);
		expect(rule(css, '.nav-item')).toMatch(/gap:\s*10px/);
	});

	it('slides in from the left over 220ms ease-out', () => {
		const pill = rule(css, '.nav-item::before');
		expect(pill).toMatch(/transform:\s*translateX\(-100%\)/);
		expect(pill).toMatch(/transition:\s*transform 220ms ease-out/);
		expect(rule(css, '.nav-item:hover::before')).toMatch(/transform:\s*translateX\(0\)/);
	});

	it('uses a tint on hover and brand with a contrasting icon when active', () => {
		expect(rule(css, '.nav-item::before')).toMatch(/background:\s*color-mix\(in srgb, var\(--color-accent\) 14%, transparent\)/);
		const active = rule(css, '.nav-item.active::before');
		expect(active).toMatch(/transform:\s*translateX\(0\)/);
		expect(active).toMatch(/background:\s*var\(--color-accent\)/);
		expect(rule(css, '.nav-item.active .nav-icon')).toMatch(/color:\s*var\(--color-accent-contrast\)/);
		expect(rule(css, '.nav-icon')).toMatch(/z-index:\s*1/);
	});

	it('keeps text and icon positions fixed across states', () => {
		const stateRules = [...css.matchAll(/\.nav-item(?:\.active|:hover|:active)(?:\s+\.nav-(?:icon|label))?\s*\{([^}]*)\}/g)]
			.map((m) => m[1]).join(';');
		expect(stateRules).not.toMatch(/\b(padding|margin|gap|font-weight|font-size|width|transform)\s*:/);
	});

	it('turns the slide off under reduced motion', () => {
		expect(reducedMotion(css)).toMatch(/\.nav-item::before,\s*\.nav-icon\s*\{\s*transition:\s*none/);
	});
});
