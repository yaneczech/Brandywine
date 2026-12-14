<!--
  Stand-in for a block nothing can render: its plugin is disabled or removed
  (`inactive`), or an active plugin produced no markup. Shows the block's text
  so the published page stays readable, plus a short note. The block type
  stays in a data attribute for whoever traces the integration problem.
-->
<script lang="ts">
	import { manualStrings, useManualStrings } from '$lib/manual/ui-strings';
	import { FALLBACK_STRINGS, fallbackBlockText } from './fallback';

	const { type, config, inactive = true }: {
		type: string;
		config: Record<string, unknown> | null | undefined;
		/** true: the block's plugin is not active; false: it is active but rendered nothing */
		inactive?: boolean;
	} = $props();

	const strings = useManualStrings();
	const t = $derived(FALLBACK_STRINGS[strings() === manualStrings('cs') ? 'cs' : 'en']);
	const pieces = $derived(fallbackBlockText(config));
</script>

<div class="plugin-fallback" data-block-type={type}>
	{#each pieces as piece, i (i)}
		<p class="plugin-fallback-text">{piece}</p>
	{/each}
	{#if inactive || !pieces.length}
		<p class="plugin-fallback-note" role="note">{inactive ? t.inactive : t.unavailable}</p>
	{/if}
</div>

<style>
	.plugin-fallback { display: flex; flex-direction: column; gap: var(--space-3); }
	.plugin-fallback-text { margin: 0; white-space: pre-line; }
	.plugin-fallback-note { margin: 0; color: var(--color-muted); font-size: var(--text-sm); }
</style>
