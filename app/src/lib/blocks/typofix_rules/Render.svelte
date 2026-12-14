<script lang="ts">
	import type { BlockRenderProps } from '../types';
	import { readerRules, viewLocale, TYPOFIX_PROJECT, type TypofixRulesView, type TypofixViewRule } from '$lib/typofix/view';

	const { block, data }: BlockRenderProps = $props();
	const views = $derived(data.typofixRules?.[block.id] ?? []);

	type Labels = Pick<(typeof TEXT)['en'] | (typeof TEXT)['cs'], 'before' | 'after' | 'example'>;

	const TEXT = {
		en: {
			off: 'This manual does not use Typofix rules.',
			needs_variant: 'A typesetting guide has yet to be selected for this language.',
			unsupported: 'Typofix has no guide for this language yet.',
			unavailable: 'The typesetting guide is currently unavailable.',
			intro: 'Use these conventions in everyday text. Keep code, addresses and file names as written.',
			featured: 'Everyday typesetting',
			exceptions: 'Keep these as written',
			before: 'Before', after: 'After', example: 'Example',
			more: (count: number) => `More rules from Typofix (${count})`,
			details: 'About these rules',
			set: 'Rule set', disabled: 'Rules switched off', unavailableRules: 'Rules unavailable here',
			source: 'Rule source', license: 'Licence', team: 'Typofix team · Project leads',
			adaptation: 'Rule descriptions and examples come from Typofix and retain their original wording. This guide uses the selected rule set and any exceptions set by the brand.',
			missing: 'This rule set has no active rules.',
		},
		cs: {
			off: 'Tento manuál pravidla Typofix nepoužívá.',
			needs_variant: 'Pro tento jazyk zatím není vybraná sada pravidel.',
			unsupported: 'Typofix pro tento jazyk zatím nemá pravidla.',
			unavailable: 'Pravidla sazby jsou momentálně nedostupná.',
			intro: 'Těmito pravidly se řiďte při psaní běžného textu. Kód, adresy a názvy souborů ponechte tak, jak jsou.',
			featured: 'Sazba běžného textu',
			exceptions: 'Ponechte v tomto zápisu',
			before: 'Před úpravou', after: 'Po úpravě', example: 'Příklad',
			more: (count: number) => `Další pravidla z Typofixu (${count})`,
			details: 'O pravidlech',
			set: 'Sada pravidel', disabled: 'Vypnutá pravidla', unavailableRules: 'Nedostupná pravidla',
			source: 'Zdroj pravidel', license: 'Licence', team: 'Tým Typofix · Hlavní řešitelé',
			adaptation: 'Zdrojové soubory přebíráme beze změny. Popisy i příklady zůstávají v původním znění Typofixu. Přehled se řídí vybranou sadou a výjimkami značky.',
			missing: 'V této sadě nejsou žádná aktivní pravidla.',
		},
	} as const;

	// Every view is written in its own language, never in the admin's. Shared parts follow the first view.
	const textFor = (view: TypofixRulesView) => TEXT[viewLocale(view.language)];
	const t = $derived(TEXT[viewLocale(views[0]?.language ?? 'en')]);
	const many = $derived(views.length > 1);
	const languageName = (language: string) => {
		try { return new Intl.DisplayNames([language], { type: 'language' }).of(language) ?? language; } catch { return language; }
	};
	const aboutViews = $derived(views.filter((view) => view.variant || view.disabled.length || view.unavailable.length));
</script>

{#snippet example(sample: TypofixViewRule['examples'][number], t: Labels)}
	{#if sample.before !== sample.after}
		<dl class="examples">
			<div><dt>{t.before}</dt><dd>{sample.before}</dd></div>
			<div><dt>{t.after}</dt><dd>{sample.after}</dd></div>
		</dl>
	{:else if sample.before}
		<dl class="examples">
			<div><dt>{t.example}</dt><dd>{sample.before}</dd></div>
		</dl>
	{/if}
{/snippet}

{#snippet ruleText(rule: TypofixViewRule, t: Labels)}
	{#if rule.description && rule.description !== rule.name}<p>{rule.description}</p>{/if}
	{#each rule.examples as sample (sample)}
		{@render example(sample, t)}
	{/each}
{/snippet}

{#snippet body(view: TypofixRulesView, index: number)}
	{@const t = textFor(view)}
	{@const rules = readerRules(view)}
	{@const key = `${block.id}-${index}`}
	{#if view.status === 'active'}
		{#if view.rules.length}
			<p class="intro">{t.intro}</p>
		{:else}
			<p class="intro">{t.missing}</p>
		{/if}
		{#if view.exceptions.length}
			<div class="exceptions">
				<strong>{t.exceptions}</strong>
				<ul>{#each view.exceptions as exception (exception)}<li>{exception}</li>{/each}</ul>
			</div>
		{/if}
		{#if rules.featured.length}
			<section aria-labelledby="tf-rules-{key}">
				<h3 id="tf-rules-{key}">{t.featured}</h3>
				<ul class="rule-list">
					{#each rules.featured as rule (rule.id)}
						<li>
							<h4>{rule.name}</h4>
							{@render ruleText(rule, t)}
						</li>
					{/each}
				</ul>
			</section>
		{/if}
		{#if rules.remaining.length}
			<details>
				<summary>{t.more(rules.remaining.length)}</summary>
				<ul class="rule-list reference">
					{#each rules.remaining as rule (rule.id)}
						<li>
							<strong>{rule.name}</strong>
							{@render ruleText(rule, t)}
						</li>
					{/each}
				</ul>
			</details>
		{/if}
	{:else}
		<p class="intro">{t[view.status]}</p>
	{/if}
{/snippet}

{#if views.length}
	<div class="rules">
		{#each views as view, index (view.language)}
			{#if many}
				<section class="language" lang={view.language} aria-labelledby="tf-lang-{block.id}-{index}">
					<h3 id="tf-lang-{block.id}-{index}" class="language-title">{languageName(view.language)} <span>{view.language}</span></h3>
					{@render body(view, index)}
				</section>
			{:else}
				<div class="language" lang={view.language}>{@render body(view, index)}</div>
			{/if}
		{/each}

		<footer>
			<p>{t.source} <a href={views[0].source.url} rel="external">{views[0].source.name} {views[0].source.version}</a> · {t.license} <a href={views[0].source.licenseUrl} rel="license external">{views[0].source.license}</a></p>
			<p>{t.team} <a href={TYPOFIX_PROJECT.url} rel="external">{TYPOFIX_PROJECT.leadResearchers}</a></p>
			<details>
				<summary>{t.details}</summary>
				<p>{t.adaptation}</p>
				{#each aboutViews as view (view.language)}
					{@const vt = textFor(view)}
					{@const prefix = many ? `${view.language} · ` : ''}
					{#if view.variant}<p>{prefix}{vt.set} · {view.variant.localName || view.variant.title} ({view.variant.type})</p>{/if}
					{#if view.disabled.length}<p>{prefix}{vt.disabled} · {view.disabled.map((rule) => rule.name).join(' · ')}</p>{/if}
					{#if view.unavailable.length}<p>{prefix}{vt.unavailableRules} · {view.unavailable.map((rule) => rule.name).join(' · ')}</p>{/if}
				{/each}
			</details>
		</footer>
	</div>
{/if}

<style>
	.rules { display: grid; gap: 20px; min-width: 0; overflow-wrap: anywhere; }
	.language { display: grid; gap: 20px; min-width: 0; padding-top: 16px; border-top: 1px solid var(--manual-border); }
	.language:first-child { padding-top: 0; border-top: 0; }
	.language-title span { color: var(--manual-muted); font-size: var(--text-sm); font-weight: 400; margin-inline-start: 6px; }
	.intro, h3, h4, p { margin: 0; }
	h3 { font-size: var(--text-md); margin-bottom: 10px; }
	.language-title { margin-bottom: 0; }
	h4 { font-size: inherit; }
	.rule-list { list-style: none; margin: 0; padding: 0; }
	.rule-list li { padding-block: 14px; border-top: 1px solid var(--manual-border); }
	.rule-list li p { margin-top: 4px; }
	.examples { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 12rem), 1fr)); gap: 8px; margin: 10px 0 0; }
	.examples div, .exceptions { padding: 10px 14px; background: color-mix(in srgb, var(--manual-ink) 4%, transparent); border-radius: 6px; }
	.examples dt { color: var(--manual-muted); font-size: var(--text-sm); }
	.examples dd { margin: 2px 0 0; white-space: pre-wrap; }
	.exceptions ul { margin: 4px 0 0; padding-inline-start: 1.15em; }
	summary { cursor: pointer; min-height: 44px; align-content: center; }
	.reference { font-size: var(--text-sm); }
	footer { padding-top: 12px; border-top: 1px solid var(--manual-border); color: var(--manual-muted); font-size: var(--text-sm); }
	footer p + p { margin-top: 4px; }
	footer a { color: inherit; text-decoration: underline; text-underline-offset: 2px; }
</style>
