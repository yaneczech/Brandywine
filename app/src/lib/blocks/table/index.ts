import { defineBlock } from '../define';
import { IconTable } from '$lib/icons';
import Editor from './Editor.svelte';
import Render from './Render.svelte';
import { tableData } from './model';

export default defineBlock({
	type: 'table',
	group: 'structure',
	order: 30,
	icon: IconTable,
	Render,
	Editor,
	audit(c, { empty }) {
		const { headers, rows } = tableData(c);
		if (![headers, ...rows].flat().some((cell) => cell.trim())) empty();
	},
	toMarkdown: (c, { table }) => {
		const { headers, rows } = tableData(c);
		return table(headers, rows);
	},
});
