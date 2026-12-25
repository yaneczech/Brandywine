<!-- Move up, move down and remove: the same three buttons for every list in a block editor. -->
<script lang="ts" generics="T">
	import * as m from '$lib/paraglide/messages';
	import { moveItem } from './editor';

	const { items, index, onChange, row = false }: {
		items: T[];
		index: number;
		onChange: (items: T[]) => void;
		/** Buttons side by side, for one-line rows */
		row?: boolean;
	} = $props();
</script>

<div class="row-actions" class:row>
	<button type="button" class="btn-ghost sm" onclick={() => onChange(moveItem(items, index, index - 1))} disabled={index === 0} aria-label={m.editor_move_up()} title={m.editor_move_up()}>↑</button>
	<button type="button" class="btn-ghost sm" onclick={() => onChange(moveItem(items, index, index + 1))} disabled={index === items.length - 1} aria-label={m.editor_move_down()} title={m.editor_move_down()}>↓</button>
	<button type="button" class="btn-ghost sm danger" onclick={() => onChange(items.filter((_, i) => i !== index))} aria-label={m.common_remove()} title={m.common_remove()}>✕</button>
</div>
