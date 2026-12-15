<script lang="ts">
	import type { BlockRenderProps } from '../types';
	import { exampleParts } from '$lib/typofix/example-spaces';
	import { brandRules, viewLocale, TYPOFIX_APPS, TYPOFIX_PROJECT, type TypofixRulesView, type TypofixViewRule } from '$lib/typofix/view';

	const { block, data }: BlockRenderProps = $props();
	const views = $derived(data.typofixRules?.[block.id] ?? []);
	const own = $derived(brandRules(block.config));

	type Labels = Pick<(typeof TEXT)['en'] | (typeof TEXT)['cs'], 'before' | 'after' | 'example' | 'fixed' | 'narrow'>;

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
			fixed: 'Non-breaking space', narrow: 'Narrow non-breaking space',
			details: 'About these rules',
			set: 'Rule set',
			source: 'Full rule database', license: 'Licence', team: 'Typofix team · Project leads',
			adaptation: 'This guide shows a selection of Typofix rules with short excerpts from the original examples. This guide uses the selected rule set and any exceptions set by the brand.',
			missing: 'There are no everyday rules to show for this selection.',
			own: 'Brand rules', category: 'Category', rule: 'Rule', correct: 'Right', wrong: 'Wrong',
			apps: 'Typofix also checks text in Word, InDesign and in the browser',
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
			fixed: 'Nedělitelná mezera', narrow: 'Úzká nedělitelná mezera',
			details: 'O pravidlech',
			set: 'Sada pravidel',
			source: 'Úplná databáze pravidel', license: 'Licence', team: 'Tým Typofix · Hlavní řešitelé',
			adaptation: 'Zdrojové soubory přebíráme beze změny. České pokyny vycházejí z pravidel Typofixu. Ukázky jsou vybrané z původních příkladů. Přehled se řídí vybranou sadou a výjimkami značky.',
			missing: 'Pro tento výběr nejsou k zobrazení žádná základní pravidla.',
			own: 'Pravidla značky', category: 'Kategorie', rule: 'Pravidlo', correct: 'Správně', wrong: 'Špatně',
			apps: 'Typofix kontroluje text i ve Wordu, InDesignu a v prohlížeči',
		},
	} as const;

	// Every view is written in its own language, never in the admin's. Shared parts follow the first view.
	const textFor = (view: TypofixRulesView) => TEXT[viewLocale(view.language)];
	const t = $derived(TEXT[viewLocale(views[0]?.language ?? 'en')]);
	const many = $derived(views.length > 1);
	const languageName = (language: string) => {
		try { return new Intl.DisplayNames([language], { type: 'language' }).of(language) ?? language; } catch { return language; }
	};
	const aboutViews = $derived(views.filter((view) => view.variant));
</script>

{#snippet exampleLine(value: string, t: Labels)}
	{#each exampleParts(value) as part, index (index)}{#if part.kind}<span class="space-mark" data-kind={part.kind} role="img" aria-label={t[part.kind]}>{part.value}</span>{:else}{part.value}{/if}{/each}
{/snippet}

{#snippet example(sample: TypofixViewRule['examples'][number], t: Labels)}
	{@const examples = sample.before + sample.after}
	{#if sample.before !== sample.after}
		<dl class="examples">
			<div><dt>{t.before}</dt><dd>{@render exampleLine(sample.before, t)}</dd></div>
			<div><dt>{t.after}</dt><dd>{@render exampleLine(sample.after, t)}</dd></div>
		</dl>
	{:else if sample.before}
		<dl class="examples">
			<div><dt>{t.example}</dt><dd>{@render exampleLine(sample.before, t)}</dd></div>
		</dl>
	{/if}
	{#if examples.includes('\u00a0') || examples.includes('\u202f')}
		<p class="space-key">
			{#if examples.includes('\u00a0')}<span><span class="space-mark key-mark" data-kind="fixed" aria-hidden="true">&nbsp;</span>{t.fixed}</span>{/if}
			{#if examples.includes('\u202f')}<span><span class="space-mark key-mark" data-kind="narrow" aria-hidden="true">&#8239;</span>{t.narrow}</span>{/if}
		</p>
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
		{#if view.rules.length}
			<section aria-labelledby="tf-rules-{key}">
				<h3 id="tf-rules-{key}">{t.featured}</h3>
				<ul class="rule-list">
					{#each view.rules as rule (rule.id)}
						<li>
							<h4>{rule.name}</h4>
							{@render ruleText(rule, t)}
						</li>
					{/each}
				</ul>
			</section>
		{/if}
	{:else if !own.length}
		<p class="intro">{t[view.status]}</p>
	{/if}
{/snippet}

{#if views.length || own.length}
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

		{#if own.length}
			<section class="own" aria-labelledby="tf-own-{block.id}">
				<h3 id="tf-own-{block.id}">{t.own}</h3>
				<div class="own-wrap">
					<table>
						<thead><tr>
							{#if own.some((r) => r.category)}<th scope="col">{t.category}</th>{/if}
							<th scope="col">{t.rule}</th>
							{#if own.some((r) => r.correct)}<th scope="col">✓ {t.correct}</th>{/if}
							{#if own.some((r) => r.wrong)}<th scope="col">✗ {t.wrong}</th>{/if}
						</tr></thead>
						<tbody>
							{#each own as r, i (i)}
								<tr>
									{#if own.some((x) => x.category)}<td class="cat">{r.category ?? ''}</td>{/if}
									<td>{r.rule}</td>
									{#if own.some((x) => x.correct)}<td>{r.correct ?? ''}</td>{/if}
									{#if own.some((x) => x.wrong)}<td class="wrong">{r.wrong ?? ''}</td>{/if}
								</tr>
							{/each}
						</tbody>
					</table>
				</div>
			</section>
		{/if}

		{#if views.some((view) => view.status === 'active')}
		<footer>
			<p>{t.source} <a href={views[0].source.url} rel="external">{views[0].source.name} {views[0].source.version}</a> · {t.license} <a href={views[0].source.licenseUrl} rel="license external">{views[0].source.license}</a></p>
			<p>{t.team} <a href={TYPOFIX_PROJECT.url} rel="external">{TYPOFIX_PROJECT.leadResearchers}</a></p>
			<p><a href={TYPOFIX_APPS.url} rel="external">{t.apps}</a></p>
			<details>
				<summary>{t.details}</summary>
				<p>{t.adaptation}</p>
				{#each aboutViews as view (view.language)}
					{@const vt = textFor(view)}
					{@const prefix = many ? `${view.language} · ` : ''}
					{#if view.variant}<p>{prefix}{vt.set} · {view.variant.localName || view.variant.title} ({view.variant.type})</p>{/if}
				{/each}
			</details>
		</footer>
		{/if}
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
	.space-mark { border-bottom: 2px solid currentColor; background: color-mix(in srgb, currentColor 12%, transparent); }
	.space-mark[data-kind='narrow'] { border-bottom-style: dotted; }
	.space-key { display: flex; flex-wrap: wrap; gap: 4px 14px; color: var(--manual-muted); font-size: var(--text-sm); }
	.key-mark { display: inline-block; min-width: .8em; margin-inline-end: .4em; }
	.exceptions ul { margin: 4px 0 0; padding-inline-start: 1.15em; }
	summary { cursor: pointer; min-height: 44px; align-content: center; }
	footer { padding-top: 12px; border-top: 1px solid var(--manual-border); color: var(--manual-muted); font-size: var(--text-sm); }
	footer p + p { margin-top: 4px; }
	footer a { color: inherit; text-decoration: underline; text-underline-offset: 2px; }
	.own-wrap { overflow-x: auto; }
	.own table { width: 100%; border-collapse: collapse; }
	.own th, .own td { text-align: start; vertical-align: top; padding: 8px 10px; border-top: 1px solid var(--manual-border); }
	.own th { color: var(--manual-muted); font-size: var(--text-sm); font-weight: 500; }
	.own .cat { color: var(--manual-muted); }
	.own .wrong { text-decoration: line-through; text-decoration-color: color-mix(in srgb, currentColor 50%, transparent); }
</style>
