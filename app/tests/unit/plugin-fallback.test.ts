/** K8: a block of a disabled plugin stays readable on the published page and in Markdown. */
import { describe, expect, it } from 'vitest';
import { FALLBACK_MARKDOWN_NOTE, FALLBACK_STRINGS, fallbackBlockMarkdown, fallbackBlockText } from '../../src/lib/plugins/fallback';

describe('fallbackBlockText', () => {
	it('keeps human text in config order and drops shell keys, colours, links, ids and flags', () => {
		expect(fallbackBlockText({
			heading: 'Shown by the shell',
			intro: 'Also by the shell',
			title: 'Partner badge',
			color: '#ff0000',
			href: 'https://example.com/badge',
			assetId: 'a1b2c3d4e5f6a7b8c9d0',
			visible: true,
			size: 12,
			items: [{ html: '<p>Use it on <strong>partner</strong> materials&nbsp;only.</p>' }, 'Never recolour it.'],
		})).toEqual(['Partner badge', 'Use it on partner materials only.', 'Never recolour it.']);
	});

	it('handles empty and missing configs', () => {
		expect(fallbackBlockText(null)).toEqual([]);
		expect(fallbackBlockText({})).toEqual([]);
	});

	it('de-duplicates and caps long text', () => {
		const long = 'word '.repeat(1000);
		const [first, second] = fallbackBlockText({ a: 'Same', b: 'Same', c: long });
		expect(first).toBe('Same');
		expect(second.endsWith('…')).toBe(true);
		expect(second.length).toBeLessThanOrEqual(2001);
	});
});

describe('fallback output', () => {
	it('Markdown keeps the text and says why it is simplified', () => {
		expect(fallbackBlockMarkdown({ text: 'Keep it calm.' })).toBe(`Keep it calm.\n\n${FALLBACK_MARKDOWN_NOTE}`);
		expect(fallbackBlockMarkdown({})).toBe(FALLBACK_MARKDOWN_NOTE);
	});

	it('has the same notes in English and Czech', () => {
		expect(Object.keys(FALLBACK_STRINGS.cs)).toEqual(Object.keys(FALLBACK_STRINGS.en));
		for (const key of Object.keys(FALLBACK_STRINGS.en) as (keyof typeof FALLBACK_STRINGS.en)[]) {
			expect(FALLBACK_STRINGS.cs[key]).not.toBe(FALLBACK_STRINGS.en[key]);
			expect(FALLBACK_STRINGS.cs[key].length).toBeGreaterThan(0);
		}
	});
});
