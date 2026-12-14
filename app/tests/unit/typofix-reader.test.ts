import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { loadCatalog, resolveTypofix, typofixMarkdown, typofixRulesView } from '../../src/lib/server/typofix';
import { readerRules, type TypofixViewRule } from '../../src/lib/typofix/view';
import czech from '../../src/lib/typofix/reader-cs.json';
import { exampleParts } from '../../src/lib/typofix/example-spaces';

type SourceRule = Pick<TypofixViewRule, 'id' | 'name' | 'description' | 'examples'>;

describe('reader-facing Typofix rules', () => {
	it('uses Czech translations for both Czech sets and original wording for the other sets', { timeout: 45_000 }, async () => {
		const catalog = await loadCatalog();
		expect(new Set(catalog.map(({ language }) => language)).size).toBeGreaterThanOrEqual(24);
		for (const { language, type } of catalog) {
			const context = await resolveTypofix(language, { [language]: { mode: 'manual', variant: type } });
			const view = typofixRulesView(context);
			const featured = readerRules(view);
			expect(featured.length, type).toBeGreaterThanOrEqual(4);
			expect(featured.length, type).toBeLessThanOrEqual(9);
			expect(featured.every(({ application, examples }) => application !== 'warning' &&
				examples.length === 1 && examples[0].before !== examples[0].after), type).toBe(true);
			expect(new Set(featured.map(({ id }) => id)).size).toBe(featured.length);
			expect(featured.map(({ id }) => id)).not.toContain(384);

			const file = new URL(`../../src/lib/server/typofix/data/json/main/${type}/rules.json`, import.meta.url);
			const source = JSON.parse(readFileSync(file, 'utf8')) as { main: Record<string, { rules: SourceRule[] }> };
			const byId = new Map(source.main[type].rules.map((rule) => [rule.id, rule]));
			const copy = (rule: SourceRule, translated?: string[]) => ({
				name: translated?.[0] ?? rule.name,
				description: translated?.[1] ?? rule.description ?? '',
				examples: rule.examples.map(({ before, after }) => ({ before, after })),
			});
			const translations: Partial<Record<number, string[]>> = czech;
			if (language === 'cs') {
				for (const { id, name, description } of byId.values()) {
					expect(translations[id]?.[0], `Missing Czech text for rule ${id}`).toBeTruthy();
					expect(translations[id]?.[0]).not.toBe(name);
					expect(Boolean(translations[id]?.[1]?.trim())).toBe(Boolean(description?.trim()));
				}
			}
			expect(view.rules.map((rule) => copy(rule)), type).toEqual(
				view.rules.map(({ id }) => copy(byId.get(id)!, language === 'cs' ? translations[id] : undefined))
			);
			for (const { id, examples: [example] } of featured) {
				const sourceExamples = byId.get(id)!.examples;
				const matchesSource = sourceExamples.some(({ before, after }) => {
					if (before === example.before && after === example.after) return true;
					const a = before.split('\n');
					const b = after.split('\n');
					return a.length === b.length && a.some((line, index) => line === example.before && b[index] === example.after);
				});
				expect(matchesSource, `${type} rule ${id}`).toBe(true);
			}
		}
	});

	it.each(['cs-CZ-x-01', 'cs-CZ-x-02'])('prefers a rule that covers multi-letter unit symbols in %s', async (variant) => {
		const ctx = await resolveTypofix('cs', { cs: { mode: 'manual', variant } });
		const guide = readerRules(typofixRulesView(ctx));
		const units = guide.find(({ id }) => id === 514 || id === 484);
		expect(units?.name).toBe('Čísla a jednotky');
		expect(units?.description).toContain('250\u00a0ml');
		expect(guide.some(({ id }) => id === 485)).toBe(false);
	});

	it.each(['cs-CZ-x-01', 'cs-CZ-x-02'])('shows minus, ellipsis and the two percentage usages in %s', async (variant) => {
		const ctx = await resolveTypofix('cs', { cs: { mode: 'manual', variant } });
		const guide = readerRules(typofixRulesView(ctx));
		expect(guide.find(({ id }) => id === 153)?.name).toBe('Znaménko minus');
		expect(guide.some(({ id }) => id === 21 || id === 363)).toBe(true);
		const percent = guide.find(({ id }) => id === 98)?.description;
		expect(percent).toContain('10\u00a0%');
		expect(percent).toContain('10% sleva');
	});

	it('shares the Czech descriptions in the reader view and Markdown', async () => {
		const ctx = await resolveTypofix('cs', {
			cs: { mode: 'manual', variant: 'cs-CZ-x-01' },
		});
		const rule = typofixRulesView(ctx).rules.find((entry) => entry.id === 66);
		expect(rule?.name).toBe('Mezery před interpunkcí');
		expect(rule?.description).toContain('otazník a vykřičník');
		expect(typofixMarkdown(ctx)).toContain('Rule 66 — Mezery před interpunkcí');
	});

	it('keeps the public guide focused and omits disabled rules', async () => {
		const ctx = await resolveTypofix('cs', {
			cs: { mode: 'manual', variant: 'cs-CZ-x-01', disabledRules: [64, 66] },
		});
		const featured = readerRules(typofixRulesView(ctx));
		expect(featured.map(({ id }) => id)).not.toContain(64);
		expect(featured.map(({ id }) => id)).not.toContain(66);
	});
});

describe('spacing examples', () => {
	it('visually distinguishes non-breaking spaces and preserves source text for copying', () => {
		const before = '20 % a 30 %';
		const after = '20\u00a0% a 30\u202f%';
		expect(exampleParts(before)).toEqual([{ value: before, kind: null }]);
		const parts = exampleParts(after);
		expect(parts.filter(({ kind }) => kind).map(({ kind }) => kind)).toEqual(['fixed', 'narrow']);
		expect(parts.map(({ value }) => value).join('')).toBe(after);
	});
});
