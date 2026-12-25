import { defineBlock } from '../define';
import * as m from '$lib/paraglide/messages';
import { IconCards } from '$lib/icons';
import Editor from './Editor.svelte';
import Render from './Render.svelte';

export default defineBlock({
	type: 'cards',
	group: 'structure',
	order: 10,
	icon: IconCards,
	Render,
	Editor,
	audit(c, { str, arr, empty, broken, fileExists }) {
		if (!arr(c.cards).length) empty();
		for (const card of arr<{ imageUrl?: string }>(c.cards)) {
			if (str(card.imageUrl) && !fileExists(str(card.imageUrl))) broken(m.audit_what_item_image());
		}
	},
	toMarkdown: (c, { str, arr, abs }) => arr<{ title?: string; description?: string; imageUrl?: string }>(c.cards)
		.map((i) => {
			const text = [str(i.title) && `**${str(i.title)}**`, str(i.description)].filter(Boolean).join(' — ');
			return `- ${text}${str(i.imageUrl) ? ` (image: ${abs(str(i.imageUrl))})` : ''}`;
		}).join('\n'),
});
