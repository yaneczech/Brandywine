import { defineBlock } from '../define';
import { IconTextSpellcheck } from '$lib/icons';
import { blockLanguages } from '$lib/typofix/view';
import Editor from './Editor.svelte';
import Render from './Render.svelte';

/**
 * Shows the manual's Typofix typesetting rules to readers. The block stores
 * nothing of its own (heading and introduction are the shared block fields):
 * rules come from the manual-level Typofix settings, so the block, the
 * Markdown section and MCP get_typography always agree.
 */
export default defineBlock({
	type: 'typofix_rules',
	group: 'brand',
	order: 125,
	icon: IconTextSpellcheck,
	Render,
	Editor,
	rendersWithoutConfig: true,
	label: { en: 'Typesetting rules (Typofix)', cs: 'Sazba podle Typofix' },
	description: { en: 'Binding rules for the manual language', cs: 'Závazná pravidla pro jazyk manuálu' },
	// Short summary only; the full rules are the one "Typography rules" section of the export
	toMarkdown: (config, { typofixSummary }) => typofixSummary(blockLanguages(config)),
});
