<script lang="ts">
	/**
	 * Activity log for administrators: who changed what and when, from the
	 * admin, an AI token or a sign-in, with field-by-field changes. Filters
	 * live in the URL so a view can be shared and exported. Strings inline (en/cs).
	 */
	import type { PageData } from './$types';
	import { getLocale } from '$lib/paraglide/runtime';
	import { SvelteURLSearchParams } from 'svelte/reactivity';

	const { data }: { data: PageData } = $props();
	const cs = getLocale() === 'cs';

	const t = cs ? {
		title: 'Aktivita',
		sub: 'Kdo co změnil a kdy: v administraci, přes AI token i přihlášení. Záznamy se uchovávají 12 měsíců.',
		person: 'Osoba', everyone: 'Všichni',
		area: 'Oblast', all: 'Vše',
		via: 'Odkud', anywhere: 'Odkudkoli',
		from: 'Od', to: 'Do', search: 'Hledat', searchPlaceholder: 'Název, e-mail, akce…',
		apply: 'Použít', reset: 'Zrušit filtry', export: 'Stáhnout CSV',
		none: 'Pro tento výběr nejsou žádné záznamy.',
		changes: 'Změny', details: 'Podrobnosti', before: 'Před', after: 'Po', empty: '—',
		newer: 'Novější', older: 'Starší',
		viaLabels: { admin: 'Administrace', ai: 'AI', public: 'Bez přihlášení', system: 'Systém' } as Record<string, string>,
		unknown: 'Neznámý',
	} : {
		title: 'Activity',
		sub: 'Who changed what and when: in the admin, through an AI token and at sign-in. Entries are kept for 12 months.',
		person: 'Person', everyone: 'Everyone',
		area: 'Area', all: 'All',
		via: 'Through', anywhere: 'Anywhere',
		from: 'From', to: 'To', search: 'Search', searchPlaceholder: 'Name, e-mail, action…',
		apply: 'Apply', reset: 'Clear filters', export: 'Download CSV',
		none: 'No entries for this selection.',
		changes: 'Changes', details: 'Details', before: 'Before', after: 'After', empty: '—',
		newer: 'Newer', older: 'Older',
		viaLabels: { admin: 'Admin', ai: 'AI', public: 'Not signed in', system: 'System' } as Record<string, string>,
		unknown: 'Unknown',
	};

	const AREA: Record<string, [string, string]> = {
		page: ['Page', 'Stránka'], block: ['Block', 'Blok'], color: ['Colour', 'Barva'], palette: ['Palette', 'Paleta'],
		gradient: ['Gradient', 'Gradient'], font: ['Font', 'Písmo'], font_file: ['Font file', 'Soubor písma'],
		text_style: ['Text style', 'Textový styl'], asset: ['File', 'Soubor'], folder: ['Folder', 'Složka'],
		release: ['Release', 'Vydání'], settings: ['Settings', 'Nastavení'], user: ['User', 'Uživatel'],
		api_token: ['AI token', 'AI token'], share_link: ['Share link', 'Sdílený odkaz'], webhook: ['Webhook', 'Webhook'],
		plugin: ['Plugin', 'Plugin'], colors: ['Colours', 'Barvy'], text_styles: ['Text styles', 'Textové styly'],
		auth: ['Sign-in', 'Přihlášení'], typofix: ['Typofix', 'Typofix'],
	};
	const VERB: Record<string, [string, string]> = {
		created: ['created', 'vytvořeno'], updated: ['changed', 'změněno'], deleted: ['deleted', 'smazáno'],
		reordered: ['reordered', 'přeřazeno'], converted: ['converted', 'převedeno'], retried: ['retried', 'zopakováno'],
		sign_in_link_sent: ['sign-in link sent', 'odeslán odkaz pro přihlášení'], tested: ['tested', 'otestováno'],
		request: ['plugin request', 'požadavek pluginu'], signed_in: ['signed in', 'přihlášení'],
		sign_in_failed: ['failed sign-in', 'neúspěšné přihlášení'], signed_out: ['signed out', 'odhlášení'],
		sign_in_link_requested: ['sign-in link requested', 'žádost o odkaz pro přihlášení'],
		password_reset_requested: ['password reset requested', 'žádost o obnovu hesla'],
		password_changed: ['password changed', 'změna hesla'], published: ['published', 'vydáno'],
		rolled_back: ['rolled back', 'vráceno'], onboarded: ['welcome wizard finished', 'dokončen úvodní průvodce'],
		onboarding_skipped: ['welcome wizard skipped', 'úvodní průvodce přeskočen'],
	};
	const area = (key: string | null) => (key ? AREA[key]?.[cs ? 1 : 0] ?? key : '');
	function describe(action: string): string {
		const [entity, verb] = action.split('.');
		const v = VERB[verb]?.[cs ? 1 : 0] ?? verb;
		return entity === 'auth' ? v : `${area(entity)} · ${v}`;
	}

	const when = (value: string | Date) => new Date(value).toLocaleString(cs ? 'cs-CZ' : 'en-GB', { dateStyle: 'medium', timeStyle: 'short' });
	const show = (value: unknown) => (value === null || value === undefined || value === '' ? t.empty : typeof value === 'string' ? value : JSON.stringify(value));
	const changeList = (changes: unknown) => Object.entries((changes ?? {}) as Record<string, { from: unknown; to: unknown }>);

	const pageHref = (n: number) => {
		const params = new SvelteURLSearchParams(data.query);
		params.set('page', String(n));
		return `?${params}`;
	};
	const exportHref = $derived(`/api/activity/export?${new URLSearchParams([...new URLSearchParams(data.query)].filter(([k]) => k !== 'page'))}`);
</script>

<svelte:head><title>{t.title} · Brandywine</title></svelte:head>

<!-- eslint-disable svelte/no-navigation-without-resolve -->
<div class="ap">
	<div class="ap-topbar">
		<div>
			<h1 class="ap-title">{t.title}</h1>
			<p class="ap-sub">{t.sub}</p>
		</div>
		<div class="ap-actions">
			<a class="btn btn-secondary" href={exportHref} download>{t.export}</a>
		</div>
	</div>

	<form class="filters" method="GET">
		<label><span>{t.person}</span>
			<select class="input" name="actor" value={data.filter.actor ?? ''}>
				<option value="">{t.everyone}</option>
				{#each data.actors as a (a.id)}<option value={a.id}>{a.name || a.email}</option>{/each}
			</select>
		</label>
		<label><span>{t.area}</span>
			<select class="input" name="area" value={data.filter.area ?? ''}>
				<option value="">{t.all}</option>
				{#each Object.keys(AREA).filter((k) => !['colors', 'text_styles', 'auth', 'typofix'].includes(k)) as key (key)}<option value={key}>{area(key)}</option>{/each}
			</select>
		</label>
		<label><span>{t.via}</span>
			<select class="input" name="via" value={data.filter.via ?? ''}>
				<option value="">{t.anywhere}</option>
				{#each Object.entries(t.viaLabels) as [key, label] (key)}<option value={key}>{label}</option>{/each}
			</select>
		</label>
		<label><span>{t.from}</span><input class="input" type="date" name="from" value={data.filter.from ?? ''} /></label>
		<label><span>{t.to}</span><input class="input" type="date" name="to" value={data.filter.to ?? ''} /></label>
		<label class="grow"><span>{t.search}</span><input class="input" type="search" name="q" value={data.filter.q ?? ''} placeholder={t.searchPlaceholder} /></label>
		<div class="filter-actions">
			<button type="submit" class="btn btn-primary">{t.apply}</button>
			<a class="btn btn-secondary" href="/admin/activity">{t.reset}</a>
		</div>
	</form>

	{#if data.rows.length}
		<ol class="log">
			{#each data.rows as row (row.id)}
				{@const changes = changeList(row.changes)}
				<li>
					<div class="line">
						<time datetime={new Date(row.at).toISOString()}>{when(row.at)}</time>
						<span class="who">
							{row.actorName || row.actorEmail || t.unknown}
							<span class="via" data-via={row.via}>{t.viaLabels[row.via] ?? row.via}{row.tokenName ? ` · ${row.tokenName}` : ''}</span>
						</span>
						<span class="what">
							<strong>{describe(row.action)}</strong>
							{#if row.entityLabel}<span class="item">{row.entityLabel}</span>{/if}
						</span>
					</div>
					{#if changes.length || row.meta || row.ip}
						<details>
							<summary>{changes.length ? `${t.changes} (${changes.length})` : t.details}</summary>
							{#if changes.length}
								<table>
									<thead><tr><th scope="col"></th><th scope="col">{t.before}</th><th scope="col">{t.after}</th></tr></thead>
									<tbody>
										{#each changes as [field, change] (field)}
											<tr><th scope="row"><code>{field}</code></th><td>{show(change.from)}</td><td>{show(change.to)}</td></tr>
										{/each}
									</tbody>
								</table>
							{/if}
							{#if row.meta || row.ip}
								<p class="meta">{row.meta ? JSON.stringify(row.meta) : ''}{row.ip ? `${row.meta ? ' · ' : ''}IP ${row.ip}` : ''}</p>
							{/if}
						</details>
					{/if}
				</li>
			{/each}
		</ol>
		<nav class="pager" aria-label={t.title}>
			{#if data.page > 1}<a class="btn btn-secondary btn-sm" href={pageHref(data.page - 1)}>← {t.newer}</a>{/if}
			{#if data.hasMore}<a class="btn btn-secondary btn-sm" href={pageHref(data.page + 1)}>{t.older} →</a>{/if}
		</nav>
	{:else}
		<p class="none">{t.none}</p>
	{/if}
</div>

<style>
	.filters { display: flex; flex-wrap: wrap; align-items: flex-end; gap: var(--space-3); margin: var(--space-6) 0; }
	.filters label { display: grid; gap: var(--space-1); min-width: 9rem; }
	.filters label.grow { flex: 1 1 14rem; }
	.filters span { font-size: var(--text-sm); color: var(--color-muted); }
	.filter-actions { display: flex; gap: var(--space-2); }
	.log { list-style: none; margin: 0; padding: 0; }
	.log li { padding: var(--space-3) 0; border-top: 1px solid var(--color-border); min-width: 0; }
	.line { display: grid; grid-template-columns: 10rem minmax(10rem, 16rem) minmax(0, 1fr); gap: var(--space-2) var(--space-4); align-items: baseline; }
	@media (max-width: 760px) { .line { grid-template-columns: 1fr; } }
	time { color: var(--color-muted); font-size: var(--text-sm); white-space: nowrap; }
	.who { display: flex; flex-direction: column; min-width: 0; overflow-wrap: anywhere; }
	.via { font-size: var(--text-xs); color: var(--color-muted); }
	.via[data-via='ai'] { color: var(--color-accent); font-weight: var(--weight-medium); }
	.what { display: flex; flex-wrap: wrap; gap: var(--space-1) var(--space-2); min-width: 0; overflow-wrap: anywhere; }
	.item { color: var(--color-muted); }
	details { margin-top: var(--space-2); margin-left: min(14rem, 20%); }
	@media (max-width: 760px) { details { margin-left: 0; } }
	summary { cursor: pointer; min-height: 32px; align-content: center; font-size: var(--text-sm); color: var(--color-accent); }
	table { width: 100%; border-collapse: collapse; font-size: var(--text-sm); table-layout: fixed; }
	th, td { text-align: start; vertical-align: top; padding: 6px 8px; border-top: 1px solid var(--color-border); overflow-wrap: anywhere; }
	thead th { color: var(--color-muted); font-weight: 500; }
	tbody th { width: 28%; font-weight: 400; }
	.meta { margin: var(--space-2) 0 0; font-size: var(--text-xs); color: var(--color-muted); overflow-wrap: anywhere; }
	.pager { display: flex; justify-content: space-between; gap: var(--space-2); margin-top: var(--space-4); }
	.none { color: var(--color-muted); }
</style>
