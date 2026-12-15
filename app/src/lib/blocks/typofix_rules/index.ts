import { defineBlock } from '../define';
import { IconTextSpellcheck } from '$lib/icons';
import { blockLanguages, brandRules } from '$lib/typofix/view';
import Editor from './Editor.svelte';
import Render from './Render.svelte';

/**
 * Typography rules for readers: the manual's Typofix rules, then the brand's
 * own rules (brand names, house style) that no rule database knows. Typofix
 * rules come from the manual-level settings, so the block, the Markdown
 * section and MCP get_typography always agree; the block stores only the
 * languages to show and its own rules.
 */
export default defineBlock({
	type: 'typofix_rules',
	group: 'brand',
	order: 125,
	icon: IconTextSpellcheck,
	Render,
	Editor,
	rendersWithoutConfig: true,
	label: { en: 'Typography rules', cs: 'Typografická pravidla' },
	description: { en: 'Typofix and your own rules', cs: 'Typofix a vlastní pravidla značky' },
	// Typofix: short summary only (the full rules are the one "Typography rules"
	// section of the export); the brand's own rules in full
	toMarkdown: (config, { typofixSummary, table }) => {
		const own = brandRules(config);
		return [
			typofixSummary(blockLanguages(config)),
			own.length ? `**Brand rules**\n\n${table(['Category', 'Rule', 'Correct', 'Wrong'], own.map((r) => [r.category ?? '', r.rule, r.correct ?? '', r.wrong ?? '']))}` : '',
		].filter(Boolean).join('\n\n');
	},
});
