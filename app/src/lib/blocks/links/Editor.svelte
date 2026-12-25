<script lang="ts">
	import * as m from '$lib/paraglide/messages';
	import type { BlockEditorProps } from '../types';
	import { configArray } from '../_shared/editor';
	import RowActions from '../_shared/RowActions.svelte';

	const { cfg, onUpdate }: BlockEditorProps = $props();

	type LinkItem = { title: string; url: string; description?: string };

	// svelte-ignore state_referenced_locally
	let linkItems = $state<LinkItem[]>(configArray<LinkItem>(cfg, 'items'));
	function updateLinks(items: LinkItem[]) {
		linkItems = items;
		onUpdate({ ...cfg, items: items });
	}
</script>

<div class="list-editor">
	{#each linkItems as item, i (i)}
		<div class="process-row">
			<div class="step-num">{i + 1}</div>
			<div class="step-fields">
				<div class="inline-pair">
					<input type="text" value={item.title} placeholder={m.be_link_title()}
						oninput={e => updateLinks(linkItems.map((x, j) => j === i ? { ...x, title: (e.target as HTMLInputElement).value } : x))} />
					<input type="text" value={item.url} placeholder="https://…"
						oninput={e => updateLinks(linkItems.map((x, j) => j === i ? { ...x, url: (e.target as HTMLInputElement).value } : x))} />
				</div>
				<input type="text" value={item.description ?? ''} placeholder={m.be_link_desc()}
					oninput={e => updateLinks(linkItems.map((x, j) => j === i ? { ...x, description: (e.target as HTMLInputElement).value } : x))} />
			</div>
			<RowActions items={linkItems} index={i} onChange={updateLinks} />
		</div>
	{/each}
	<button class="btn-add" onclick={() => updateLinks([...linkItems, { title: '', url: '' }])}>{m.be_add_link()}</button>
</div>
