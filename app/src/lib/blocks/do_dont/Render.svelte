<script lang="ts">
	import type { BlockRenderProps } from '../types';
	import { assetSrc } from '../_shared/assets';
	import { IconCheck, IconX, IconAlertTriangle } from '$lib/icons';
	import { useManualStrings } from '$lib/manual/ui-strings';
	import { normalizeItems, imageAltText } from './model';

	const { block }: BlockRenderProps = $props();
	const strings = useManualStrings();
	const t = $derived(strings());
	const items = $derived(normalizeItems(block.config.items));
</script>

{#if items.length}
	<ul class="do-dont-grid">
		{#each items as item, i (i)}
			{@const label = item.type === 'do' ? t.do : item.type === 'dont' ? t.dont : t.conditional}
			<li class="do-dont-item" class:is-do={item.type === 'do'} class:is-dont={item.type === 'dont'} class:is-conditional={item.type === 'conditional'} class:has-image={!!item.imageUrl}>
				{#if item.imageUrl}
					<figure class="dd-media" style={item.imageBg ? `background:${item.imageBg}` : ''}>
						<img src={assetSrc(item.imageUrl)} alt={imageAltText(item)} loading="lazy" decoding="async" />
						{#if item.type === 'dont'}<span class="dd-strike" aria-hidden="true"></span>{/if}
					</figure>
				{/if}
				<div class="dd-body">
					<span class="do-dont-badge">
						{#if item.type === 'do'}<IconCheck size={12} stroke={2.5} />{:else if item.type === 'dont'}<IconX size={12} stroke={2.5} />{:else}<IconAlertTriangle size={12} stroke={2.5} />{/if}{label}
					</span>
					{#if item.text}<p class="dd-rule">{item.text}</p>{/if}
					{#if item.context}<p class="dd-context">{item.context}</p>{/if}
					{#if item.alternativeLabel || item.alternativeUrl}
						<p class="dd-alt">
							<span class="dd-alt-label">{t.approvedAlternative}:</span>
							{#if item.alternativeUrl}<a href={assetSrc(item.alternativeUrl)}>{item.alternativeLabel || item.alternativeUrl}</a>{:else}{item.alternativeLabel}{/if}
						</p>
					{/if}
				</div>
			</li>
		{/each}
	</ul>
{/if}

<style>
	.do-dont-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 240px), 1fr)); gap: 32px 20px; margin: 0; padding: 0; list-style: none; }
	.do-dont-item { display: flex; flex-direction: column; gap: 16px; font-size: var(--text-md); line-height: 1.55; min-width: 0; overflow-wrap: anywhere; }
	.do-dont-item:not(.has-image) {
		padding: 16px;
		border-top: 1px solid var(--manual-border);
	}
	/* Text-only "don't": soft red tint over the whole item, label with ×; the text is never struck through */
	.do-dont-item.is-dont:not(.has-image) {
		border-top-color: var(--manual-danger);
		background: color-mix(in srgb, var(--manual-danger) 6%, transparent);
	}
	.do-dont-item.is-conditional:not(.has-image) { border-top-style: dashed; border-top-color: var(--manual-ink); }
	.dd-body { padding: 0; }
	.dd-media { position: relative; margin: 0; aspect-ratio: 4/3; background: #fff; border-radius: var(--manual-radius); box-shadow: inset 0 0 0 1px color-mix(in srgb, #000 7%, transparent); overflow: hidden; }
	.dd-media img { width: 100%; height: 100%; object-fit: contain; padding: 10%; }
	.dd-strike { position: absolute; inset: 0; background: linear-gradient(to top right, transparent calc(50% - 1px), var(--manual-danger) calc(50% - .5px), var(--manual-danger) calc(50% + .5px), transparent calc(50% + 1px)); pointer-events: none; }
	.do-dont-item p { margin: 0; }
	.dd-context { margin-top: 6px !important; color: color-mix(in srgb, var(--manual-ink) 72%, transparent); font-size: var(--text-sm); }
	.dd-alt { margin-top: 10px !important; font-size: var(--text-sm); }
	.dd-alt-label { font-weight: 500; }
	.dd-alt a { color: inherit; text-decoration: underline; text-underline-offset: 2px; }
	.do-dont-badge {
		display: inline-flex; align-items: center; gap: 4px; margin-bottom: 8px;
		color: var(--manual-ink); font-size: var(--manual-label-size); font-weight: 500;
		text-transform: uppercase; letter-spacing: var(--manual-label-tracking);
	}
	.is-dont .do-dont-badge { color: var(--manual-danger); }
</style>
