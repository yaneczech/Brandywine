<script lang="ts">
	/**
	 * Typofix settings per manual language: follow the manual language, pick a
	 * variant, or switch checking off; brand exceptions and switched-off rules.
	 * Each language keeps its own stored choice. Strings are inline (en/cs).
	 */
	import { resetTypofixAvailability } from './typofix-status';
	import { onMount } from 'svelte';
	import { getLocale } from '$lib/paraglide/runtime';
	import { toast } from '$lib/ui/toast.svelte';
	import type { TypofixMode, TypofixSettings } from '$lib/typofix/shared';
	import { TYPOFIX_APPS } from '$lib/typofix/view';

	type Identity = { type: string; language: string; region: string; title: string; localName: string };
	type LangInfo = {
		language: string; mode: TypofixMode; status: string; variant: Identity | null; candidates: Identity[];
		ruleCount: number; disabledCount: number; incompatibleCount: number;
	};
	type RuleItem = { id: number; name: string; description: string; alertOnly: boolean; available: boolean; example: { before: string; after: string } | null };
	type Payload = {
		manualLanguage: string;
		source: { name: string; version: string; url: string; license: string; licenseUrl: string };
		catalog: Identity[];
		languageOptions: { code: string; name: string; native: string }[];
		settings: TypofixSettings;
		languages: LangInfo[];
		selected: string;
		rules: { variant: string; items: RuleItem[] } | null;
	};

	const cs = getLocale() === 'cs';
	const t = cs ? {
		title: 'Typografická pravidla (Typofix)',
		intro: 'Návrhy oprav uvozovek, pomlček a nezalomitelných mezer podle jazyka manuálu. Text se nikdy nemění bez potvrzení.',
		language: 'Jazyk manuálu', manual: 'hlavní jazyk', otherLanguages: 'Další jazyky Typofixu',
		mode: 'Kontrola', auto: 'Podle jazyka manuálu', manualMode: 'Vybrat sadu ručně', off: 'Vypnout kontrolu',
		variant: 'Sada pravidel', choose: 'Vyberte sadu…',
		exceptions: 'Výjimky značky', exceptionsHint: 'Jeden výraz na řádek. Výjimky se nikdy neupravují a mají přednost před pravidly (např. název značky se zvláštní interpunkcí).',
		rules: 'Pravidla', rulesHint: 'Odškrtnuté pravidlo se v editoru nenabízí a AI jej nedostane jako závazné.',
		warnOnly: 'jen upozornění', unavailable: 'nedostupné v tomto prostředí',
		save: 'Uložit typografii', saved: 'Typografická pravidla uložena', error: 'Uložení se nezdařilo', loadError: 'Nastavení Typofix se nepodařilo načíst',
		status: {
			active: (n: number) => `Aktivní · ${n} pravidel`,
			off: 'Kontrola je vypnutá. Uložená sada zůstává pro pozdější zapnutí.',
			needs_variant: 'Jazyku odpovídá více sad. Vyberte jednu, jinak se pravidla nepoužijí.',
			unsupported: 'Pro tento jazyk Typofix nemá pravidla. Text zůstane beze změny.',
			unavailable: 'Data pravidel nejsou dostupná. Text zůstane beze změny.',
		} as Record<string, string | ((n: number) => string)>,
		source: 'Zdroj dat', licence: 'licence', apps: 'Typofix také jako doplněk pro Word, plugin pro InDesign a webová aplikace',
		example: 'Příklad',
	} : {
		title: 'Typography rules (Typofix)',
		intro: 'Suggestions for quotes, dashes and non-breaking spaces by manual language. Text is never changed without confirmation.',
		language: 'Manual language', manual: 'main language', otherLanguages: 'Other Typofix languages',
		mode: 'Checking', auto: 'Follow manual language', manualMode: 'Choose rule set manually', off: 'Turn checking off',
		variant: 'Rule set', choose: 'Choose a rule set…',
		exceptions: 'Brand exceptions', exceptionsHint: 'One term per line. Exceptions are never changed and take precedence over every rule (e.g. a brand name with unusual punctuation).',
		rules: 'Rules', rulesHint: 'An unticked rule is not suggested in the editor and is not given to AI as binding.',
		warnOnly: 'warning only', unavailable: 'unavailable in this runtime',
		save: 'Save typography', saved: 'Typography rules saved', error: 'Saving failed', loadError: 'Could not load Typofix settings',
		status: {
			active: (n: number) => `Active · ${n} rules`,
			off: 'Checking is off. The stored rule set is kept for later.',
			needs_variant: 'Several rule sets match this language. Choose one, otherwise no rules apply.',
			unsupported: 'Typofix has no rules for this language. Text stays unchanged.',
			unavailable: 'Rule data is not available. Text stays unchanged.',
		} as Record<string, string | ((n: number) => string)>,
		source: 'Data source', licence: 'licence', apps: 'Typofix is also a Word add-in, an InDesign plugin and a web app',
		example: 'Example',
	};

	let data = $state<Payload | null>(null);
	let lang = $state('');
	let mode = $state<TypofixMode>('auto');
	let variant = $state<string>('');
	let exceptionsText = $state('');
	let disabled = $state<number[]>([]);
	let saving = $state(false);
	let failed = $state(false);

	const otherLanguages = $derived((data?.languageOptions ?? []).filter((o) => !data?.languages.some((l) => l.language === o.code)));
	const info = $derived(data?.languages.find((l) => l.language === lang) ?? null);
	const variantChoices = $derived(mode === 'manual' ? (data?.catalog ?? []) : (info?.candidates ?? []));
	const statusText = $derived.by(() => {
		if (!info) return '';
		const s = t.status[info.status];
		return typeof s === 'function' ? s(info.ruleCount) : s ?? '';
	});

	function adopt(next: Payload) {
		data = next;
		lang = next.selected;
		const stored = next.settings[lang];
		mode = stored?.mode ?? 'auto';
		variant = stored?.variant ?? next.languages.find((l) => l.language === lang)?.variant?.type ?? '';
		exceptionsText = (stored?.exceptions ?? []).join('\n');
		disabled = [...(stored?.disabledRules ?? [])];
	}

	async function load(language?: string, variantCode?: string) {
		failed = false;
		// Plain string query: URLSearchParams in a component trips svelte/prefer-svelte-reactivity.
		const q = [
			language ? `lang=${encodeURIComponent(language)}` : '',
			variantCode ? `variant=${encodeURIComponent(variantCode)}` : '',
		].filter(Boolean).join('&');
		try {
			const res = await fetch(`/api/typofix${q ? `?${q}` : ''}`);
			if (!res.ok) throw new Error();
			return (await res.json()) as Payload;
		} catch {
			failed = true;
			return null;
		}
	}

	onMount(() => { load().then((p) => p && adopt(p)); });

	async function selectLanguage(next: string) {
		const p = await load(next);
		if (p) adopt(p);
	}

	async function selectVariant(code: string) {
		variant = code;
		if (!data || !code || data.rules?.variant === code) return;
		const p = await load(lang, code);
		if (p && data) data = { ...data, rules: p.rules };
	}

	function toggleRule(id: number, on: boolean) {
		disabled = on ? disabled.filter((x) => x !== id) : [...disabled, id];
	}

	async function save() {
		if (!data) return;
		saving = true;
		try {
			const res = await fetch('/api/typofix', {
				method: 'PATCH',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({
					language: lang,
					setting: {
						mode,
						variant: variant || null,
						disabledRules: disabled,
						exceptions: exceptionsText.split('\n').map((s) => s.trim()).filter(Boolean),
					},
				}),
			});
			if (!res.ok) throw new Error((await res.json().catch(() => null))?.message ?? t.error);
			adopt(await res.json());
			resetTypofixAvailability();
			toast.success(t.saved);
		} catch (e) {
			toast.error(e instanceof Error ? e.message : t.error);
		} finally {
			saving = false;
		}
	}
</script>

<section class="typofix" aria-labelledby="typofix-title">
	<header>
		<h2 id="typofix-title">{t.title}</h2>
		<p class="hint">{t.intro}</p>
	</header>

	{#if failed}
		<p class="status warn" role="alert">{t.loadError}</p>
	{:else if data}
		<div class="row">
			<label for="typofix-lang">{t.language}</label>
			<select class="input" id="typofix-lang" value={lang} onchange={(e) => selectLanguage(e.currentTarget.value)}>
				{#each data.languages as l (l.language)}
					<option value={l.language}>{l.language}{l.language === data.manualLanguage ? ` (${t.manual})` : ''}</option>
				{/each}
				{#if otherLanguages.length}
					<optgroup label={t.otherLanguages}>
						{#each otherLanguages as o (o.code)}
							<option value={o.code}>{o.code} · {cs ? o.native : o.name}</option>
						{/each}
					</optgroup>
				{/if}
			</select>
		</div>

		<fieldset class="row">
			<legend>{t.mode}</legend>
			<label class="radio"><input type="radio" name="typofix-mode" value="auto" bind:group={mode} /> {t.auto}</label>
			<label class="radio"><input type="radio" name="typofix-mode" value="manual" bind:group={mode} /> {t.manualMode}</label>
			<label class="radio"><input type="radio" name="typofix-mode" value="off" bind:group={mode} /> {t.off}</label>
		</fieldset>

		{#if mode !== 'off' && (mode === 'manual' || variantChoices.length > 1)}
			<div class="row">
				<label for="typofix-variant">{t.variant}</label>
				<select class="input" id="typofix-variant" value={variant} onchange={(e) => selectVariant(e.currentTarget.value)}>
					<option value="" disabled>{t.choose}</option>
					{#each variantChoices as v (v.type)}
						<option value={v.type}>{v.localName || v.title} · {v.type}</option>
					{/each}
				</select>
			</div>
		{/if}

		{#if statusText}
			<p class="status" class:warn={info?.status !== 'active'} role="status">{statusText}</p>
		{/if}

		<div class="row">
			<label for="typofix-exceptions">{t.exceptions}</label>
			<p class="hint">{t.exceptionsHint}</p>
			<textarea class="input" id="typofix-exceptions" rows="3" bind:value={exceptionsText}></textarea>
		</div>

		{#if data.rules && mode !== 'off'}
			<details class="rules">
				<summary>{t.rules} · {data.rules.variant} ({data.rules.items.length - disabled.length}/{data.rules.items.length})</summary>
				<p class="hint">{t.rulesHint}</p>
				<ul>
					{#each data.rules.items as r (r.id)}
						<li>
							<label>
								<input type="checkbox" checked={!disabled.includes(r.id)} disabled={!r.available}
									onchange={(e) => toggleRule(r.id, e.currentTarget.checked)} />
								<span><strong>#{r.id}</strong> {r.name}
									{#if r.alertOnly}<em class="tag">{t.warnOnly}</em>{/if}
									{#if !r.available}<em class="tag">{t.unavailable}</em>{/if}
								</span>
							</label>
							{#if r.example}
								<span class="example">{t.example}: <code>{r.example.before}</code> → <code>{r.example.after}</code></span>
							{/if}
						</li>
					{/each}
				</ul>
			</details>
		{/if}

		<div class="actions">
			<button type="button" class="btn btn-primary" onclick={save} disabled={saving || (mode === 'manual' && !variant)}>
				{#if saving}<span class="ui-spinner" aria-hidden="true"></span>{/if}
				{t.save}
			</button>
		</div>

		<p class="hint source">
			{t.source}: <a href={data.source.url} target="_blank" rel="noopener noreferrer">{data.source.name} {data.source.version}</a>,
			{t.licence} <a href={data.source.licenseUrl} target="_blank" rel="noopener noreferrer">{data.source.license}</a>
			· <a href={TYPOFIX_APPS.url} target="_blank" rel="noopener noreferrer">{t.apps}</a>
		</p>
	{:else}
		<span class="ui-spinner" aria-hidden="true"></span>
	{/if}
</section>

<style>
	.typofix { display: flex; flex-direction: column; gap: 14px; padding: 20px; border: 1px solid var(--color-border); border-radius: var(--radius); background: var(--color-surface); }
	h2 { margin: 0; font-size: var(--text-lg, 1.125rem); }
	.hint { margin: 2px 0 0; color: var(--color-text-muted, #737373); font-size: var(--text-xs, 0.8125rem); }
	.row { display: flex; flex-direction: column; gap: 6px; border: 0; padding: 0; margin: 0; }
	legend { padding: 0; margin-bottom: 6px; font-weight: 600; }
	label { font-weight: 600; }
	.radio { display: flex; align-items: center; gap: 8px; font-weight: 400; min-height: 32px; }
	select, textarea { max-width: 480px; }
	.status { margin: 0; padding: 8px 10px; border-left: 3px solid var(--color-success, #2e7d32); background: var(--color-hover); font-size: var(--text-sm, 0.875rem); }
	.status.warn { border-left-color: var(--color-warning, #b26a00); }
	.rules summary { cursor: pointer; font-weight: 600; min-height: 32px; display: flex; align-items: center; }
	.rules ul { list-style: none; margin: 8px 0 0; padding: 0; display: flex; flex-direction: column; gap: 8px; max-height: 420px; overflow: auto; }
	.rules li label { display: flex; gap: 8px; align-items: flex-start; font-weight: 400; }
	.tag { margin-left: 6px; font-size: var(--text-xs, 0.75rem); color: var(--color-text-muted, #737373); }
	.example { display: block; margin-left: 26px; font-size: var(--text-xs, 0.75rem); color: var(--color-text-muted, #737373); white-space: pre-wrap; }
	.actions { display: flex; gap: 8px; }
	.source a { color: inherit; }
</style>
