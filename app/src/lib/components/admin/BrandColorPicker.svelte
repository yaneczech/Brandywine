<script lang="ts">
	import * as m from '$lib/paraglide/messages';
	import { tick } from 'svelte';
	import { IconPencil, IconX } from '$lib/icons';
	import { generateShades } from '$lib/utils/colors';

	type BrandColor = { id: string; name: string; hex: string; paletteId: string | null };
	type Palette    = { id: string; name: string };

	let {
		value = $bindable(''),
		placeholder = '#000000',
		brandColors = [] as BrandColor[],
		brandPalettes = [] as Palette[],
		compact = false,
	}: {
		value?: string | null;
		placeholder?: string;
		brandColors?: BrandColor[];
		brandPalettes?: Palette[];
		compact?: boolean;
	} = $props();

	let expandedColorId = $state<string | null>(null);
	let shadesAnchor = $state<{ top: number; left: number } | null>(null);
	let shadesEl = $state<HTMLElement | null>(null);
	let customMode = $state(false);
	let bcpEl = $state<HTMLElement | null>(null);

	// Group colors by palette
	const grouped = $derived.by(() => {
		const unpinned = brandColors.filter(c => !c.paletteId);
		const byPalette = brandPalettes.map(p => ({
			palette: p,
			colors: brandColors.filter(c => c.paletteId === p.id),
		})).filter(g => g.colors.length > 0);
		return [...byPalette, ...(unpinned.length ? [{ palette: null, colors: unpinned }] : [])];
	});

	async function openShades(event: MouseEvent, colorId: string) {
		if (expandedColorId === colorId) {
			expandedColorId = null;
			shadesAnchor = null;
			return;
		}
		const btn = event.currentTarget as HTMLElement;
		const rect = btn.getBoundingClientRect();
		expandedColorId = colorId;

		// Approximate width: 11 shades × 27px + padding ≈ 310px
		const approxWidth = 310;
		let left = rect.left;
		if (left + approxWidth > window.innerWidth - 12) {
			left = Math.max(8, window.innerWidth - approxWidth - 12);
		}
		shadesAnchor = { top: rect.bottom + 4, left };

		// After DOM update, recalculate with actual width
		await tick();
		if (shadesEl) {
			const w = shadesEl.offsetWidth;
			const clamped = Math.max(8, Math.min(rect.left, window.innerWidth - w - 12));
			if (clamped !== shadesAnchor.left) {
				shadesAnchor = { top: rect.bottom + 4, left: clamped };
			}
		}
	}

	// Close shades when clicking outside
	$effect(() => {
		if (!expandedColorId) return;
		const close = (e: MouseEvent) => {
			if (bcpEl && !bcpEl.contains(e.target as Node) &&
				shadesEl && !shadesEl.contains(e.target as Node)) {
				expandedColorId = null;
				shadesAnchor = null;
			}
		};
		document.addEventListener('click', close, { capture: true });
		return () => document.removeEventListener('click', close, { capture: true });
	});

	function select(hex: string) {
		value = hex;
		expandedColorId = null;
		shadesAnchor = null;
	}

	const activeColor = $derived(brandColors.find(c => c.id === expandedColorId) ?? null);
	const displayColor = $derived(value || placeholder);
	const pickerColor = $derived(/^#[0-9a-fA-F]{6}$/.test(String(displayColor ?? '')) ? String(displayColor) : '#000000');
	const normalizedValue = $derived((value ?? '').toLowerCase());
	const isCustom = $derived(
		!!normalizedValue && !brandColors.some(c => c.hex.toLowerCase() === normalizedValue) &&
		!brandColors.some(c => generateShades(c.hex).some(s => s.hex.toLowerCase() === normalizedValue))
	);
</script>

<div class="bcp" class:compact bind:this={bcpEl}>
	<!-- Current value pill -->
	<div class="bcp-value">
		<span class="bcp-dot" style="background:{displayColor}"></span>
		<span class="bcp-hex">{value || placeholder}</span>
		{#if value}
			<button class="bcp-clear" type="button" onclick={() => { value = ''; customMode = false; }} title="Vymazat" aria-label="Vymazat barvu">
				<IconX size={14} stroke={2.1} />
			</button>
		{/if}
	</div>

	<!-- Brand color swatches -->
	{#if brandColors.length > 0}
		<div class="bcp-swatches">
			{#each grouped as group (group.palette?.id ?? '__unassigned')}
				<div class="bcp-group">
					{#if group.palette}
						<span class="bcp-palette-name">{group.palette.name}</span>
					{/if}
					<div class="bcp-row">
					{#each group.colors as color (color.id)}
							<button
								class="bcp-swatch"
								type="button"
								class:selected={normalizedValue === color.hex.toLowerCase()}
								class:expanded={expandedColorId === color.id}
								style="background:{color.hex}"
								title={color.name}
								onclick={(e) => openShades(e, color.id)}
							></button>
						{/each}
					</div>
				</div>
			{/each}
		</div>
	{/if}

	<!-- Custom hex input -->
	<div class="bcp-custom">
		<button
			class="bcp-custom-toggle"
			type="button"
			class:active={customMode || isCustom}
			onclick={() => customMode = !customMode}
		>
			{#if isCustom}
				<IconPencil size={13} stroke={1.8} />
				<span>{value}</span>
			{:else}
				<span>{m.brandcolor_custom()}</span>
			{/if}
		</button>
		{#if customMode || isCustom}
			<div class="bcp-custom-row">
				<input type="color" aria-label={m.brandcolor_custom()} value={pickerColor} onchange={(e) => value = (e.currentTarget as HTMLInputElement).value} />
				<input
					class="mono"
					aria-label={m.brandcolor_custom()}
					bind:value
					{placeholder}
					spellcheck="false"
					onchange={(e) => {
						const v = (e.currentTarget as HTMLInputElement).value.trim();
						if (/^#[0-9a-fA-F]{6}$/.test(v)) value = v;
					}}
				/>
			</div>
		{/if}
	</div>
</div>

<!-- Shades popup — rendered in a portal-like fixed overlay -->
{#if activeColor && shadesAnchor}
	<div
		class="bcp-shades"
		bind:this={shadesEl}
		style="top:{shadesAnchor.top}px; left:{shadesAnchor.left}px"
		role="listbox"
		aria-label={m.brandcolor_shades_of({ name: activeColor.name })}
	>
		{#each generateShades(activeColor.hex) as shade (shade.label)}
			<button
				class="bcp-shade"
				type="button"
				role="option"
				aria-selected={normalizedValue === shade.hex.toLowerCase()}
				class:selected={normalizedValue === shade.hex.toLowerCase()}
				style="background:{shade.hex}"
				title="{activeColor.name} {shade.label}"
				onclick={() => select(shade.hex)}
			>
				<span class="bcp-shade-label">{shade.label}</span>
			</button>
		{/each}
		<button
			class="bcp-shade bcp-shade-base"
			type="button"
			role="option"
			aria-selected={normalizedValue === activeColor.hex.toLowerCase()}
			class:selected={normalizedValue === activeColor.hex.toLowerCase()}
			style="background:{activeColor.hex}"
			title="{activeColor.name} (base)"
			onclick={() => select(activeColor.hex)}
		>
			<span class="bcp-shade-label">Base</span>
		</button>
	</div>
{/if}

<style>
	.bcp { display: flex; flex-direction: column; gap: 8px; min-width: 0; }
	.bcp-value {
		display: flex; align-items: center; gap: 8px;
		padding: 4px 8px; border: 1px solid var(--color-border);
		border-radius: var(--radius); background: var(--color-surface); min-height: 34px;
		min-width: 0;
	}
	.bcp-dot { width: 16px; height: 16px; border-radius: var(--radius-sm); border: 1px solid rgba(0,0,0,.12); flex-shrink: 0; }
	.bcp-hex {
		font-family: var(--font-mono); font-size: var(--text-sm); flex: 1;
		color: var(--color-text); min-width: 0;
		overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
	}
	.bcp-clear {
		display: grid; place-items: center;
		width: 24px; height: 24px;
		border: none; background: none; cursor: pointer;
		color: var(--color-muted); padding: 0; border-radius: var(--radius);
	}
	.bcp-clear:hover { color: var(--color-text); background: color-mix(in srgb, var(--color-accent) 7%, transparent); }
	.bcp-palette-name {
		font-size: var(--text-2xs); font-weight: 600; color: var(--color-muted);
		text-transform: uppercase; letter-spacing: var(--tracking-eyebrow);
		margin-top: 4px; display: block;
	}
	.bcp-swatches { display: flex; flex-direction: column; gap: .2rem; }
	.bcp-group { min-width: 0; }
	.bcp-row { display: flex; flex-wrap: wrap; gap: 4px; }
	.bcp-swatch {
		width: 26px; height: 26px; border-radius: var(--radius);
		border: 2px solid transparent; cursor: pointer;
		transition: transform .1s, border-color .1s;
		outline: 1px solid rgba(0,0,0,.1);
	}
	.bcp-swatch:hover { transform: scale(1.15); }
	.bcp-swatch.selected { border-color: var(--color-accent); outline: 2px solid var(--color-accent); }
	.bcp-swatch.expanded { outline: 2px solid var(--color-accent); opacity: .8; }

	/* Shades popup — fixed overlay, above everything */
	.bcp-shades {
		position: fixed;
		z-index: 9000;
		display: flex;
		gap: 3px;
		overflow-x: auto;
		max-width: calc(100vw - 16px);
		background: var(--color-surface-raised, #fff);
		border: 1px solid var(--color-border);
		border-radius: var(--radius-lg);
		padding: 8px 8px 24px; /* bottom room for shade labels */
		box-shadow: 0 8px 32px rgba(0,0,0,.18);
		/* Hide scrollbar visually but keep it functional */
		scrollbar-width: thin;
		scrollbar-color: var(--color-border) transparent;
	}
	.bcp-shade {
		width: 24px; min-width: 24px; height: 40px;
		border-radius: var(--radius-sm); border: 2px solid transparent;
		cursor: pointer; position: relative;
		outline: 1px solid rgba(0,0,0,.08);
		transition: transform .1s;
		flex-shrink: 0;
	}
	.bcp-shade:hover { transform: scaleY(1.1); }
	.bcp-shade.selected { border-color: var(--color-accent); outline: 2px solid var(--color-accent); }
	.bcp-shade-label {
		position: absolute; bottom: -16px; left: 50%; transform: translateX(-50%);
		font-size: .5rem; color: var(--color-muted); white-space: nowrap; pointer-events: none;
	}
	.bcp-shade-base { margin-left: 4px; outline: 2px solid rgba(0,0,0,.2); }

	.bcp-custom-toggle {
		display: inline-flex; align-items: center; gap: 4px;
		border: none; background: none; cursor: pointer;
		color: var(--color-muted); font-size: var(--text-xs); text-align: left; padding: 0; min-height: 24px;
		text-decoration: underline; text-underline-offset: 2px; max-width: 100%;
	}
	.bcp-custom-toggle span { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
	.bcp-custom-toggle.active { color: var(--color-text); }
	.bcp-custom-row { display: flex; align-items: center; gap: 8px; margin-top: 4px; min-width: 0; }
	.bcp-custom-row input[type="color"] { width: 36px; height: 30px; padding: 2px; border: 1px solid var(--color-border); border-radius: var(--radius); cursor: pointer; }
	.bcp-custom-row .mono {
		font-family: var(--font-mono); font-size: var(--text-sm); flex: 1; min-width: 0;
		border: 1px solid var(--color-border); border-radius: var(--radius);
		padding: 4px 8px; background: var(--color-surface); color: var(--color-text);
	}

	/* Compact variant */
	.bcp.compact .bcp-swatches {
		display: grid; grid-template-columns: repeat(auto-fit, minmax(88px, 1fr)); gap: 8px;
	}
	.bcp.compact .bcp-row { gap: .22rem; }
	.bcp.compact .bcp-swatch { width: 24px; height: 24px; border-radius: var(--radius); }
	.bcp.compact .bcp-palette-name { margin: 0 0 4px; font-size: var(--text-2xs); }
</style>
