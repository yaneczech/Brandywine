<script lang="ts">
	import { onMount } from 'svelte';
	import { getLocale } from '$lib/paraglide/runtime';
	import { blockLanguages } from '$lib/typofix/view';
	import { IconPlus } from '$lib/icons';
	import type { BlockEditorProps } from '../types';

	const { cfg, onUpdate }: BlockEditorProps = $props();

	type Option = { code: string; name: string; native: string };

	const TEXT = {
		en: {
			note: 'This block shows readers the Typofix rules for the manual language and, below them, your own rules. It changes nothing in your text.',
			legend: 'Languages to show',
			hint: 'Nothing ticked: the manual language is shown. Ticked languages are shown with the rule set, status and exceptions saved for each of them in Typography.',
			loading: 'Loading languages…',
			failed: 'The language list could not be loaded. Saved choices are kept.',
			manual: 'manual language',
			link: 'Choose the rule set, exceptions and switched-off rules in Typography (new tab)',
			own: 'Your own rules',
			ownHint: 'For what no rule database knows: how to write the brand name, products, house style. Shown below the Typofix rules.',
			category: 'Category (optional)', rule: 'Rule', correct: '✓ Right', wrong: '✗ Wrong',
			add: 'Add rule', remove: 'Remove rule',
		},
		cs: {
			note: 'Blok ukazuje čtenářům pravidla Typofix pro jazyk manuálu a pod nimi vlastní pravidla značky. Text nijak nemění.',
			legend: 'Zobrazené jazyky',
			hint: 'Když nic nevyberete, zobrazí se jazyk manuálu. Zaškrtnuté jazyky se zobrazí se sadou pravidel, stavem a výjimkami uloženými pro každý z nich v části Typografie.',
			loading: 'Načítám jazyky…',
			failed: 'Seznam jazyků se nepodařilo načíst. Uložený výběr zůstává zachován.',
			manual: 'jazyk manuálu',
			link: 'Sadu pravidel, výjimky a vypnutá pravidla nastavíte v části Typografie (nová záložka)',
			own: 'Vlastní pravidla značky',
			ownHint: 'Pro to, co žádná databáze pravidel nezná: zápis názvu značky, produktů, firemní styl. Zobrazí se pod pravidly Typofix.',
			category: 'Kategorie (nepovinné)', rule: 'Pravidlo', correct: '✓ Správně', wrong: '✗ Špatně',
			add: 'Přidat pravidlo', remove: 'Odebrat pravidlo',
		},
	} as const;
	// UI language of the editor only; what readers see follows each shown language.
	const cs = $derived(getLocale() === 'cs');
	const t = $derived(TEXT[cs ? 'cs' : 'en']);

	let options = $state<Option[]>([]);
	let manualLanguage = $state('');
	let loadState = $state<'loading' | 'ready' | 'failed'>('loading');

	const selected = $derived(blockLanguages(cfg));
	// A saved language that left the catalogue stays visible so it can be unticked
	const rows = $derived([
		...options,
		...selected.filter((code) => !options.some((o) => o.code === code)).map((code) => ({ code, name: code, native: code })),
	]);

	onMount(async () => {
		try {
			const res = await fetch('/api/typofix?options=1');
			if (!res.ok) throw new Error();
			const body = (await res.json()) as { manualLanguage: string; languages: Option[] };
			options = body.languages;
			manualLanguage = body.manualLanguage;
			loadState = 'ready';
		} catch {
			loadState = 'failed';
		}
	});

	type OwnRule = { category?: string; rule?: string; correct?: string; wrong?: string };
	const own = $derived<OwnRule[]>(Array.isArray(cfg.brandRules) ? (cfg.brandRules as OwnRule[]) : []);
	function setOwn(next: OwnRule[]) {
		const { brandRules: _drop, ...rest } = cfg;
		onUpdate(next.length ? { ...rest, brandRules: next } : rest);
	}
	const patchOwn = (i: number, patch: OwnRule) => setOwn(own.map((r, j) => (j === i ? { ...r, ...patch } : r)));

	function toggle(code: string, on: boolean) {
		const next = on ? [...selected, code] : selected.filter((c) => c !== code);
		const order = new Map(rows.map((row, index) => [row.code, index]));
		next.sort((a, b) => (order.get(a) ?? 0) - (order.get(b) ?? 0));
		const { languages: _drop, ...rest } = cfg;
		onUpdate(next.length ? { ...rest, languages: next } : rest);
	}
</script>

<div class="fields">
	<p class="muted" style="font-size:.85rem">{t.note}</p>

	<fieldset class="languages">
		<legend>{t.legend}</legend>
		<p class="muted" style="font-size:.85rem">{t.hint}</p>
		{#if loadState === 'loading'}
			<p class="muted" style="font-size:.85rem" role="status">{t.loading}</p>
		{:else if loadState === 'failed'}
			<p class="muted" style="font-size:.85rem" role="alert">{t.failed}</p>
		{/if}
		<ul>
			{#each rows as row (row.code)}
				<li>
					<label>
						<input type="checkbox" checked={selected.includes(row.code)} onchange={(e) => toggle(row.code, e.currentTarget.checked)} />
						<span>{cs ? row.native : row.name} · {row.code}{row.code === manualLanguage ? ` (${t.manual})` : ''}</span>
					</label>
				</li>
			{/each}
		</ul>
	</fieldset>

	<p style="font-size:.85rem"><a href="/admin/typography#typography-rules" target="_blank" rel="noopener">{t.link}</a></p>

	<fieldset class="own">
		<legend>{t.own}</legend>
		<p class="muted" style="font-size:.85rem">{t.ownHint}</p>
		{#each own as r, i (i)}
			<div class="own-row">
				<input type="text" value={r.category ?? ''} placeholder={t.category} aria-label={t.category} oninput={(e) => patchOwn(i, { category: e.currentTarget.value })} />
				<input type="text" value={r.rule ?? ''} placeholder={t.rule} aria-label={t.rule} oninput={(e) => patchOwn(i, { rule: e.currentTarget.value })} />
				<input type="text" value={r.correct ?? ''} placeholder={t.correct} aria-label={t.correct} oninput={(e) => patchOwn(i, { correct: e.currentTarget.value })} />
				<input type="text" value={r.wrong ?? ''} placeholder={t.wrong} aria-label={t.wrong} oninput={(e) => patchOwn(i, { wrong: e.currentTarget.value })} />
				<button type="button" class="btn-ghost sm danger" aria-label={t.remove} title={t.remove} onclick={() => setOwn(own.filter((_, j) => j !== i))}>✕</button>
			</div>
		{/each}
		<button type="button" class="btn-add" onclick={() => setOwn([...own, { rule: '' }])}><IconPlus size={13} /> {t.add}</button>
	</fieldset>
</div>

<style>
	.languages { border: 0; padding: 0; margin: 0; min-width: 0; }
	legend { padding: 0; font-weight: 600; margin-bottom: 4px; }
	ul { list-style: none; margin: 6px 0 0; padding: 0; display: grid; grid-template-columns: repeat(auto-fill, minmax(14rem, 1fr)); gap: 2px 12px; max-height: 14rem; overflow: auto; }
	label { display: flex; align-items: center; gap: 8px; min-height: 32px; font-weight: 400; }
	.own { border: 0; padding: 0; margin: 0; min-width: 0; display: grid; gap: 6px; }
	.own-row { display: grid; grid-template-columns: minmax(6rem, 1fr) minmax(10rem, 2fr) minmax(6rem, 1fr) minmax(6rem, 1fr) auto; gap: 6px; align-items: center; }
	@media (max-width: 640px) { .own-row { grid-template-columns: 1fr auto; } .own-row input:not(:nth-child(2)) { grid-column: 1; } }
	.own .btn-add { justify-self: start; display: inline-flex; align-items: center; gap: 4px; }
</style>
