<script lang="ts">
	import * as m from '$lib/paraglide/messages';
	import { getLocale } from '$lib/paraglide/runtime';
	import type { BlockEditorProps } from '../types';
	import { configArray, moveItem } from '../_shared/editor';
	import { IconPhoto } from '$lib/icons';
	import AssetPickerModal from '$lib/components/admin/AssetPickerModal.svelte';
	import { usageState, safeBackground, type UsageItem, type UsageState } from './model';

	const { cfg, onUpdate, brandColors }: BlockEditorProps = $props();

	// Inline strings: this block's editor labels (en/cs) live here, not in the shared message files
	const L = {
		en: {
			state: 'Status', do: '✅ Use', dont: "❌ Don't use", conditional: '⚠️ Only under this condition',
			rule: 'Short rule', context: 'Context or condition (optional)',
			alt: 'Image alt text', altHint: 'Describe what the image shows. Leave empty if it only repeats the rule.',
			bg: 'Image background', bgNone: 'Default (white)',
			altLabel: 'Approved alternative (optional)', altUrl: 'Alternative link or file (optional)',
			moveDown: 'Move down', item: 'Example', remove: 'Remove example',
		},
		cs: {
			state: 'Stav', do: '✅ Použijte', dont: '❌ Nepoužívejte', conditional: '⚠️ Jen za této podmínky',
			rule: 'Stručné pravidlo', context: 'Kontext nebo podmínka (volitelné)',
			alt: 'Alternativní text obrázku', altHint: 'Popište, co obrázek ukazuje. Nechte prázdné, pokud jen opakuje pravidlo.',
			bg: 'Pozadí obrázku', bgNone: 'Výchozí (bílé)',
			altLabel: 'Schválená alternativa (volitelné)', altUrl: 'Odkaz nebo soubor alternativy (volitelné)',
			moveDown: 'Posunout dolů', item: 'Příklad', remove: 'Odebrat příklad',
		},
	} as const;
	const t = $derived(L[(getLocale() as 'en' | 'cs') === 'cs' ? 'cs' : 'en']);

	// Items stay raw so unknown fields of older/hand-edited records survive a save
	type Raw = Partial<UsageItem> & Record<string, unknown>;
	// svelte-ignore state_referenced_locally
	let items = $state<Raw[]>(configArray<Raw>(cfg, 'items'));
	function update(next: Raw[]) {
		items = next;
		onUpdate({ ...cfg, items: next });
	}
	function patch(i: number, p: Raw) {
		update(items.map((x, j) => (j === i ? { ...x, ...p } : x)));
	}
	const val = (e: Event) => (e.target as HTMLInputElement | HTMLSelectElement).value;

	// Asset picker: `dd:<index>` targets the example image of that item
	let pickerOpen = $state(false);
	let pickerIndex = $state(0);
	function openPicker(i: number) { pickerIndex = i; pickerOpen = true; }
	function onAssetPick(url: string) {
		patch(pickerIndex, { imageUrl: url });
		pickerOpen = false;
	}
</script>

<div class="list-editor">
	{#each items as item, i (i)}
		{@const state = usageState(item.type)}
		{@const bg = safeBackground(item.imageBg)}
		<div class="dd-card">
			<div class="list-row dd-row">
				<select value={state} aria-label={`${t.item} ${i + 1}: ${t.state}`}
					onchange={(e) => patch(i, { type: val(e) as UsageState })}>
					<option value="do">{t.do}</option>
					<option value="dont">{t.dont}</option>
					<option value="conditional">{t.conditional}</option>
				</select>
				<button type="button" class="btn-ghost sm" onclick={() => update(moveItem(items, i, i - 1))} disabled={i === 0} aria-label={m.editor_move_up()}>↑</button>
				<button type="button" class="btn-ghost sm" onclick={() => update(moveItem(items, i, i + 1))} disabled={i === items.length - 1} aria-label={t.moveDown}>↓</button>
				<button type="button" class="btn-ghost sm danger" onclick={() => update(items.filter((_, j) => j !== i))} aria-label={`${t.remove} ${i + 1}`}>✕</button>
			</div>
			<input type="text" value={item.text ?? ''} placeholder={m.be_desc_placeholder()} aria-label={t.rule}
				oninput={(e) => patch(i, { text: val(e) })} />
			<input type="text" value={item.context ?? ''} placeholder={t.context} aria-label={t.context}
				oninput={(e) => patch(i, { context: val(e) })} />

			<div class="list-row">
				{#if item.imageUrl}
					<button type="button" class="dd-thumb" style={bg ? `background:${bg}` : ''} onclick={() => openPicker(i)} title={m.be_change_image()} aria-label={m.be_change_image()}>
						<img src={item.imageUrl} alt="" />
					</button>
					<button type="button" class="btn-ghost sm" onclick={() => patch(i, { imageUrl: '', imageAlt: undefined, imageBg: undefined })} aria-label={m.be_remove_image()} title={m.be_remove_image()}>⌫</button>
				{:else}
					<button type="button" class="btn-pick" onclick={() => openPicker(i)} title={m.be_add_image_example()} aria-label={m.be_add_image_example()}><IconPhoto size={14} /></button>
				{/if}
			</div>
			{#if item.imageUrl}
				<label class="field">
					<span>{t.alt}</span>
					<input type="text" value={item.imageAlt ?? item.text ?? ''} aria-describedby={`dd-alt-hint-${i}`}
						oninput={(e) => patch(i, { imageAlt: val(e) })} />
					<small id={`dd-alt-hint-${i}`} class="muted">{t.altHint}</small>
				</label>
				<label class="field">
					<span>{t.bg}</span>
					<select value={bg} onchange={(e) => patch(i, { imageBg: val(e) || undefined })}>
						<option value="">{t.bgNone}</option>
						{#each brandColors as bc (bc.id)}<option value={bc.hex}>{bc.name} · {bc.hex}</option>{/each}
					</select>
				</label>
			{/if}
			<input type="text" value={item.alternativeLabel ?? ''} placeholder={t.altLabel} aria-label={t.altLabel}
				oninput={(e) => patch(i, { alternativeLabel: val(e) })} />
			<input type="text" value={item.alternativeUrl ?? ''} placeholder={t.altUrl} aria-label={t.altUrl}
				oninput={(e) => patch(i, { alternativeUrl: val(e) })} />
		</div>
	{/each}
	<button type="button" class="btn-add" onclick={() => update([...items, { type: 'do', text: '' }])}>{m.be_add_item()}</button>
</div>

<AssetPickerModal
	open={pickerOpen}
	mimeFilter="image"
	onPick={(url) => onAssetPick(url)}
	onClose={() => (pickerOpen = false)}
/>

<style>
	.dd-card { display: flex; flex-direction: column; gap: 8px; padding: 10px; border: 1px solid var(--color-border); border-radius: var(--radius); }
	.dd-row { flex-wrap: wrap; }
	.dd-row select { flex: 1 1 180px; min-width: 0; }
	.dd-thumb { width: 44px; height: 44px; flex: 0 0 auto; padding: 2px; border: 1px solid var(--color-border); border-radius: var(--radius); background: #fff; cursor: pointer; }
	.dd-thumb img { width: 100%; height: 100%; object-fit: contain; }
</style>
