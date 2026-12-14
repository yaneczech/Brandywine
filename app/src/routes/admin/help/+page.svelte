<script lang="ts">
	import { page } from '$app/state';
	import { replaceState } from '$app/navigation';
	import { getLocale } from '$lib/paraglide/runtime';
	import { IconSearch } from '$lib/icons';
	import { helpHref, normalizeLocale } from '$lib/help/articles';
	import { excerpt, searchHelp } from '$lib/help/search';

	const locale = $derived(normalizeLocale(getLocale()));
	const t = $derived(locale === 'cs'
		? { title: 'Nápověda', sub: 'Krátké návody k Brandywine. Hledání probíhá lokálně a bere ohled na češtinu bez diakritiky.', label: 'Hledat v nápovědě', placeholder: 'Například: logo, ochranná zóna, jak publikovat', search: 'Hledat', none: (q: string) => `Pro „${q}“ nic nenalezeno. Zkuste jiné slovo nebo zobrazte všechny návody.`, count: (n: number) => (n === 1 ? '1 návod' : n >= 2 && n <= 4 ? `${n} návody` : `${n} návodů`), all: 'Všechny návody' }
		: { title: 'Help', sub: 'Short guides to Brandywine. Search runs locally in your browser.', label: 'Search help', placeholder: 'For example: logo, protected zone, how to publish', search: 'Search', none: (q: string) => `Nothing found for "${q}". Try another word or show all guides.`, count: (n: number) => (n === 1 ? '1 guide' : `${n} guides`), all: 'All guides' });

	// Seeded from ?q= so a search is linkable; typing narrows results live.
	let query = $state(page.url.searchParams.get('q') ?? '');
	const results = $derived(searchHelp(query, locale));

	function syncUrl() {
		const url = new URL(page.url);
		if (query.trim()) url.searchParams.set('q', query.trim()); else url.searchParams.delete('q');
		replaceState(url, page.state);
	}
</script>

<svelte:head><title>{t.title} · Brandywine</title></svelte:head>

<div class="ap help">
	<div class="ap-topbar">
		<div>
			<h1 class="ap-title">{t.title}</h1>
			<p class="ap-sub">{t.sub}</p>
		</div>
	</div>

	<!-- Plain GET form: works without JavaScript too -->
	<form class="help-search" role="search" method="GET" action="/admin/help" onsubmit={(e) => { e.preventDefault(); syncUrl(); }}>
		<label class="help-search-label" for="help-q">{t.label}</label>
		<div class="joined-field">
			<span class="help-search-icon" aria-hidden="true"><IconSearch size={16} stroke={1.5} /></span>
			<input id="help-q" name="q" type="search" bind:value={query} placeholder={t.placeholder} autocomplete="off" enterkeyhint="search" onchange={syncUrl} />
			<button type="submit" class="joined-field-action joined-field-action-primary">{t.search}</button>
		</div>
	</form>

	<p class="help-count" role="status" aria-live="polite">
		{#if results.length}{t.count(results.length)}{:else}{t.none(query.trim())}{/if}
	</p>

	{#if results.length}
		<ul class="help-list">
			{#each results as { article } (article.id)}
				<li>
					<a class="help-card" href={helpHref(article.id)}>
						<span class="help-card-title">{article.title[locale]}</span>
						<span class="help-card-text">{query.trim() ? excerpt(article, query, locale) : article.summary[locale]}</span>
					</a>
				</li>
			{/each}
		</ul>
	{:else}
		<button type="button" class="help-search-btn" onclick={() => { query = ''; syncUrl(); }}>{t.all}</button>
	{/if}
</div>

<style>
	.help { max-width: 52rem; }
	.help-search-label { display: block; margin-bottom: var(--space-1); font-size: var(--text-sm); color: var(--color-text-secondary); }
	.help-search-icon { display: flex; align-self: center; margin-inline-start: var(--space-3); color: var(--color-muted); }
	.help-search-btn {
		min-height: var(--touch-target-sm); padding: 0 var(--space-3);
		border: 0; border-radius: var(--radius); background: var(--color-accent); color: var(--color-accent-contrast);
		font-size: var(--text-sm); cursor: pointer;
	}
	.help-count { margin: var(--space-3) 0; font-size: var(--text-sm); color: var(--color-muted); }
	.help-list { list-style: none; margin: 0; padding: 0; display: grid; gap: var(--space-2); }
	.help-card {
		display: flex; flex-direction: column; gap: 4px; padding: var(--space-3) var(--space-4);
		border: 1px solid var(--color-border); border-radius: var(--radius); background: var(--color-surface);
		color: var(--color-text); overflow-wrap: anywhere;
	}
	.help-card:hover { border-color: var(--color-accent); }
	.help-card-title { font-weight: var(--weight-semibold); }
	.help-card-text { font-size: var(--text-sm); color: var(--color-text-secondary); line-height: var(--leading-normal); }
</style>
