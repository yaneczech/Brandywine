import { defineBlock } from '../define';
import { IconChartRadar } from '$lib/icons';
import Editor from './Editor.svelte';
import Render from './Render.svelte';
import { chartEntries } from './data';

export default defineBlock({
	type: 'chart',
	group: 'brand',
	order: 150,
	icon: IconChartRadar,
	Render,
	Editor,
	audit(c, { empty }) {
		if (!chartEntries(c.data).length) empty();
	},
	toMarkdown: (c, { str }) => str(c.data).split('\n').filter(Boolean).map((l) => `- ${l.trim()}`).join('\n'),
});
