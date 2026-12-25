<script lang="ts">
	import type { BlockRenderProps } from '../types';
	import { contrastRatio } from '$lib/utils/colors';
	import { configString } from '../_shared/config';
	import { IconArrowsHorizontal } from '$lib/icons';
	import { useManualStrings } from '$lib/manual/ui-strings';

	const { block, data }: BlockRenderProps = $props();
	const strings = useManualStrings();
	const t = $derived(strings());

	const cfgStr = (key: string, fallback = '') => configString(block.config, key, fallback);

	// svelte-ignore state_referenced_locally
	let contrastFg = $state(typeof block.config.foreground === 'string' ? block.config.foreground : (data.colorRows[0]?.hex ?? '#171717'));
	// svelte-ignore state_referenced_locally
	let contrastBg = $state(typeof block.config.background === 'string' ? block.config.background : '#ffffff');

	const isHex = (value: string) => /^#[0-9a-f]{6}$/i.test(value);
	const fg = $derived(isHex(contrastFg) ? contrastFg : '#171717');
	const bg = $derived(isHex(contrastBg) ? contrastBg : '#ffffff');

	// What is being typed into a HEX field; the colour changes once the code is complete
	let typing = $state<{ fg?: string; bg?: string }>({});
	function typeHex(which: 'fg' | 'bg', value: string) {
		typing[which] = value;
		const hex = `#${value.trim().replace(/^#/, '')}`;
		if (!isHex(hex)) return;
		if (which === 'fg') contrastFg = hex; else contrastBg = hex;
	}
	// Unrounded ratio drives thresholds; display truncates (never rounds up past a threshold)
	const ratio = $derived(contrastRatio(fg, bg));
	const ratioLabel = $derived((Math.floor(ratio * 100 + 1e-9) / 100).toFixed(2));
	const paletteForChecker = $derived(data.colorRows.length ? data.colorRows : []);

	const uid = $props.id();
	type SamplePart = 'heading' | 'subheading' | 'lead' | 'body' | 'compact';
	let mode = $state<'article' | 'compact'>('article');
	let showSubheading = $state(false);
	let edits = $state<Partial<Record<SamplePart, string>>>({});
	const defaults = $derived({
		heading: t.sampleDefaultHeading,
		subheading: t.sampleDefaultSubheading,
		lead: t.sampleDefaultLead,
		body: cfgStr('sample') || t.sampleDefaultBody,
		compact: cfgStr('sample') || t.pangram,
	});
	const sampleEdited = $derived(Object.entries(edits).some(
		([part, text]) => text !== defaults[part as SamplePart]
	));
	let articleButton: HTMLButtonElement;
	let compactButton: HTMLButtonElement;

	function fitSample(node: HTMLTextAreaElement, _text: string) {
		if (CSS.supports('field-sizing', 'content')) return;
		function resize() {
			node.style.height = 'auto';
			node.style.height = `${node.scrollHeight}px`;
		}
		let width = node.clientWidth;
		const observer = new ResizeObserver(() => {
			if (width === node.clientWidth) return;
			width = node.clientWidth;
			resize();
		});
		resize();
		observer.observe(node);
		return { update: resize, destroy: () => observer.disconnect() };
	}
</script>

{#snippet sample(part: SamplePart, label: string)}
	{@const text = edits[part] ?? defaults[part]}
	<textarea
		use:fitSample={text}
		class="cc-sample cc-{part}"
		rows="1"
		spellcheck="false"
		autocomplete="off"
		aria-label={label}
		aria-describedby="{uid}-hint"
		value={text}
		oninput={(event) => { edits[part] = event.currentTarget.value; }}
	></textarea>
{/snippet}

<div class="cc-block">
	<div class="cc-example">
		<div class="cc-modes" role="group" aria-label={t.sampleModes}>
			<button bind:this={articleButton} type="button" aria-pressed={mode === 'article'} onclick={() => { mode = 'article'; }}>{t.sampleArticle}</button>
			<button bind:this={compactButton} type="button" aria-pressed={mode === 'compact'} onclick={() => { mode = 'compact'; }}>{t.sampleCompact}</button>
		</div>
		<div class="cc-preview" class:compact={mode === 'compact'} style="background:{bg}; color:{fg}">
			{#if mode === 'article'}
				{@render sample('heading', t.sampleHeading)}
				{@render sample('lead', t.sampleLead)}
				{#if showSubheading}
					{@render sample('subheading', t.sampleSubheading)}
				{/if}
				{@render sample('body', t.sampleBody)}
			{:else}
				<span class="cc-big" aria-hidden="true">Aa</span>
				{@render sample('compact', t.sampleText)}
			{/if}
		</div>
		<div class="cc-sample-meta">
			<span class="cc-hint" id="{uid}-hint">{t.sampleEditHint}</span>
			{#if mode === 'article'}
				<button type="button" aria-pressed={showSubheading} onclick={() => { showSubheading = !showSubheading; }}>
					{showSubheading ? t.sampleHideSubheading : t.sampleShowSubheading}
				</button>
			{/if}
			{#if sampleEdited}
				<button type="button" onclick={() => {
					edits = {};
					(mode === 'article' ? articleButton : compactButton).focus();
				}}>{t.resetSample}</button>
			{/if}
		</div>
	</div>
	<div class="cc-controls">
		{#each [['fg', t.textColor], ['bg', t.backgroundColor]] as [which, label] (which)}
			<div class="cc-field">
				<span class="cc-label">{label}</span>
				<div class="cc-input">
					<input type="color" value={which === 'fg' ? fg : bg} oninput={(e) => { const v = (e.target as HTMLInputElement).value; if (which === 'fg') contrastFg = v; else contrastBg = v; }} aria-label={label} />
					<input type="text" value={typing[which as 'fg' | 'bg'] ?? (which === 'fg' ? fg : bg).toUpperCase()} maxlength="7" spellcheck="false"
						oninput={(e) => typeHex(which as 'fg' | 'bg', e.currentTarget.value)}
							onblur={() => (typing[which as 'fg' | 'bg'] = undefined)} aria-label="{label} HEX" />
				</div>
				{#if paletteForChecker.length}
					<div class="cc-swatches">
						{#each paletteForChecker as c (c.id)}
							<button class="cc-swatch" class:active={(which === 'fg' ? fg : bg).toLowerCase() === c.hex.toLowerCase()} style="background:{c.hex}" title={c.name} aria-label="{label}: {c.name}"
								onclick={() => { if (which === 'fg') contrastFg = c.hex; else contrastBg = c.hex; }}></button>
						{/each}
					</div>
				{/if}
			</div>
		{/each}
		<button class="cc-swap" onclick={() => { const tmp = contrastFg; contrastFg = contrastBg; contrastBg = tmp; }} aria-label={t.swapColors}><IconArrowsHorizontal size={16} stroke={1.9} /> {t.swapColors}</button>
	</div>
	<div class="cc-results">
		<div class="cc-ratio"><span>{t.contrastRatio}</span><strong>{ratioLabel}:1</strong></div>
		{#each [[t.smallText, 4.5, 7], [t.largeText, 3, 4.5], [t.uiComponents, 3, null]] as [label, aa, aaa] (label)}
			{@const level = aaa !== null && ratio >= Number(aaa) ? 'AAA' : ratio >= Number(aa) ? 'AA' : null}
			<div class="cc-row" class:fail={!level}>
				<span>{label}</span>
				<em>{level ?? t.fail}</em>
			</div>
		{/each}
	</div>
</div>

<style>
	.cc-block {
		display: grid; grid-template-columns: minmax(0, 1.2fr) minmax(0, 1fr); gap: 0 clamp(1.5rem, 3vw, 2.5rem);
	}
	.cc-example { grid-row: span 2; display: flex; flex-direction: column; gap: 10px; min-width: 0; }
	.cc-modes, .cc-sample-meta { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 10px; }
	.cc-preview { flex: 1; display: flex; flex-direction: column; gap: 14px; min-height: 200px; padding: clamp(1.25rem, 5%, 2.5rem); border-radius: var(--manual-radius); box-shadow: inset 0 0 0 1px color-mix(in srgb, currentColor 8%, transparent); transition: background .2s ease, color .2s ease; }
	.cc-preview.compact { justify-content: center; }
	.cc-big, .cc-sample.cc-heading, .cc-sample.cc-subheading {
		font-family: var(--manual-font-heading, var(--manual-font));
		font-weight: var(--manual-display-weight, 500);
	}
	.cc-big { font-size: clamp(3.5rem, 8vw, 6rem); line-height: 1; letter-spacing: normal; }
	.cc-sample {
		display: block; box-sizing: border-box; width: calc(100% + 12px); min-width: 0; min-height: 1lh; margin: 0 -6px; padding: 2px 6px;
		border: 0; border-radius: var(--manual-control-radius); outline: none; resize: none; overflow: hidden;
		background: transparent; color: inherit; caret-color: currentColor;
		font: inherit; font-size: var(--text-md); line-height: 1.55; letter-spacing: normal;
		overflow-wrap: anywhere; word-break: break-word; white-space: pre-wrap;
		field-sizing: content; cursor: text;
		box-shadow: inset 0 0 0 1px transparent; transition: box-shadow .15s ease;
	}
	.cc-sample.cc-heading { font-size: clamp(1.65rem, 4vw, 2.5rem); line-height: 1.15; }
	.cc-sample.cc-subheading { font-size: var(--text-xl); line-height: 1.25; }
	.cc-sample.cc-lead, .cc-sample.cc-compact { font-size: var(--text-lg); line-height: 1.45; }
	.cc-sample:hover { box-shadow: inset 0 0 0 1px color-mix(in srgb, currentColor 22%, transparent); }
	.cc-sample:focus-visible, .cc-sample:focus { box-shadow: inset 0 0 0 1px color-mix(in srgb, currentColor 55%, transparent); }
	.cc-sample::selection { background: color-mix(in srgb, currentColor 22%, transparent); color: inherit; }
	.cc-hint { color: var(--manual-muted); font-size: var(--text-xs); }
	.cc-modes button, .cc-sample-meta button {
		min-height: 32px; padding: 4px 10px; border: 1px solid var(--manual-border); border-radius: var(--manual-control-radius);
		background: var(--manual-surface); color: var(--manual-ink); font: inherit; font-size: var(--text-xs); font-weight: 500; letter-spacing: normal; cursor: pointer;
	}
	.cc-modes button[aria-pressed='true'] { border-color: var(--manual-ink); }
	.cc-modes button:focus-visible, .cc-sample-meta button:focus-visible { outline: 2px solid var(--manual-ink); outline-offset: 2px; }
	.cc-controls { display: flex; flex-direction: column; gap: 16px; padding: 0 0 20px; border-bottom: 1px solid var(--manual-border); }
	.cc-field { display: flex; flex-direction: column; gap: 8px; }
	.cc-label { font-size: var(--manual-label-size); font-weight: 500; letter-spacing: var(--manual-label-tracking); text-transform: uppercase; color: var(--manual-muted); }
	.cc-input { display: flex; align-items: center; gap: 8px; }
	.cc-input input[type="color"] {
		-webkit-appearance: none; -moz-appearance: none; appearance: none;
		box-sizing: border-box; flex: none; display: block; width: 36px; height: 36px; margin: 0; padding: 0;
		border: 1px solid var(--manual-border); border-radius: var(--manual-control-radius);
		background: transparent; overflow: hidden; cursor: pointer;
		transition: border-color .15s ease;
	}
	.cc-input input[type="color"]:hover { border-color: var(--manual-border-strong); }
	.cc-input input[type="color"]::-webkit-color-swatch-wrapper { padding: 0; margin: 0; border: 0; border-radius: 0; }
	.cc-input input[type="color"]::-webkit-color-swatch { border: 0; border-radius: max(0px, calc(var(--manual-control-radius) - 1px)); }
	.cc-input input[type="color"]::-moz-color-swatch { box-sizing: border-box; width: 100%; height: 100%; margin: 0; border: 0; border-radius: max(0px, calc(var(--manual-control-radius) - 1px)); }
	.cc-input input[type="color"]::-moz-focus-inner { padding: 0; border: 0; }
	.cc-input input:focus { outline: none; }
	.cc-input input:focus-visible,
	.cc-swatch:focus-visible,
	.cc-swap:focus-visible { outline: 2px solid var(--manual-ink); outline-offset: 2px; }
	.cc-input input[type="text"] {
		flex: 1; min-width: 0; height: 36px; padding: 0 12px; border: 1px solid var(--manual-border); border-radius: var(--manual-control-radius);
		background: transparent; color: var(--manual-ink); font-family: var(--manual-mono, monospace); font-size: var(--text-sm);
		transition: border-color .15s ease;
	}
	.cc-input input[type="text"]:hover { border-color: var(--manual-border-strong); }
	.cc-swatches { display: flex; flex-wrap: wrap; gap: 8px; }
	.cc-swatch { width: 24px; height: 24px; padding: 0; border: 0; box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--manual-ink) 14%, transparent); border-radius: 50%; cursor: pointer; }
	.cc-swatch.active { outline: 1px solid var(--manual-ink); outline-offset: 2px; }
	.cc-swap {
		display: inline-flex; align-items: center; gap: 8px; align-self: flex-start; height: 32px; padding: 0 12px;
		border: 1px solid var(--manual-border); border-radius: var(--manual-control-radius); background: transparent; color: var(--manual-ink);
		font-family: inherit; font-size: var(--text-sm); font-weight: 500; cursor: pointer;
		transition: border-color .15s ease;
	}
	.cc-swap:hover { border-color: var(--manual-border-strong); }
	.cc-results { display: flex; flex-direction: column; padding: 16px 0 0; }
	.cc-ratio { display: flex; align-items: baseline; justify-content: space-between; margin-bottom: 8px; font-size: var(--text-sm); color: var(--manual-muted); }
	.cc-ratio strong { color: var(--manual-ink); font-size: var(--text-3xl); font-weight: 500; letter-spacing: var(--tracking-tight); font-variant-numeric: tabular-nums; }
	.cc-row { display: flex; align-items: center; justify-content: space-between; gap: 16px; padding: 8px 0; border-top: 1px solid var(--manual-border); font-size: var(--text-sm); color: var(--manual-ink); }
	.cc-row em {
		--cc-tone: color-mix(in srgb, var(--manual-success) 62%, var(--manual-ink));
		flex: none; padding: 2px 8px; border-radius: 999px;
		background: color-mix(in srgb, var(--manual-success) 12%, transparent); color: var(--cc-tone);
		font-size: var(--text-xs); font-style: normal; font-weight: 600; line-height: 1.4; letter-spacing: .04em; font-variant-numeric: tabular-nums;
	}
	.cc-row.fail em {
		--cc-tone: color-mix(in srgb, var(--manual-danger) 80%, var(--manual-ink));
		background: color-mix(in srgb, var(--manual-danger) 12%, transparent);
	}
	@container manual-blocks (max-width: 640px) {
		.cc-block { grid-template-columns: minmax(0, 1fr); }
		.cc-example { grid-row: auto; margin-bottom: 20px; }
	}
</style>
