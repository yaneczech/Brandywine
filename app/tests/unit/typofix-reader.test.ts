import { describe, expect, it } from 'vitest';
import { resolveTypofix, suggestForText, typofixRulesView } from '../../src/lib/server/typofix';
import { applySuggestions } from '../../src/lib/typofix/shared';
import { readerRules } from '../../src/lib/typofix/view';

describe('reader-facing Typofix rules', () => {
	it.each([
		['cs', 'cs-CZ-x-01'],
		['cs', 'cs-CZ-x-02'],
		['en', 'en-GB'],
		['en', 'en-US'],
	])('uses examples that agree with the selected %s rules (%s)', async (language, variant) => {
		const context = await resolveTypofix(language, { [language]: { mode: 'manual', variant } });
		const { featured, remaining } = readerRules(typofixRulesView(context));
		expect(featured.length).toBeGreaterThanOrEqual(3);
		expect(featured.length + remaining.length).toBe(context.rules.length);
		for (const { id, reader } of featured) {
			expect(reader).toBeDefined();
			if (!reader) continue;
			const rule = context.rules.find((candidate) => candidate.id === id);
			expect(rule).toBeDefined();
			if (!rule) continue;
			const suggestions = suggestForText(reader.example.before, { ...context, rules: [rule] });
			expect(applySuggestions(reader.example.before, suggestions), `Rule ${id} in ${variant}`).toBe(reader.example.after);
		}
	});

	it('omits rules disabled by the brand from the reader examples', async () => {
		const ctx = await resolveTypofix('cs', {
			cs: { mode: 'manual', variant: 'cs-CZ-x-01', disabledRules: [66] },
		});
		const { featured, remaining } = readerRules(typofixRulesView(ctx));
		expect([...featured, ...remaining].map(({ id }) => id)).not.toContain(66);
	});
});
