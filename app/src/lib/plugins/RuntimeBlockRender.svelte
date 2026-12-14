<!--
  Public view of a runtime-plugin block: HTML rendered on the server by the
  plugin (server.js render or the manifest template), or the plugin's custom
  element. The plugin is trusted code installed by an admin.
-->
<script lang="ts">
	import type { BlockRenderProps } from '$lib/blocks/types';
	import { elementHtml, renderTemplate, runtimeBlockSpec } from './runtime';
	import PluginFallbackRender from './PluginFallbackRender.svelte';

	const { block, html }: BlockRenderProps = $props();
	const spec = $derived(runtimeBlockSpec(block.type));
	const markup = $derived(
		// A plugin's server render may return a non-string; treat it like no output
		typeof html === 'string' ? html : (spec?.template ? renderTemplate(spec.template, block.config) : spec?.element ? elementHtml(spec.element, block.config) : '')
	);
</script>

{#if markup.trim()}
	<!-- eslint-disable-next-line svelte/no-at-html-tags -- output of an admin-installed plugin; template values are escaped -->
	<div class="runtime-block">{@html markup}</div>
{:else}
	<!-- The plugin produced nothing (e.g. its render failed and it has no template): keep the text readable -->
	<PluginFallbackRender type={block.type} config={block.config} inactive={false} />
{/if}
