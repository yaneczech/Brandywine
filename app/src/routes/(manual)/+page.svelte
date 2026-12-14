<script lang="ts">
	import type { PageData } from './$types';
	import BlockRenderer from '$lib/components/manual/BlockRenderer.svelte';
	import ManualHero from '$lib/components/manual/ManualHero.svelte';
	import PageCards from '$lib/components/manual/PageCards.svelte';
	import * as m from '$lib/paraglide/messages';
	import { toManualLanguage } from '$lib/manual/ui-strings';
	import { pageNumbers } from '$lib/manual/numbering';
	import { contrastRatio } from '$lib/ui/contrast';
	import { IconArrowRight } from '$lib/icons';

	const { data }: { data: PageData } = $props();

	type ManualPage = {
		id: string;
		parentId: string | null;
		title: string;
		slug: string;
		description: string | null;
		sortOrder: number;
		enabled: boolean;
		isLanding: boolean;
		featureImage: string | null;
		cardImage: string | null;
		bgColor: string | null;
		textColor: string | null;
	};

	const brand = $derived(data.settings);
	const chapterNumbers = $derived(brand?.manualNumbering ? pageNumbers(data.pages ?? [], data.sectionCounts ?? {}) : new Map<string, string>());
	const brandName = $derived(brand?.name ?? 'Brand Manual');
	const manualLanguage = $derived(toManualLanguage(brand?.defaultLanguage));
	const pages = $derived((data.pages ?? []) as ManualPage[]);
	const topLevelPages = $derived(
		pages
			.filter(p => p.enabled && !p.isLanding && !p.parentId)
			.sort((a, b) => a.sortOrder - b.sortOrder || a.title.localeCompare(b.title))
	);
	const hasBlocks = $derived((data.blocks?.length ?? 0) > 0);
	const isCover = $derived(!!data.landing && !hasBlocks && topLevelPages.length === 0);

	// ── Cover ────────────────────────────────────────────────────────────────
	// Type is sized to the longest word so the name fills the measure without
	// ever breaking mid-word on a reasonable name; very long words still wrap.
	const longestWord = $derived(Math.max(4, ...brandName.split(/\s+/).map(w => [...w].length)));
	const coverTitle = $derived(data.landing?.title?.trim() || '');
	const coverSubtitle = $derived(coverTitle && coverTitle.toLowerCase() !== brandName.trim().toLowerCase() ? coverTitle : null);
	const coverDescription = $derived(data.landing?.description || m.manual_hero_desc_fallback({}, { locale: manualLanguage }));

	function assetSrc(path: string | null | undefined): string | null {
		if (!path) return null;
		if (/^(https?:)?\/\//.test(path) || path.startsWith('/')) return path;
		return `/uploads/${path.replace(/^\/+/, '')}`;
	}
	function readable(bg: string): string {
		return contrastRatio('#FFFFFF', bg) >= contrastRatio('#111111', bg) ? '#FFFFFF' : '#111111';
	}
	const coverImage = $derived(assetSrc(data.landing?.featureImage));
	const coverStyle = $derived.by(() => {
		const parts = [`--cover-chars:${longestWord}`];
		const bg = data.landing?.bgColor;
		// A colour set on the landing page wins over the theme accent
		if (bg) parts.push(`--cover-bg:${bg}`, `--cover-fg:${data.landing?.textColor || readable(bg)}`);
		else if (coverImage) parts.push('--cover-fg:#FFFFFF');
		if (coverImage) {
			const mode = data.landing?.heroBgSize ?? 'cover';
			parts.push(`--cover-image:url("${coverImage.replace(/"/g, '%22')}")`);
			parts.push(`--cover-size:${mode === 'tile' ? 'auto' : mode}`, `--cover-repeat:${mode === 'tile' ? 'repeat' : 'no-repeat'}`);
		}
		return parts.join(';');
	});
</script>

{#if isCover && data.landing}
	<section class="cover" class:has-img={!!coverImage} style={coverStyle} aria-labelledby="cover-title">
		<div class="cover-head">
			<span class="cover-rule" aria-hidden="true"></span>
			{#if coverSubtitle}<p class="cover-kicker">{coverSubtitle}</p>{/if}
		</div>
		<h1 class="cover-title" id="cover-title">{brandName}</h1>
		<div class="cover-foot">
			<p class="cover-desc">{coverDescription}</p>
			<p class="cover-status">{m.manual_empty_sections({}, { locale: manualLanguage })}</p>
		</div>
	</section>
{:else if data.landing}
	<div class="landing">
		<ManualHero
			size="landing"
			title={data.landing.title || brandName}
			description={data.landing.description || m.manual_hero_desc_fallback({}, { locale: manualLanguage })}
			featureImage={data.landing.featureImage}
			heroBgSize={data.landing.heroBgSize}
			bgColor={data.landing.bgColor}
			textColor={data.landing.textColor}
		/>

		<div class="landing-body">
			{#if hasBlocks}
				{#if topLevelPages.length > 0}
					<nav class="chapters" aria-label={brandName}>
						<ol class="chapter-list">
							{#each topLevelPages as p, i (p.id)}
								{@const img = assetSrc(p.cardImage || p.featureImage)}
								{@const preview = img ? null : data.previews?.[p.id] ?? null}
								<li>
									<a href="/{p.slug}" class="chapter">
										<span
											class="ch-thumb"
											class:has-color={!!p.bgColor}
											style={p.bgColor ? `--thumb-bg:${p.bgColor};--thumb-fg:${p.textColor || readable(p.bgColor)}` : ''}
											aria-hidden="true"
										>
											{#if img}
												<img src={img} alt="" loading="lazy" decoding="async" />
											{:else if preview?.kind === 'colors'}
												<span class="ch-swatches">{#each preview.swatches as hex, si (si)}<span style="background:{hex}"></span>{/each}</span>
											{:else if preview?.kind === 'type'}
												<span class="ch-glyph" style={preview.fontName ? `font-family:'${preview.fontName.replace(/'/g, '')}', var(--manual-font)` : ''}>Aa</span>
											{:else if preview?.kind === 'image'}
												<img class:contain={preview.contain} src={assetSrc(preview.src)} alt="" loading="lazy" decoding="async" />
											{:else}
												<span class="ch-glyph ch-initial">{p.title.trim().charAt(0)}</span>
											{/if}
										</span>
										<span class="ch-text">
											<span class="ch-num">{chapterNumbers.get(p.id) ?? String(i + 1).padStart(2, '0')}</span>
											<span class="ch-title">{p.title}</span>
											{#if p.description}<span class="ch-desc">{p.description}</span>{/if}
										</span>
										<span class="ch-arrow" aria-hidden="true"><IconArrowRight size={22} stroke={1.6} /></span>
									</a>
								</li>
							{/each}
						</ol>
					</nav>
				{/if}
				<div class="blocks">
					{#each data.blocks as block (block.id)}
						<BlockRenderer {block}
							colorRows={data.colorRows ?? []}
							paletteRows={data.paletteRows ?? []}
							fontRows={data.fontRows ?? []}
							styleRows={data.styleRows ?? []}
							fontFileRows={data.fontFileRows ?? []}
							assetRows={data.assetRows ?? []}
							typofixRules={data.typofixRules ?? null}
							html={data.runtimeHtml?.[block.id]}
						/>
					{/each}
				</div>
			{:else}
				<PageCards pages={topLevelPages} previews={data.previews} numbers={chapterNumbers} variant="landing" layout={brand?.manualLandingLayout ?? 'grid'} />
			{/if}
		</div>
	</div>
{:else}
	<div class="landing-body">
		<p class="empty">{m.manual_not_configured({}, { locale: manualLanguage })}</p>
	</div>
{/if}

<style>
	/* ── Cover: the fresh manual as a typeset book cover ───────────────────── */
	.cover {
		--cover-bg: var(--manual-ground, var(--manual-brand));
		--cover-fg: var(--manual-on-ground, #fff);
		--cover-pad: clamp(20px, 4vw, 56px);
		position: relative;
		isolation: isolate;
		display: grid;
		grid-template-rows: auto 1fr auto;
		gap: clamp(32px, 6vh, 72px);
		min-height: clamp(520px, calc(100dvh - var(--manual-topbar) - 2 * var(--manual-page-pad)), 980px);
		margin: var(--manual-page-pad);
		margin-top: clamp(8px, 1.5vw, 20px);
		padding: var(--cover-pad);
		overflow: hidden;
		border-radius: var(--manual-radius);
		background: var(--cover-bg);
		color: var(--cover-fg);
	}
	.cover.has-img::before {
		content: '';
		position: absolute;
		inset: 0;
		z-index: -2;
		background: var(--cover-image) center / var(--cover-size, cover) var(--cover-repeat, no-repeat);
	}
	.cover.has-img::after {
		content: '';
		position: absolute;
		inset: 0;
		z-index: -1;
		background: linear-gradient(180deg, rgba(0,0,0,.18), rgba(0,0,0,.6));
	}
	.cover-head { display: flex; flex-direction: column; gap: 16px; }
	.cover-rule {
		display: block;
		height: 1px;
		background: currentColor;
		opacity: .5;
	}
	.cover-kicker,
	.cover-status {
		margin: 0;
		font-size: var(--manual-label-size, .6875rem);
		font-weight: 600;
		letter-spacing: var(--manual-label-tracking, .08em);
		text-transform: uppercase;
	}
	.cover-title {
		align-self: end;
		margin: 0;
		max-width: 100%;
		/* Fill the measure: ~.6em per glyph, capped so short names stay a cover, not a poster */
		font-size: clamp(3rem, calc((100vw - 2 * var(--manual-page-pad) - 2 * var(--cover-pad)) / (var(--cover-chars) * .62)), 15rem);
		font-family: var(--manual-font-heading, var(--manual-font));
		font-weight: var(--manual-display-weight, 500);
		line-height: .9;
		letter-spacing: calc(var(--manual-heading-tracking, 0em) * 1.3);
		overflow-wrap: anywhere;
		hyphens: auto;
		text-wrap: balance;
	}
	.cover-foot {
		display: grid;
		grid-template-columns: minmax(0, 1fr) auto;
		align-items: end;
		gap: 16px 48px;
		padding-top: 16px;
		border-top: 1px solid color-mix(in srgb, currentColor 50%, transparent);
	}
	.cover-desc {
		max-width: 46ch;
		margin: 0;
		font-size: var(--text-lg);
		line-height: 1.45;
		text-wrap: pretty;
	}
	.cover-status { text-align: right; opacity: .8; max-width: 32ch; }

	/* ── Populated home ────────────────────────────────────────────────────── */
	.landing { width: 100%; }
	.landing-body {
		width: 100%;
		max-width: 1440px;
		padding: 0 var(--manual-page-pad) clamp(72px, 9vw, 128px);
	}
	/* Chapter index: the contents page, set between masthead and content */
	.chapters { margin-bottom: clamp(56px, 7vw, 96px); }
	.chapter-list {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		column-gap: clamp(24px, 3vw, 48px);
		margin: 0;
		padding: 0;
		list-style: none;
		border-bottom: 1px solid var(--manual-border);
	}
	.chapter-list li { display: flex; min-width: 0; border-top: 1px solid var(--manual-border-strong); }
	.chapter {
		position: relative;
		isolation: isolate;
		display: grid;
		grid-template-columns: auto minmax(0, 1fr) auto;
		align-items: center;
		gap: 20px;
		flex: 1;
		min-width: 0;
		/* No vertical padding: the thumbnail touches the row's top and bottom edge */
		padding: 0;
		color: var(--manual-ink);
		text-decoration: none;
	}
	/* Hover tint for the whole row. It is painted on a layer behind the content.
	   It starts at the left edge, where the thumbnail is flush, and bleeds 8px
	   past the right side, so the row size and the text position do not change
	   on hover. */
	.chapter::before {
		content: '';
		position: absolute;
		inset: 0 -8px 0 0;
		z-index: -1;
		border-radius: var(--manual-radius);
		background: color-mix(in srgb, var(--manual-ink) 5%, transparent);
		opacity: 0;
		transition: opacity .2s ease;
		pointer-events: none;
	}
	.chapter:hover::before { opacity: 1; }
	.chapter:focus-visible { outline-offset: 4px; }
	.ch-thumb {
		--thumb-bg: var(--manual-stage);
		--thumb-fg: var(--manual-brand);
		position: relative;
		display: grid;
		place-items: center;
		/* Fixed 4:3 box (168 x 126). Fixed size keeps long text from resizing it. */
		width: 168px;
		height: 126px;
		aspect-ratio: 4 / 3;
		align-self: start;
		overflow: hidden;
		border-radius: var(--manual-radius) 0 0 var(--manual-radius);
		background: var(--thumb-bg);
		color: var(--thumb-fg);
	}
	.ch-thumb img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; transition: transform .4s var(--manual-ease); }
	.ch-thumb img.contain { inset: 14% 18%; width: 64%; height: 72%; object-fit: contain; }
	.chapter:hover .ch-thumb img { transform: scale(1.05); }
	.ch-swatches { position: absolute; inset: 0; display: flex; }
	.ch-swatches span { flex: 1; }
	.ch-glyph {
		font-family: var(--manual-font-heading, var(--manual-font));
		font-size: 2rem;
		font-weight: 500;
		line-height: 1;
		letter-spacing: 0em;
	}
	.ch-thumb:not(.has-color) .ch-glyph:not(.ch-initial) { color: var(--manual-ink); }
	.ch-initial { font-size: 2.75rem; font-weight: var(--manual-display-weight, 500); letter-spacing: 0; }
	/* Text is clamped (title 2 lines, description 2) so normal content never
	   outgrows the thumbnail height; min-width 0 lets long words wrap. */
	.ch-text { display: flex; flex-direction: column; gap: 4px; min-width: 0; }
	.ch-num {
		line-height: 1.2;
		color: var(--manual-muted);
		font-size: var(--manual-label-size, .6875rem);
		font-weight: 600;
		letter-spacing: var(--manual-label-tracking, .08em);
		font-variant-numeric: tabular-nums;
	}
	.ch-title {
		font-family: var(--manual-font-heading, var(--manual-font));
		font-size: clamp(1.25rem, 1.7vw, 1.625rem);
		font-weight: var(--manual-display-weight, 500);
		line-height: 1.15;
		letter-spacing: var(--manual-heading-tracking, 0em);
		overflow-wrap: anywhere;
		hyphens: auto;
		text-wrap: balance;
		display: -webkit-box;
		-webkit-line-clamp: 2;
		line-clamp: 2;
		-webkit-box-orient: vertical;
		overflow: hidden;
	}
	.ch-desc {
		display: -webkit-box;
		-webkit-line-clamp: 2;
		line-clamp: 2;
		-webkit-box-orient: vertical;
		overflow: hidden;
		overflow-wrap: anywhere;
		color: var(--manual-muted);
		font-size: var(--text-sm);
		line-height: 1.4;
	}
	.ch-arrow {
		display: grid;
		color: var(--manual-muted);
		transition: color .2s ease, transform .2s var(--manual-ease);
	}
	.chapter:hover .ch-arrow { color: var(--manual-brand); transform: translateX(3px); }
	@media (prefers-reduced-motion: reduce) {
		.chapter::before { transition: none; }
	}
	.blocks {
		display: flex;
		flex-direction: column;
		gap: clamp(3.5rem, 6vw, 5.5rem);
		container-type: inline-size;
		container-name: manual-blocks;
	}
	.empty {
		margin: 0;
		padding: clamp(48px, 10vw, 120px) 0;
		border-top: 1px solid var(--manual-border-strong);
		color: var(--manual-muted);
		font-size: var(--text-xl);
		max-width: 40ch;
	}
	.landing-body:has(> .empty) { padding-top: 48px; }

	@media (max-width: 680px) {
		.cover { gap: 32px; min-height: calc(100svh - var(--manual-topbar) - 32px); }
		.cover-foot { grid-template-columns: 1fr; }
		.cover-status { text-align: left; }
	}
	@media (max-width: 900px) {
		.landing-body { padding: 0 16px 72px; }
		.chapter-list { grid-template-columns: 1fr; }
		.chapters { margin-bottom: 56px; }
		.chapter { gap: 16px; padding: 0; }
		.ch-thumb { width: 112px; height: 84px; }
		.ch-text { gap: 2px; }
		.ch-title { font-size: 1.125rem; }
		.ch-desc { -webkit-line-clamp: 1; line-clamp: 1; }
		.ch-glyph { font-size: 1.625rem; }
		.ch-initial { font-size: 2.25rem; }
	}
	@media print {
		.cover { min-height: 0; margin: 0; }
	}
</style>
