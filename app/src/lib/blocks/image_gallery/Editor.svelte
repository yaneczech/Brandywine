<script lang="ts">
	import * as m from '$lib/paraglide/messages';
	import type { BlockEditorProps } from '../types';
	import { configFields } from '../_shared/editor';
	import FolderField from '../_shared/FolderField.svelte';

	const { block, cfg, onUpdate }: BlockEditorProps = $props();
	const { str, num, bool, set, setNum, setBool } = configFields(() => cfg, (next) => onUpdate(next));
</script>

<div class="fields">
	<FolderField label={m.be_image_folder()} value={str('folderId')} onChange={(id) => set('folderId', id)} />
	{#if block.type !== 'carousel'}
		<label class="field">
			<span>{m.be_columns()}</span>
			<input type="number" min={1} max={6} value={num('columns', 3)} oninput={e => setNum(e, 'columns')} />
		</label>
	{/if}
	<label class="field checkbox">
		<input type="checkbox" checked={bool('showCaptions', true)} onchange={e => setBool(e, 'showCaptions')} />
		<span>{m.be_show_captions()}</span>
	</label>
</div>
