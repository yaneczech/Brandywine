<script lang="ts">
	import * as m from '$lib/paraglide/messages';
	import type { BlockEditorProps } from '../types';
	import { configArray } from '../_shared/editor';
	import RowActions from '../_shared/RowActions.svelte';
	import ImageField from '$lib/components/admin/ImageField.svelte';
	import AssetPickerModal from '$lib/components/admin/AssetPickerModal.svelte';

	const { cfg, onUpdate }: BlockEditorProps = $props();

	type Card = { title: string; description: string; imageUrl?: string };

	// svelte-ignore state_referenced_locally
	let cards = $state<Card[]>(configArray<Card>(cfg, 'cards'));
	function updateCards(newCards: Card[]) {
		cards = newCards;
		onUpdate({ ...cfg, cards: newCards });
	}
	function patchCard(i: number, patch: Partial<Card>) {
		updateCards(cards.map((card, j) => (j === i ? { ...card, ...patch } : card)));
	}

	// Card whose image the asset picker sets
	let pickerFor = $state<number | null>(null);
</script>

<div class="list-editor">
	{#each cards as card, i (i)}
		<div class="process-row">
			<div class="step-fields">
				<input type="text" value={card.title} placeholder={m.be_title_placeholder()} aria-label={m.be_title_placeholder()}
					oninput={e => patchCard(i, { title: e.currentTarget.value })} />
				<textarea rows={2} value={card.description} placeholder={m.be_desc_placeholder()} aria-label={m.be_desc_placeholder()}
					oninput={e => patchCard(i, { description: e.currentTarget.value })}></textarea>
				<ImageField label={m.be_image()} hint={m.common_optional()} value={card.imageUrl ?? ''} compact
					onChoose={() => (pickerFor = i)} onChange={(imageUrl) => patchCard(i, { imageUrl })} />
			</div>
			<RowActions items={cards} index={i} onChange={updateCards} />
		</div>
	{/each}
	<button class="btn-add" onclick={() => updateCards([...cards, { title: '', description: '' }])}>{m.be_add_card()}</button>
</div>

<AssetPickerModal
	open={pickerFor !== null}
	mimeFilter="image"
	onPick={(imageUrl) => { if (pickerFor !== null) patchCard(pickerFor, { imageUrl }); pickerFor = null; }}
	onClose={() => (pickerFor = null)}
/>
