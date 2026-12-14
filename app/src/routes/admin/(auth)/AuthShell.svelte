<script lang="ts">
	import type { Snippet } from 'svelte';
	import * as m from '$lib/paraglide/messages';

	const {
		systemName = 'Brandywine',
		logoSrc = '/logo.svg',
		children
	}: { systemName?: string; logoSrc?: string; children: Snippet } = $props();

	const DEFAULT_LOGO = '/logo.svg';

	const taglineLines = $derived(m.auth_tagline().split(/<br\s*\/?>/));
	// Empty/missing logo falls back to the default mark.
	const resolvedLogo = $derived(logoSrc?.trim() || DEFAULT_LOGO);
	// White-labelling: the Brandywine bottle signature belongs to the default
	// brand only and must never appear alongside a custom logo.
	const showSignature = $derived(resolvedLogo === DEFAULT_LOGO);
</script>

<div class="auth-root">
	<!-- Graphic field: raspberry wine; the oversized bottle mark is a tone-on-tone
	     signature shown only for the default brand (desktop and mobile alike). -->
	<aside class="brand-panel">
		{#if showSignature}
			<div class="brand-signature" aria-hidden="true"></div>
		{/if}

		<div class="brand-panel-inner">
			<div class="brand-head">
				<img src={resolvedLogo} alt="" class="logo-mark" />
				<p class="brand-name">{systemName}</p>
			</div>

			<p class="brand-tagline">
				{#each taglineLines as line, i (i)}{#if i}<br />{/if}{line}{/each}
			</p>

			<div class="brand-meta">
				<span>Open-source</span><span>Apache 2.0</span>
			</div>
		</div>
	</aside>

	<!-- Pearl form side -->
	<main class="form-panel">
		<div class="form-inner">
			{@render children()}
		</div>
	</main>
</div>
