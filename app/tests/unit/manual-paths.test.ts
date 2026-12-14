import { describe, expect, it } from 'vitest';
import { manualPagePath } from '../../src/lib/manual/paths';

const pages = [
	{ id: 'home', parentId: null, slug: 'home', isLanding: true },
	{ id: 'logo', parentId: null, slug: 'logo' },
	{ id: 'symbol', parentId: 'logo', slug: 'symbol' },
	{ id: 'intro', parentId: 'home', slug: 'intro' },
];

describe('manualPagePath', () => {
	it('joins ancestor slugs', () => {
		expect(manualPagePath(pages[2], pages)).toBe('/logo/symbol');
		expect(manualPagePath(pages[1], pages)).toBe('/logo');
	});
	it('puts the landing page at the root and its children at the top level', () => {
		expect(manualPagePath(pages[0], pages)).toBe('/');
		expect(manualPagePath(pages[3], pages)).toBe('/intro');
	});
	it('never prefixes public paths with /manual (regression: admin labels showed /manual/... 404s)', () => {
		const withBarvy = [...pages, { id: 'barvy', parentId: 'home', slug: 'barvy' }];
		expect(manualPagePath(withBarvy[0], withBarvy)).toBe('/');
		expect(manualPagePath(withBarvy[4], withBarvy)).toBe('/barvy');
		for (const p of withBarvy) {
			const path = manualPagePath(p, withBarvy);
			expect(path.startsWith('/')).toBe(true);
			expect(path).not.toMatch(/^\/manual(\/|$)/);
		}
	});
});
