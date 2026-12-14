<script lang="ts">
	import { getLocale } from '$lib/paraglide/runtime';
	import { IconArrowLeft } from '$lib/icons';
	import { HELP_ARTICLES, getArticle, helpHref, normalizeLocale } from '$lib/help/articles';

	const { data } = $props();

	const locale = $derived(normalizeLocale(getLocale()));
	const article = $derived(getArticle(data.id)!);
	const t = $derived(locale === 'cs'
		? { back: 'Veškerá nápověda', guides: 'Návody', note: 'Tento návod můžete nechat otevřený v další záložce vedle editoru.' }
		: { back: 'All help', guides: 'Guides', note: 'You can keep this guide open in another tab next to the editor.' });
</script>

<svelte:head><title>{article.title[locale]} · Brandywine</title></svelte:head>

<div class="ap help-article">
	<a class="back" href={helpHref()}><IconArrowLeft size={14} stroke={1.5} /> {t.back}</a>

	<div class="layout">
		<article>
			<h1 class="ap-title">{article.title[locale]}</h1>
			<p class="ap-sub">{article.summary[locale]}</p>
			{#each article.sections[locale] as section (section.heading)}
				<section>
					<h2>{section.heading}</h2>
					{#each section.body as paragraph, i (i)}<p>{paragraph}</p>{/each}
					{#if section.links?.length}
						<ul>
							{#each section.links as link (link.href)}
								<li><a href={link.href}>{link.label}</a></li>
							{/each}
						</ul>
					{/if}
				</section>
			{/each}
			<p class="note">{t.note}</p>
		</article>

		<nav class="toc" aria-label={t.guides}>
			<h2 class="toc-title">{t.guides}</h2>
			<ul>
				{#each HELP_ARTICLES as a (a.id)}
					<li><a href={helpHref(a.id)} aria-current={a.id === article.id ? 'page' : undefined}>{a.title[locale]}</a></li>
				{/each}
			</ul>
		</nav>
	</div>
</div>

<style>
	.back { display: inline-flex; align-items: center; gap: 6px; min-height: var(--touch-target-sm); margin-bottom: var(--space-3); font-size: var(--text-sm); color: var(--color-text-secondary); }
	.layout { display: grid; gap: var(--space-6); grid-template-columns: minmax(0, 1fr); }
	/* Beside the editor on desktop, one column on phones */
	@media (min-width: 901px) { .layout { grid-template-columns: minmax(0, 1fr) 16rem; align-items: start; } }
	article { max-width: 44rem; overflow-wrap: anywhere; }
	article h2 { margin: var(--space-5) 0 var(--space-2); font-size: var(--text-lg); }
	article p { line-height: var(--leading-normal); color: var(--color-text); }
	.note { font-size: var(--text-sm); color: var(--color-muted); }
	.toc-title { margin: 0 0 var(--space-2); font-size: var(--text-2xs); letter-spacing: var(--tracking-eyebrow); text-transform: uppercase; color: var(--color-muted); }
	.toc ul { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 2px; }
	.toc a { display: block; padding: var(--space-2); min-height: var(--touch-target-sm); border-radius: var(--radius); font-size: var(--text-sm); color: var(--color-text-secondary); }
	.toc a:hover { background: var(--color-hover); color: var(--color-text); }
	.toc a[aria-current='page'] { background: var(--color-accent-subtle); color: var(--color-text); font-weight: var(--weight-semibold); }
</style>
