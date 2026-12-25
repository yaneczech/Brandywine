<!--
  Declares the brand fonts from the Typography module (@font-face for uploaded
  files, <link> for hosted ones) so type specimens render in the real face.
-->
<script lang="ts">
	import type { FontFileRow, FontRow } from '../types';
	import { fontFaces } from '$lib/manual/font-faces';

	const { fontRows, fontFileRows }: { fontRows: FontRow[]; fontFileRows: FontFileRow[] } = $props();

	function externalStylesheetUrl(value: string | null): string | null {
		if (!value) return null;
		try {
			const url = new URL(value);
			return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : null;
		} catch {
			return null;
		}
	}

	const css = $derived(
		fontRows
			.filter((font) => !font.sourceUrl) // external URL — injected via <link>
			.map((font) => fontFaces(font, fontFileRows.filter((f) => f.fontId === font.id)))
			.filter(Boolean)
			.join('\n')
	);
	const externalStylesheets = $derived(
		fontRows
			.map((font) => externalStylesheetUrl(font.sourceUrl))
			.filter((href, index, all): href is string => Boolean(href) && all.indexOf(href) === index)
	);
</script>

<svelte:head>
	{#if css}
		<!-- eslint-disable-next-line svelte/no-at-html-tags -- CSS is generated from escaped, validated font metadata. -->
		{@html `<style>${css}</style>`}
	{/if}
	{#each externalStylesheets as href (href)}
		<link rel="stylesheet" {href} />
	{/each}
</svelte:head>
