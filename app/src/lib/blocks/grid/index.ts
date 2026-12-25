import { defineBlock } from '../define';
import { IconGridDots } from '$lib/icons';
import Editor from './Editor.svelte';
import Render from './Render.svelte';
import { gridFormatLabel, gridSpec } from './model';

export default defineBlock({
	type: 'grid',
	group: 'brand',
	order: 90,
	icon: IconGridDots,
	Render,
	Editor,
	rendersWithoutConfig: true,
	toMarkdown: (c, { str }) => {
		const spec = gridSpec(c);
		const { top, right, bottom, left } = spec.margins;
		const margins = new Set([top, right, bottom, left]).size === 1 ? top : `${top} / ${right} / ${bottom} / ${left}`;
		const format = gridFormatLabel(spec);
		return `Layout grid: ${c.columns ?? 12} columns, gutter ${c.gutter ?? 24}, margins ${margins} ${spec.unit}${format ? `, format ${format}` : ''}.${str(c.description) ? ` ${str(c.description)}` : ''}`;
	},
});
