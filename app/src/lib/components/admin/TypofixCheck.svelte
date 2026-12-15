<script lang="ts">
	/**
	 * Typofix check for one rich-text part: shows suggestions as a diff and
	 * applies only the ones the user ticks. Nothing changes automatically;
	 * closing or rejecting keeps the original text. Strings are inline (en/cs).
	 */
	import { onMount } from 'svelte';
	import { getLocale } from '$lib/paraglide/runtime';
	import { applySuggestions, describeInvisibles, type TypofixSuggestion } from '$lib/typofix/shared';
	import { typofixAvailable } from './typofix-status';

	const { target }: { target: () => { html: string; apply: (html: string) => void } } = $props();

	const cs = getLocale() === 'cs';
	const t = cs ? {
		button: 'Typografie', title: 'Návrhy typografických oprav', checking: 'Kontroluji…',
		none: 'Žádné návrhy. Text odpovídá pravidlům.', apply: 'Použít vybrané', close: 'Zavřít',
		all: 'Vybrat vše', warn: 'Upozornění', error: 'Kontrola se nezdařila',
		rule: 'Pravidlo', variant: 'Sada',
		status: {
			off: 'Kontrola typografie je pro jazyk manuálu vypnutá.',
			needs_variant: 'Vyberte sadu pravidel v Typografii → Typografická pravidla.',
			unsupported: 'Pro jazyk manuálu nejsou typografická pravidla k dispozici. Text zůstává beze změny.',
			unavailable: 'Data pravidel nejsou dostupná. Text zůstává beze změny.',
		} as Record<string, string>,
	} : {
		button: 'Typography', title: 'Typography suggestions', checking: 'Checking…',
		none: 'No suggestions. The text follows the rules.', apply: 'Apply selected', close: 'Close',
		all: 'Select all', warn: 'Warning', error: 'Check failed',
		rule: 'Rule', variant: 'Set',
		status: {
			off: 'Typography checking is off for the manual language.',
			needs_variant: 'Choose a rule set in Typography → Typography rules.',
			unsupported: 'No typography rules exist for the manual language. Text stays unchanged.',
			unavailable: 'Rule data is not available. Text stays unchanged.',
		} as Record<string, string>,
	};

	// The button appears only when checking is on and has rules for the manual
	// language; otherwise it would only ever say that there is nothing to do.
	let available = $state(false);
	onMount(() => { typofixAvailable().then((ok) => (available = ok)); });

	let open = $state(false);
	let loading = $state(false);
	let status = $state('');
	let variantLabel = $state('');
	let suggestions = $state<TypofixSuggestion[]>([]);
	let selected = $state<string[]>([]);
	let errorText = $state('');
	let current: { html: string; apply: (html: string) => void } | null = null;

	const fixable = $derived(suggestions.filter((s) => !s.alertOnly));

	async function check() {
		current = target();
		open = true;
		loading = true;
		errorText = '';
		selected = [];
		try {
			const res = await fetch('/api/typofix/check', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ html: current.html }),
			});
			if (!res.ok) throw new Error();
			const body = await res.json() as { status: string; variant: { type: string; localName: string; title: string } | null; suggestions: TypofixSuggestion[] };
			status = body.status;
			variantLabel = body.variant ? `${body.variant.localName || body.variant.title} · ${body.variant.type}` : '';
			suggestions = body.suggestions;
		} catch {
			errorText = t.error;
			suggestions = [];
		} finally {
			loading = false;
		}
	}

	function applySelected() {
		if (!current) return;
		const chosen = suggestions.filter((s) => selected.includes(s.id));
		if (chosen.length) current.apply(applySuggestions(current.html, chosen));
		close();
	}

	function close() {
		open = false;
		suggestions = [];
		selected = [];
		current = null;
	}

	/**
	 * Makes whitespace changes visible; the title/aria label carries the code point.
	 * Escapes keep irregular whitespace out of the source.
	 */
	const visible = (s: string) => (s === ''
		? '∅'
		: s
			.replace(/ /g, '␣')
			.replace(/[\u00a0\u202f]/g, '⍽')
			.replace(/[\u2000-\u200b\u205f\u3000]/g, '·')
			.replace(/\n/g, '⏎'));
</script>

{#if available}
	<button type="button" title={t.title} aria-expanded={open} onclick={check}>Aa {t.button}</button>
{/if}

{#if open}
	<div class="typofix-panel" role="region" aria-label={t.title}>
		<div class="head">
			<strong>{t.title}</strong>
			{#if variantLabel}<span class="muted">{t.variant}: {variantLabel}</span>{/if}
		</div>
		{#if loading}
			<p class="muted" role="status">{t.checking}</p>
		{:else if errorText}
			<p role="alert">{errorText}</p>
		{:else if status !== 'active'}
			<p role="status">{t.status[status] ?? ''}</p>
		{:else if !suggestions.length}
			<p role="status">{t.none}</p>
		{:else}
			<ul>
				{#each suggestions as s (s.id)}
					<li>
						{#if s.alertOnly}
							<span class="warn">{t.warn}</span>
						{:else}
							<input type="checkbox" id="tfx-{s.id}" value={s.id} bind:group={selected} />
						{/if}
						<label for="tfx-{s.id}" class="diff">
							<span class="ctx">…{s.contextBefore}</span><del title={describeInvisibles(s.before)} aria-label={describeInvisibles(s.before)}>{visible(s.before)}</del>{#if !s.alertOnly}<ins title={describeInvisibles(s.after)} aria-label={describeInvisibles(s.after)}>{visible(s.after)}</ins>{/if}<span class="ctx">{s.contextAfter}…</span>
							<small class="muted">{t.rule} #{s.ruleId}: {s.ruleName}</small>
						</label>
					</li>
				{/each}
			</ul>
		{/if}
		<div class="actions">
			{#if fixable.length && !loading}
				<button type="button" onclick={() => (selected = fixable.map((s) => s.id))}>{t.all}</button>
				<button type="button" class="primary" disabled={!selected.length} onclick={applySelected}>{t.apply} ({selected.length})</button>
			{/if}
			<button type="button" onclick={close}>{t.close}</button>
		</div>
	</div>
{/if}

<style>
	button {
		min-height: 30px;
		padding: 4px 8px;
		border: 1px solid transparent;
		border-radius: var(--radius);
		background: transparent;
		color: var(--color-text);
		font: inherit;
		font-size: var(--text-xs);
		cursor: pointer;
	}
	button:hover { background: var(--color-hover); border-color: var(--color-border); }
	button:disabled { opacity: 0.5; cursor: default; }
	.typofix-panel {
		flex-basis: 100%;
		display: flex;
		flex-direction: column;
		gap: 8px;
		margin-top: 6px;
		padding: 10px;
		border: 1px solid var(--color-border);
		border-radius: var(--radius);
		background: var(--color-surface);
		font-size: var(--text-xs);
	}
	.head { display: flex; flex-wrap: wrap; gap: 8px; align-items: baseline; }
	.muted { color: var(--color-text-muted, #737373); }
	p { margin: 0; }
	ul { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 6px; max-height: 280px; overflow: auto; }
	li { display: flex; gap: 8px; align-items: flex-start; }
	.diff { display: flex; flex-wrap: wrap; gap: 0; align-items: baseline; white-space: pre-wrap; cursor: pointer; }
	.diff small { flex-basis: 100%; }
	.ctx { color: var(--color-text-muted, #737373); }
	del { background: color-mix(in srgb, #c62828 18%, transparent); text-decoration: line-through; }
	ins { background: color-mix(in srgb, #2e7d32 22%, transparent); text-decoration: underline; }
	.warn { font-weight: 600; color: var(--color-warning, #b26a00); }
	.actions { display: flex; flex-wrap: wrap; gap: 6px; }
	.primary { font-weight: 600; border-color: var(--color-border) !important; }
</style>
