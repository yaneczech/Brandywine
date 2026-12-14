import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { loadCatalog, resolveTypofix, typofixRulesView } from '../../src/lib/server/typofix';
import { readerRules, type TypofixViewRule } from '../../src/lib/typofix/view';

type SourceRule = Pick<TypofixViewRule, 'id' | 'name' | 'description' | 'examples'>;

describe('reader-facing Typofix rules', () => {
	it('uses upstream copy in the everyday guide and reference for every bundled set', { timeout: 45_000 }, async () => {
		const catalog = await loadCatalog();
		expect(new Set(catalog.map(({ language }) => language)).size).toBeGreaterThanOrEqual(24);
		for (const { language, type } of catalog) {
			const context = await resolveTypofix(language, { [language]: { mode: 'manual', variant: type } });
			const view = typofixRulesView(context);
			const { featured, remaining } = readerRules(view);
			expect(featured.length, type).toBeGreaterThanOrEqual(4);
			expect(featured.length, type).toBeLessThanOrEqual(5);
			expect(featured.every(({ application, examples }) => application !== 'warning' &&
				examples.some(({ before, after }) => before !== after)), type).toBe(true);
			expect([...featured, ...remaining].map(({ id }) => id).sort()).toEqual(view.rules.map(({ id }) => id).sort());
			expect(remaining.length, type).toBeGreaterThan(0);

			const file = new URL(`../../src/lib/server/typofix/data/json/main/${type}/rules.json`, import.meta.url);
			const source = JSON.parse(readFileSync(file, 'utf8')) as { main: Record<string, { rules: SourceRule[] }> };
			const byId = new Map(source.main[type].rules.map((rule) => [rule.id, rule]));
			const original = (rule: SourceRule) => ({
				name: rule.name, description: rule.description ?? '',
				examples: rule.examples.map(({ before, after }) => ({ before, after })),
			});
			expect([...featured, ...remaining].map(original), type)
				.toEqual([...featured, ...remaining].map(({ id }) => original(byId.get(id)!)));
		}
	});

	it('omits rules disabled by the brand from both parts', async () => {
		const ctx = await resolveTypofix('cs', {
			cs: { mode: 'manual', variant: 'cs-CZ-x-01', disabledRules: [64, 66] },
		});
		const { featured, remaining } = readerRules(typofixRulesView(ctx));
		expect([...featured, ...remaining].map(({ id }) => id)).not.toContain(64);
		expect([...featured, ...remaining].map(({ id }) => id)).not.toContain(66);
	});
});
