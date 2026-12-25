<script lang="ts">
	import UnsavedGuard from '$lib/components/ui/UnsavedGuard.svelte';
	import { toast } from '$lib/ui/toast.svelte';
	import { invalidateAll } from '$app/navigation';
	import type { PageData } from './$types';
	import * as m from '$lib/paraglide/messages';
	import {
		IconAlertTriangle,
		IconAt,
		IconBook2,
		IconCheck,
		IconExternalLink,
		IconFolder,
		IconGlobe,
		IconLink,
		IconLock,
		IconPalette,
		IconPhoto,
		IconRefresh,
		IconRosette,
		IconSparkles,
		IconSun,
		IconMoon,
		IconDeviceDesktop,
		IconArrowsExchange,
		IconTypography
	} from '$lib/icons';
	import ManualThemeColorField from '$lib/components/admin/ManualThemeColorField.svelte';
	import AssetPickerModal from '$lib/components/admin/AssetPickerModal.svelte';
	import { generateShades, contrastRatio } from '$lib/utils/colors';
	import { getLocale } from '$lib/paraglide/runtime';
	import ShareLinksPanel from './ShareLinksPanel.svelte';

	const { data }: { data: PageData } = $props();

	type AccessMode = 'public' | 'password' | 'email_whitelist' | 'token';
	type ManualThemeMode = 'light' | 'dark' | 'system' | 'toggle';
	type ManualTypographyPreset = 'editorial' | 'neutral' | 'technical';
	type ManualLandingLayout = 'editorial' | 'grid' | 'gallery';
	type BrandColor  = { id: string; name: string; hex: string; paletteId: string | null };
	type BrandPalette = { id: string; name: string };
	const brandColors   = $derived((data.brandColors   ?? []) as BrandColor[]);
	const brandPalettes = $derived((data.brandPalettes ?? []) as BrandPalette[]);
	type BrandFont = { id: string; name: string; role: string | null };
	const brandFonts = $derived((data.brandFonts ?? []) as BrandFont[]);

	type Settings = typeof data.settings & {
		activeLanguages?: string[] | null;
		emailWhitelist?: string[] | null;
		accessMode: AccessMode;
		accessPasswordConfigured?: boolean;
		manualThemeMode?: ManualThemeMode | null;
		manualBackgroundColor?: string | null;
		manualBackgroundColorDark?: string | null;
		manualSurfaceColor?: string | null;
		manualSurfaceColorDark?: string | null;
		manualTextColor?: string | null;
		manualTextColorDark?: string | null;
		manualMutedColor?: string | null;
		manualMutedColorDark?: string | null;
		manualAccentColor?: string | null;
		manualAccentColorDark?: string | null;
		manualBorderRadius?: number | null;
		manualNumbering?: boolean | null;
		manualTypographyPreset?: ManualTypographyPreset | null;
		manualLandingLayout?: ManualLandingLayout | null;
		manualHeadingFontId?: string | null;
		manualBodyFontId?: string | null;
		logoDarkPath?: string | null;
	};

	// svelte-ignore state_referenced_locally
	let s = $state<Settings>({ ...data.settings } as Settings);
	let saving = $state(false);
	let accessPassword = $state('');
	// svelte-ignore state_referenced_locally
	let whitelistText = $state((s.emailWhitelist ?? []).join('\n'));
	let assetPickerTarget = $state<'logo' | 'logoDark' | 'favicon' | null>(null);

	// svelte-ignore state_referenced_locally
	let originalString = $state(JSON.stringify($state.snapshot(s)));
	// svelte-ignore state_referenced_locally
	let originalWhitelist = $state((s.emailWhitelist ?? []).join('\n'));
	const savedAccessMode = $derived((JSON.parse(originalString) as { accessMode?: AccessMode }).accessMode);
	const isDirty = $derived(JSON.stringify(s) !== originalString || accessPassword.trim() !== '' || whitelistText !== originalWhitelist);
	const manualLanguage = $derived((s.defaultLanguage === 'cs' ? 'cs' : 'en') as 'cs' | 'en');
	const themeDefaults = {
		light: { bg: '#FBFAF8', surface: '#FFFFFF', text: '#171717', muted: '#737373' },
		dark: { bg: '#101010', surface: '#171717', text: '#F4F4F4', muted: '#A3A3A3' }
	};
	let previewFrame = $state<HTMLIFrameElement | null>(null);

	const manualTheme = $derived.by(() => {
		const mode = (s.manualThemeMode ?? 'light') as ManualThemeMode;
		const accentLight = s.manualAccentColor || s.primaryColor || '#92234A';
		const accentDark = s.manualAccentColorDark || accentLight;
		const light = {
			bg:      s.manualBackgroundColor     || themeDefaults.light.bg,
			surface: s.manualSurfaceColor        || themeDefaults.light.surface,
			text:    s.manualTextColor           || themeDefaults.light.text,
			muted:   s.manualMutedColor          || themeDefaults.light.muted,
		};
		const dark = {
			bg:      s.manualBackgroundColorDark || themeDefaults.dark.bg,
			surface: s.manualSurfaceColorDark    || themeDefaults.dark.surface,
			text:    s.manualTextColorDark       || themeDefaults.dark.text,
			muted:   s.manualMutedColorDark      || themeDefaults.dark.muted,
		};
		return { mode, accentLight, accentDark, light, dark, radius: radiusValue(s.manualBorderRadius) };
	});
	const primaryColorInputValue = $derived(
		/^#[0-9a-fA-F]{6}$/.test(String(s.primaryColor ?? '')) ? String(s.primaryColor) : '#92234A'
	);
	const readinessItems = $derived([
		{
			label: m.brand_identity_item(),
			detail: s.name && s.primaryColor ? `${s.name} · ${s.primaryColor}` : m.brand_identity_item(),
			done: Boolean(s.name && s.primaryColor),
			icon: IconRosette
		},
		{
			label: m.brand_logo_item(),
			detail: s.logoPath ?? '—',
			done: Boolean(s.logoPath),
			icon: IconPhoto
		},
		{
			label: m.brand_colors_item(),
			detail: countLabel(data.health.colorCount, m.brand_color(), m.brand_colors()),
			done: data.health.colorCount > 0,
			icon: IconPalette
		},
		{
			label: m.brand_typography_item(),
			detail: `${countLabel(data.health.fontCount, m.brand_font(), m.brand_fonts())} · ${countLabel(data.health.styleCount, m.brand_style(), m.brand_styles())}`,
			done: data.health.fontCount > 0 && data.health.styleCount > 0,
			icon: IconTypography
		},
		{
			label: m.brand_assets_item(),
			detail: countLabel(data.health.assetCount, m.brand_asset(), m.brand_assets()),
			done: data.health.assetCount > 0,
			icon: IconFolder
		},
		{
			label: m.brand_pages_item(),
			detail: `${data.health.publishedPageCount}/${data.health.manualPageCount}`,
			done: data.health.publishedPageCount > 0,
			icon: IconBook2
		}
	]);
	const readinessScore = $derived(Math.round((readinessItems.filter(item => item.done).length / readinessItems.length) * 100));

	function parseWhitelist() {
		return whitelistText
			.split(/\r?\n/)
			.map(line => line.trim())
			.filter(Boolean);
	}

	function countLabel(count: number, one: string, many: string) {
		return `${count} ${count === 1 ? one : many}`;
	}

	function assetSrc(path: string | null | undefined): string {
		if (!path) return '';
		if (/^(https?:)?\/\//.test(path) || path.startsWith('/')) return path;
		return `/uploads/${path.replace(/^\/+/, '')}`;
	}

	function pickerTitle() {
		if (assetPickerTarget === 'favicon') return m.brand_choose_favicon();
		if (assetPickerTarget === 'logoDark') return m.brand_choose_logo_dark_mode();
		return m.brand_choose_logo();
	}

	function pickerHint() {
		return assetPickerTarget === 'favicon' ? m.brand_picker_hint_favicon() : m.brand_picker_hint_asset();
	}

	function openAssetPicker(target: 'logo' | 'logoDark' | 'favicon') {
		assetPickerTarget = target;
	}

	function selectAssetUrl(url: string) {
		if (assetPickerTarget === 'logo') s.logoPath = url;
		if (assetPickerTarget === 'logoDark') s.logoDarkPath = url;
		if (assetPickerTarget === 'favicon') s.faviconPath = url;
		assetPickerTarget = null;
	}

	// Sample copy for the theme preview, in the manual's language
	function manualPreviewText(key: 'title' | 'sub' | 'overview' | 'colors' | 'typography' | 'assets' | 'content') {
		const texts = {
			title: m.brand_preview_title, sub: m.brand_preview_sub, overview: m.brand_preview_overview,
			colors: m.brand_preview_colors, typography: m.brand_preview_typography, assets: m.brand_preview_assets,
			content: m.brand_preview_content,
		};
		return texts[key]({}, { locale: manualLanguage });
	}

	function themeModeLabel(mode: ManualThemeMode) {
		return { light: m.brand_theme_light, dark: m.brand_theme_dark, toggle: m.brand_theme_toggle, system: m.brand_theme_system }[mode]();
	}

	function themeModeDescription(mode: ManualThemeMode) {
		return { light: m.brand_theme_light_desc, dark: m.brand_theme_dark_desc, toggle: m.brand_theme_toggle_desc, system: m.brand_theme_system_desc }[mode]();
	}

	function typographyPresetLabel(preset: ManualTypographyPreset) {
		return { editorial: m.brand_type_editorial, neutral: m.brand_type_neutral, technical: m.brand_type_technical }[preset]();
	}

	function typographyPresetDescription(preset: ManualTypographyPreset) {
		return { editorial: m.brand_type_editorial_desc, neutral: m.brand_type_neutral_desc, technical: m.brand_type_technical_desc }[preset]();
	}

	function landingLayoutLabel(layout: ManualLandingLayout) {
		return { editorial: m.brand_layout_editorial, grid: m.brand_layout_grid, gallery: m.brand_layout_gallery }[layout]();
	}

	function autoGenerateTheme() {
		if (!brandColors.length) return;

		function lum(hex: string) {
			const r = parseInt(hex.slice(1,3),16)/255, g = parseInt(hex.slice(3,5),16)/255, b = parseInt(hex.slice(5,7),16)/255;
			const toLinear = (x: number) => x <= 0.03928 ? x/12.92 : ((x+0.055)/1.055)**2.4;
			return 0.2126*toLinear(r) + 0.7152*toLinear(g) + 0.0722*toLinear(b);
		}

		function unique(values: string[]) {
			return [...new Set(values.map((hex) => hex.toLowerCase()))].map((hex) => hex.toUpperCase());
		}

		function sample<T>(values: T[], fallback: T): T {
			if (!values.length) return fallback;
			return values[Math.floor(Math.random() * values.length)] ?? fallback;
		}

		function candidates(min: number, max: number, fallback: string) {
			const matches = allHexes.filter((hex) => {
				const value = lum(hex);
				return value >= min && value <= max;
			});
			return matches.length ? matches : [fallback];
		}

		function readable(candidates: string[], backgrounds: string[], minRatio: number, fallback: string) {
			return candidates.filter((hex) => backgrounds.every((bg) => contrastRatio(hex, bg) >= minRatio)).length
				? candidates.filter((hex) => backgrounds.every((bg) => contrastRatio(hex, bg) >= minRatio))
				: [fallback];
		}

		function awayFrom(hexes: string[], compare: string, minLumDelta: number) {
			const filtered = hexes.filter((hex) => Math.abs(lum(hex) - lum(compare)) >= minLumDelta);
			return filtered.length ? filtered : hexes;
		}

		const allHexes = unique(brandColors.flatMap((color) => [
			color.hex,
			...generateShades(color.hex).map((shade) => shade.hex)
		]));
		const lightest = [...allHexes].sort((a,b) => lum(b) - lum(a))[0] ?? '#FBFAF8';
		const darkest = [...allHexes].sort((a,b) => lum(a) - lum(b))[0] ?? '#101010';

		const lightBg = sample(candidates(0.82, 1, lightest), '#FBFAF8');
		const lightSurface = sample(awayFrom(candidates(Math.min(0.86, lum(lightBg)), 1, '#FFFFFF'), lightBg, 0.015), '#FFFFFF');
		const lightText = sample(readable(candidates(0, 0.22, '#171717'), [lightBg, lightSurface], 4.5, '#171717'), '#171717');
		const lightMuted = sample(readable(candidates(0.18, 0.42, '#737373'), [lightBg, lightSurface], 3, '#737373'), '#737373');

		const darkBg = sample(candidates(0, 0.08, darkest), '#101010');
		const darkSurface = sample(awayFrom(candidates(0.02, 0.16, '#171717'), darkBg, 0.012), '#171717');
		const darkText = sample(readable(candidates(0.72, 1, '#F4F4F4'), [darkBg, darkSurface], 4.5, '#F4F4F4'), '#F4F4F4');
		const darkMuted = sample(readable(candidates(0.42, 0.82, '#A3A3A3'), [darkBg, darkSurface], 3, '#A3A3A3'), '#A3A3A3');

		const accentSeeds = unique(brandColors.map((color) => color.hex));
		const allAccentShades = unique(accentSeeds.flatMap((hex) => [hex, ...generateShades(hex).map((shade) => shade.hex)]));

		// Light accent: readable on light backgrounds (contrast ≥ 3)
		const accentLightOptions = readable(allAccentShades, [lightBg, lightSurface], 3, s.primaryColor ?? '#92234A');
		const accentLight = sample(accentLightOptions, s.primaryColor ?? '#92234A');

		// Dark accent: use ALL brand shades, filter for contrast ≥ 3 on dark backgrounds
		// Prefer brighter shades (lum > 0.18) — more visible on dark backgrounds
		const accentDarkReadable = readable(allAccentShades, [darkBg, darkSurface], 3, accentLight);
		const accentDarkBright = accentDarkReadable.filter(h => lum(h) > 0.18);
		const accentDark = sample(accentDarkBright.length ? accentDarkBright : accentDarkReadable, accentLight);

		s = {
			...s,
			manualBackgroundColor: lightBg,
			manualSurfaceColor: lightSurface,
			manualTextColor: lightText,
			manualMutedColor: lightMuted,
			manualBackgroundColorDark: darkBg,
			manualSurfaceColorDark: darkSurface,
			manualTextColorDark: darkText,
			manualMutedColorDark: darkMuted,
			manualAccentColor: accentLight,
			manualAccentColorDark: accentDark
		}
	}

	function resetThemeColors() {
		s = {
			...s,
			manualBackgroundColor:     null,
			manualSurfaceColor:        null,
			manualTextColor:           null,
			manualMutedColor:          null,
			manualBackgroundColorDark: null,
			manualSurfaceColorDark:    null,
			manualTextColorDark:       null,
			manualMutedColorDark:      null,
			manualAccentColor:         null,
			manualAccentColorDark:     null,
		};
	}

	function radiusValue(value: number | null | undefined) {
		const radius = Number(value ?? 8);
		if (!Number.isFinite(radius)) return 8;
		return Math.min(32, Math.max(0, Math.round(radius)));
	}

	function modeLabel(mode: AccessMode) {
		return { public: m.brand_access_public, password: m.brand_access_password, email_whitelist: m.brand_access_email_whitelist, token: m.brand_access_token }[mode]();
	}

	// Token-mode copy, inline per admin locale
	const tokenText = getLocale() === 'cs'
		? { card: 'Platné osobní odkazy', desc: 'Manuál otevře jen platný, nezrušený sdílený odkaz. Správci a editoři mají přístup vždy, ostatní přihlášení potřebují odkaz.' }
		: { card: 'Valid personal links', desc: 'Only a valid, unrevoked shared link opens the manual. Admins and editors always have access; other signed-in users need a link.' };

	function modeDescription(mode: AccessMode) {
		if (mode === 'token') return tokenText.desc;
		return { public: m.brand_access_public_desc, password: m.brand_access_password_desc, email_whitelist: m.brand_access_email_whitelist_desc }[mode]();
	}

	async function save() {
		saving = true;
		try {
			const payload: Record<string, unknown> = {
				...s,
				activeLanguages: [s.defaultLanguage ?? 'en'],
				emailWhitelist: parseWhitelist()
			};
			if (accessPassword.trim()) payload.accessPassword = accessPassword.trim();
			else delete payload.accessPassword;

			const res = await fetch('/api/settings', {
				method: 'PATCH',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify(payload)
			});
			if (!res.ok) throw new Error((await res.text()) || 'Unable to save brand settings');
			const updated = await res.json();
			s = { ...updated };
			whitelistText = (s.emailWhitelist ?? []).join('\n');
			originalString = JSON.stringify($state.snapshot(s));
			originalWhitelist = whitelistText;
			accessPassword = '';
			toast.success(m.brand_saved());
			// Refresh iframe so the preview reflects the saved state
			previewFrame?.contentWindow?.location.reload();
			// Re-run the admin layout load so the shell picks up the new accent
			void invalidateAll();
		} catch (e) {
			toast.error(e instanceof Error ? e.message : m.common_error());
		} finally {
			saving = false;
		}
	}
</script>

<UnsavedGuard dirty={isDirty} />

<svelte:head>
	<title>{m.brand_title()} · {s.systemName ?? 'Brandywine'}</title>
</svelte:head>

<div class="page ap">
	<div class="ap-topbar">
		<div>
			<h1 class="ap-title">{m.brand_title()}</h1>
			<a class="admin-help-link" href="/admin/help/access" target="_blank" rel="noopener">{getLocale() === 'cs' ? 'Návod k přístupu a sdílení (nová záložka)' : 'Access and sharing guide (new tab)'}</a>
			<p class="ap-sub">{m.brand_sub()}</p>
		</div>
		<div class="ap-actions">
			<button class="btn btn-primary" onclick={save} disabled={saving || !isDirty}>
				{saving ? m.brand_saving() : m.brand_save()}
			</button>
		</div>
	</div>


	<section class="overview">
		<div class="brand-card">
			<div class="manual-iframe-wrap">
				<iframe
					bind:this={previewFrame}
					src="/"
					title={m.brand_brand_manual_preview()}
					class="manual-iframe"
					scrolling="no"
					tabindex="-1"
					aria-hidden="true"
				></iframe>
			</div>
			<div class="iframe-actions">
				<a href="/" target="_blank" rel="noopener noreferrer" class="btn btn-secondary btn-sm">
					<IconExternalLink size={13} stroke={1.75} />
					{m.brand_open_manual()}
				</a>
				<button type="button" class="btn btn-secondary btn-sm" onclick={() => previewFrame?.contentWindow?.location.reload()}>
					<IconRefresh size={13} stroke={1.75} />
					{m.brand_refresh()}
				</button>
			</div>
		</div>

		<div class="health-card">
			<div class="health-head">
				<div>
					<span class="eyebrow small">{m.brand_readiness()}</span>
					<h2>{readinessScore}%</h2>
				</div>
			</div>
			<div class="health-list">
				{#each readinessItems as item (item.label)}
					{@const ItemIcon = item.icon}
					<div class="health-item" class:done={item.done}>
						<ItemIcon size={17} stroke={1.75} />
						<div>
							<strong>{item.label}</strong>
							<span>{item.detail}</span>
						</div>
						{#if item.done}<IconCheck size={15} stroke={2.2} />{/if}
					</div>
				{/each}
			</div>
		</div>
	</section>

	<div class="sections">
		<section class="section" id="identity">
			<div class="section-meta">
				<h2>{m.brand_identity()}</h2>
				<p>{m.brand_identity_sub()}</p>
			</div>
			<div class="panel">
				<label class="field">
					<span>{m.brand_name_label()}</span>
					<input bind:value={s.name} placeholder="Acme Studio" />
				</label>
				<label class="field">
					<span>{m.brand_primary_color()}</span>
					<div class="color-input">
						<input type="color" value={primaryColorInputValue} oninput={(e) => (s.primaryColor = (e.currentTarget as HTMLInputElement).value)} />
						<input bind:value={s.primaryColor} class="mono" aria-label={m.brand_primary_color()} placeholder="#92234A" />
						<span class="swatch" style="background:{s.primaryColor ?? '#92234A'}"></span>
					</div>
				</label>
				<div class="grid-two">
					<label class="field">
						<span>{m.brand_logo()}</span>
						<div class="path-input-row">
							<input bind:value={s.logoPath} placeholder="/uploads/logo.svg" />
							<button type="button" class="btn btn-secondary path-picker-btn" onclick={() => openAssetPicker('logo')}>
								<IconPhoto size={15} stroke={1.75} />
								{m.brand_choose_asset()}
							</button>
						</div>
						{#if s.logoPath}
							<div class="asset-path-preview">
								<div class="asset-path-thumb">
									<img src={assetSrc(s.logoPath)} alt="" onerror={(e) => ((e.currentTarget as HTMLImageElement).style.display = 'none')} />
								</div>
								<small>{m.brand_logo_path_asset()}</small>
							</div>
						{/if}
					</label>
					<label class="field">
						<span>{m.brand_logo_dark_mode()}</span>
						<div class="path-input-row">
							<input bind:value={s.logoDarkPath} placeholder={m.brand_optional_falls_back_light()} />
							<button type="button" class="btn btn-secondary path-picker-btn" onclick={() => openAssetPicker('logoDark')}>
								<IconPhoto size={15} stroke={1.75} />
								{m.brand_choose_asset()}
							</button>
						</div>
						{#if s.logoDarkPath}
							<div class="asset-path-preview asset-path-preview-dark">
								<div class="asset-path-thumb">
									<img src={assetSrc(s.logoDarkPath)} alt="" onerror={(e) => ((e.currentTarget as HTMLImageElement).style.display = 'none')} />
								</div>
								<small>{m.brand_logo_dark_mode_2()}</small>
							</div>
						{:else}
							<p class="field-hint">{m.brand_if_empty_light_logo()}</p>
						{/if}
					</label>
					<label class="field">
						<span>{m.brand_favicon()}</span>
						<div class="path-input-row">
							<input bind:value={s.faviconPath} placeholder="/favicon.svg" />
							<button type="button" class="btn btn-secondary path-picker-btn" onclick={() => openAssetPicker('favicon')}>
								<IconPhoto size={15} stroke={1.75} />
								{m.brand_choose_asset()}
							</button>
						</div>
						{#if s.faviconPath}
							<div class="asset-path-preview">
								<div class="asset-path-thumb favicon-thumb">
									<img src={assetSrc(s.faviconPath)} alt="" onerror={(e) => ((e.currentTarget as HTMLImageElement).style.display = 'none')} />
								</div>
								<small>{m.brand_favicon_path_asset()}</small>
							</div>
						{/if}
					</label>
				</div>
			</div>
		</section>

		<section class="section" id="manual">
			<div class="section-meta">
				<h2>{m.brand_manual_section()}</h2>
				<p>{m.brand_manual_sub()}</p>
			</div>
			<div class="panel">
				<label class="field">
					<span>{m.brand_lang_label()}</span>
					<select bind:value={s.defaultLanguage}>
						<option value="en">English</option>
						<option value="cs">Čeština</option>
						{#each data.typofixLanguages.filter(({ code }) => code !== 'cs' && code !== 'en') as language (language.code)}
							<option value={language.code}>{language.name} — {language.native}</option>
						{/each}
						{#if s.defaultLanguage && !['cs', 'en'].includes(s.defaultLanguage) && !data.typofixLanguages.some(({ code }) => code === s.defaultLanguage)}
							<option value={s.defaultLanguage}>{s.defaultLanguage}</option>
						{/if}
					</select>
					<small>{m.brand_lang_hint()}</small>
				</label>
				<label class="field">
					<span>{m.brand_footer_label()}</span>
					<input bind:value={s.customFooterText} placeholder="Brand team · Updated regularly" />
				</label>
				<label class="switch-row">
					<input type="checkbox" bind:checked={s.showAttribution} />
					<span>
						<strong>{m.brand_attribution_label()}</strong>
						<small>{m.brand_attribution_hint()}</small>
					</span>
				</label>
			</div>
		</section>

		<section class="section" id="appearance">
			<div class="section-meta">
				<h2>{m.brand_manual_appearance()}</h2>
				<p>{m.brand_global_color_treatment_public()}</p>
			</div>
			<div class="panel">
				<div class="direction-builder">
					<div class="direction-group">
						<div class="direction-head">
							<strong>{m.brand_typography_mode()}</strong>
							<span>{m.brand_controls_hierarchy_rhythm_density()}</span>
						</div>
						<div class="direction-option-grid">
							{#each ['editorial', 'neutral', 'technical'] as preset (preset)}
								<button type="button" class="direction-card typography-sample {preset}"
									class:active={(s.manualTypographyPreset ?? 'neutral') === preset}
									onclick={() => (s.manualTypographyPreset = preset as ManualTypographyPreset)}>
									<span class="direction-sample" aria-hidden="true">Aa</span>
									<strong>{typographyPresetLabel(preset as ManualTypographyPreset)}</strong>
									<small>{typographyPresetDescription(preset as ManualTypographyPreset)}</small>
								</button>
							{/each}
						</div>
					</div>
					<div class="direction-group">
						<div class="direction-head">
							<strong>{m.brand_typefaces()}</strong>
							<span>{m.brand_fonts_typography_module_chapter()}</span>
						</div>
						<div class="font-pick-grid">
							{#each [['manualHeadingFontId', m.brand_headings()], ['manualBodyFontId', m.brand_body_text()]] as [key, label] (key)}
								<label class="field">
									<span>{label}</span>
									<select value={s[key as 'manualHeadingFontId' | 'manualBodyFontId'] ?? ''}
										onchange={(e) => (s[key as 'manualHeadingFontId' | 'manualBodyFontId'] = (e.currentTarget as HTMLSelectElement).value || null)}
										disabled={!brandFonts.length}>
										<option value="">{m.brand_default_geist()}</option>
										{#each brandFonts as f (f.id)}
											<option value={f.id}>{f.name}</option>
										{/each}
									</select>
								</label>
							{/each}
						</div>
						{#if !brandFonts.length}
							<small class="field-hint">{m.brand_add_font_typography_first()}</small>
						{/if}
					</div>
					<div class="direction-group">
						<div class="direction-head">
							<strong>{m.brand_landing_composition()}</strong>
							<span>{m.brand_sets_chapter_card_proportion()}</span>
						</div>
						<div class="direction-option-grid">
							{#each ['editorial', 'grid', 'gallery'] as layout (layout)}
								<button type="button" class="direction-card layout-sample {layout}"
									class:active={(s.manualLandingLayout ?? 'grid') === layout}
									onclick={() => (s.manualLandingLayout = layout as ManualLandingLayout)}>
									<span class="layout-diagram" aria-hidden="true"><i></i><i></i><i></i></span>
									<strong>{landingLayoutLabel(layout as ManualLandingLayout)}</strong>
								</button>
							{/each}
						</div>
					</div>
				</div>

				<div class="theme-mode-grid">
					{#each ['light', 'dark', 'system', 'toggle'] as mode (mode)}
						<button
							type="button"
							class="theme-mode-card"
							class:active={(s.manualThemeMode ?? 'light') === mode}
							onclick={() => (s = { ...s, manualThemeMode: mode as ManualThemeMode })}
						>
							{#if mode === 'light'}<IconSun size={18} stroke={1.75} />
						{:else if mode === 'dark'}<IconMoon size={18} stroke={1.75} />
						{:else if mode === 'system'}<IconDeviceDesktop size={18} stroke={1.75} />
						{:else}<IconArrowsExchange size={18} stroke={1.75} />
						{/if}
						<strong>{themeModeLabel(mode as ManualThemeMode)}</strong>
						<span>{themeModeDescription(mode as ManualThemeMode)}</span>
						</button>
					{/each}
				</div>

				<div class="theme-builder">
					<div class="theme-builder-head">
						<div>
							<h3>{m.brand_manual_color_tokens()}</h3>
							<p>{m.brand_tune_light_dark_mode()}</p>
						</div>
						<div class="theme-builder-actions">
							<button type="button" class="btn-reset" onclick={resetThemeColors}
								title={m.brand_reset_colors_defaults()}>
								<IconRefresh size={13} stroke={2} />
								{m.brand_default()}
							</button>
							<button type="button" class="btn-auto" onclick={autoGenerateTheme} disabled={!brandColors.length}
								title={brandColors.length ? (m.brand_auto_generate_theme_brand()) : (m.brand_add_colors_colors_section())}>
								<IconSparkles size={13} stroke={2} />
								Auto
							</button>
						</div>
					</div>

					<div class="theme-columns">
						<section class="theme-column">
							<div class="theme-column-head">
								<span class="theme-column-icon light" aria-hidden="true"><IconSun size={17} stroke={1.9} /></span>
								<div>
									<h4>{m.brand_light_mode()}</h4>
									<p>{m.brand_default_standard_client_manuals()}</p>
								</div>
							</div>
							<div
								class="theme-mini-preview" data-brand-material
								style="--theme-bg:{manualTheme.light.bg}; --theme-surface:{manualTheme.light.surface}; --theme-text:{manualTheme.light.text}; --theme-muted:{manualTheme.light.muted}; --theme-accent:{manualTheme.accentLight}; --theme-radius:{manualTheme.radius}px;"
							>
								<div class="preview-line strong"></div>
								<div class="preview-card">
									<strong>{manualPreviewText('colors')}</strong>
									<span>{manualPreviewText('sub')}</span>
									<button type="button">{m.brand_action()}</button>
								</div>
							</div>
							<div class="theme-token-list">
								<ManualThemeColorField
									bind:value={s.manualBackgroundColor}
									label={m.brand_page_background()}
									hint={m.brand_base_canvas_around_content()}
									placeholder="#FBFAF8"
									previewText="Bg"
									checks={[{ label: m.brand_text(), against: manualTheme.light.text, min: 4.5 }, { label: m.brand_muted(), against: manualTheme.light.muted, min: 3 }]}
									{brandColors}
									{brandPalettes}
								/>
								<ManualThemeColorField
									bind:value={s.manualSurfaceColor}
									label={m.brand_cards_surfaces()}
									hint={m.brand_navigation_cards_content_blocks()}
									placeholder="#FFFFFF"
									previewText="Ui"
									checks={[{ label: m.brand_text(), against: manualTheme.light.text, min: 4.5 }, { label: m.brand_accent(), against: manualTheme.accentLight, min: 3 }]}
									{brandColors}
									{brandPalettes}
								/>
								<ManualThemeColorField
									bind:value={s.manualTextColor}
									label={m.brand_primary_text()}
									hint={m.brand_headlines_main_body_text()}
									placeholder="#171717"
									previewText="Aa"
									checks={[{ label: m.brand_canvas(), against: manualTheme.light.bg, min: 4.5 }, { label: m.brand_cards(), against: manualTheme.light.surface, min: 4.5 }]}
									{brandColors}
									{brandPalettes}
								/>
								<ManualThemeColorField
									bind:value={s.manualMutedColor}
									label={m.brand_muted_text()}
									hint={m.brand_captions_metadata_secondary_copy()}
									placeholder="#737373"
									previewText="Aa"
									checks={[{ label: m.brand_canvas(), against: manualTheme.light.bg, min: 3 }, { label: m.brand_cards(), against: manualTheme.light.surface, min: 3 }]}
									{brandColors}
									{brandPalettes}
								/>
								<ManualThemeColorField
									bind:value={s.manualAccentColor}
									label={m.brand_accent()}
									hint={m.brand_active_links_arrows_selected()}
									placeholder={s.primaryColor ?? '#92234A'}
									previewText="Aa"
									checks={[{ label: m.brand_canvas(), against: manualTheme.light.bg, min: 3 }, { label: m.brand_cards(), against: manualTheme.light.surface, min: 3 }]}
									{brandColors}
									{brandPalettes}
								/>
							</div>
						</section>

						<section class="theme-column">
							<div class="theme-column-head">
								<span class="theme-column-icon dark" aria-hidden="true"><IconMoon size={17} stroke={1.9} /></span>
								<div>
									<h4>{m.brand_dark_mode()}</h4>
									<p>{m.brand_used_dark_system_toggle()}</p>
								</div>
							</div>
							<div
								class="theme-mini-preview" data-brand-material
								style="--theme-bg:{manualTheme.dark.bg}; --theme-surface:{manualTheme.dark.surface}; --theme-text:{manualTheme.dark.text}; --theme-muted:{manualTheme.dark.muted}; --theme-accent:{manualTheme.accentDark}; --theme-radius:{manualTheme.radius}px;"
							>
								<div class="preview-line strong"></div>
								<div class="preview-card">
									<strong>{manualPreviewText('colors')}</strong>
									<span>{manualPreviewText('sub')}</span>
									<button type="button">{m.brand_action()}</button>
								</div>
							</div>
							<div class="theme-token-list">
								<ManualThemeColorField
									bind:value={s.manualBackgroundColorDark}
									label={m.brand_page_background()}
									hint={m.brand_base_dark_canvas()}
									placeholder="#101010"
									previewText="Bg"
									checks={[{ label: m.brand_text(), against: manualTheme.dark.text, min: 4.5 }, { label: m.brand_muted(), against: manualTheme.dark.muted, min: 3 }]}
									{brandColors}
									{brandPalettes}
								/>
								<ManualThemeColorField
									bind:value={s.manualSurfaceColorDark}
									label={m.brand_cards_surfaces()}
									hint={m.brand_navigation_cards_content_blocks()}
									placeholder="#171717"
									previewText="Ui"
									checks={[{ label: m.brand_text(), against: manualTheme.dark.text, min: 4.5 }, { label: m.brand_accent(), against: manualTheme.accentDark, min: 3 }]}
									{brandColors}
									{brandPalettes}
								/>
								<ManualThemeColorField
									bind:value={s.manualTextColorDark}
									label={m.brand_primary_text()}
									hint={m.brand_headlines_main_body_text()}
									placeholder="#F4F4F4"
									previewText="Aa"
									checks={[{ label: m.brand_canvas(), against: manualTheme.dark.bg, min: 4.5 }, { label: m.brand_cards(), against: manualTheme.dark.surface, min: 4.5 }]}
									{brandColors}
									{brandPalettes}
								/>
								<ManualThemeColorField
									bind:value={s.manualMutedColorDark}
									label={m.brand_muted_text()}
									hint={m.brand_captions_metadata_secondary_copy()}
									placeholder="#A3A3A3"
									previewText="Aa"
									checks={[{ label: m.brand_canvas(), against: manualTheme.dark.bg, min: 3 }, { label: m.brand_cards(), against: manualTheme.dark.surface, min: 3 }]}
									{brandColors}
									{brandPalettes}
								/>
								<ManualThemeColorField
									bind:value={s.manualAccentColorDark}
									label={m.brand_accent()}
									hint={m.brand_active_links_arrows_selected()}
									placeholder={manualTheme.accentLight}
									previewText="Aa"
									checks={[{ label: m.brand_canvas(), against: manualTheme.dark.bg, min: 3 }, { label: m.brand_cards(), against: manualTheme.dark.surface, min: 3 }]}
									{brandColors}
									{brandPalettes}
								/>
							</div>
						</section>
					</div>
				</div>

				<label class="field radius-field">
					<span>{m.brand_corner_radius()}</span>
					<div class="radius-control">
						<input
							type="range"
							min="0"
							max="32"
							step="1"
							value={manualTheme.radius}
							oninput={(e) => (s.manualBorderRadius = Number((e.currentTarget as HTMLInputElement).value))}
						/>
						<input
							type="number"
							aria-label={m.brand_corner_radius()}
							min="0"
							max="32"
							step="1"
							value={manualTheme.radius}
							oninput={(e) => (s.manualBorderRadius = Number((e.currentTarget as HTMLInputElement).value))}
						/>
						<span class="radius-unit">px</span>
					</div>
					<small>{m.brand_affects_cards_buttons_navigation()}</small>
				</label>
				<label class="switch-row">
					<input type="checkbox" checked={Boolean(s.manualNumbering)} onchange={(e) => (s.manualNumbering = (e.currentTarget as HTMLInputElement).checked)} />
					<span>
						<strong>{m.brand_numbering_label()}</strong>
						<small>{m.brand_numbering_hint()}</small>
					</span>
				</label>
			</div>
		</section>

		<section class="section" id="access">
			<div class="section-meta">
				<h2>{m.brand_access()}</h2>
				<p>{m.brand_access_sub()}</p>
			</div>
			<div class="panel">
				<div class="access-grid">
					<button type="button" class:active={s.accessMode === 'public'} onclick={() => (s.accessMode = 'public')}>
						<IconGlobe size={18} stroke={1.75} />
						<strong>{modeLabel('public')}</strong>
						<span>{m.brand_anyone_link()}</span>
					</button>
					<button type="button" class:active={s.accessMode === 'password'} onclick={() => (s.accessMode = 'password')}>
						<IconLock size={18} stroke={1.75} />
						<strong>{modeLabel('password')}</strong>
						<span>{m.brand_shared_gate()}</span>
					</button>
					<button type="button" class:active={s.accessMode === 'email_whitelist'} onclick={() => (s.accessMode = 'email_whitelist')}>
						<IconAt size={18} stroke={1.75} />
						<strong>{modeLabel('email_whitelist')}</strong>
						<span>{m.brand_approved_users()}</span>
					</button>
					<button type="button" class:active={s.accessMode === 'token'} onclick={() => (s.accessMode = 'token')}>
						<IconLink size={18} stroke={1.75} />
						<strong>{modeLabel('token')}</strong>
						<span>{tokenText.card}</span>
					</button>
				</div>
				<div class="access-note">
					<strong>{modeLabel(s.accessMode)}</strong>
					<span>{modeDescription(s.accessMode)}</span>
				</div>
				{#if s.accessMode === 'password'}
					<label class="field">
						<span>{m.brand_set_new_manual_password()}</span>
						<input
							type="password"
							bind:value={accessPassword}
							placeholder={m.brand_leave_empty_keep_current()}
							autocomplete="new-password"
						/>
					</label>
				{/if}
				{#if s.accessMode === 'email_whitelist'}
					<label class="field">
						<span>{m.brand_allowed_email_addresses()}</span>
						<textarea rows="5" bind:value={whitelistText} placeholder="alice@company.com&#10;*@partner.com"></textarea>
					</label>
				{/if}
				{#if s.accessMode === 'token'}
					<ShareLinksPanel modeSaved={savedAccessMode === 'token'} />
				{/if}
			</div>
		</section>
	</div>

	{#if isDirty}
		<div class="save-bar">
			<span><IconAlertTriangle size={15} stroke={2} /> {m.brand_unsaved()}</span>
			<button class="btn btn-primary" onclick={save} disabled={saving}>{saving ? m.brand_saving() : m.brand_save()}</button>
		</div>
	{/if}
</div>

<AssetPickerModal
	open={!!assetPickerTarget}
	mimeFilter="image"
	title={pickerTitle()}
	description={pickerHint()}
	onPick={(url) => selectAssetUrl(url)}
	onClose={() => (assetPickerTarget = null)}
/>

<style>
	:global(:root) {
		--brand-page-border: color-mix(in srgb, var(--color-border) 86%, transparent);
	}
	.page { min-height: 100vh; padding: 32px; color: var(--color-text); }
	.eyebrow.small { font-size: var(--text-2xs); color: var(--color-muted); }




	.overview { display: grid; grid-template-columns: minmax(0, 1.3fr) minmax(320px, .7fr); gap: 16px; margin: 24px 0; }
	.brand-card, .health-card, .panel {
		background: var(--color-surface); border: 1px solid var(--brand-page-border); border-radius: var(--radius-lg);
		box-shadow: var(--shadow-xs);
	}
	.brand-card { padding: 16px; display: flex; flex-direction: column; gap: 8px; }
	.manual-iframe-wrap {
		position: relative;
		width: 100%;
		aspect-ratio: 4/3;
		overflow: hidden;
		border-radius: var(--radius);
		border: 1px solid var(--color-border);
		background: #fff;
	}
	.manual-iframe {
		position: absolute;
		top: 0; left: 0;
		width: 200%; height: 200%;
		border: none;
		transform: scale(0.5);
		transform-origin: top left;
		pointer-events: none;
	}
	.iframe-actions { display: flex; gap: 8px; }

	.health-card { padding: var(--space-5); }
	.health-head { display: flex; align-items: center; justify-content: space-between; margin-bottom: var(--space-5); }
	.health-head h2 { margin: var(--space-2) 0 0; font-size: var(--text-4xl); font-weight: 400; letter-spacing: var(--tracking-display); line-height: 1; font-variant-numeric: tabular-nums; }
	.health-list { display: flex; flex-direction: column; gap: 0; border-top: 1px solid var(--color-border); }
	.health-item {
		display: grid; grid-template-columns: 22px minmax(0, 1fr) 18px; align-items: center; gap: 8px;
		padding: var(--space-3) 0; border-bottom: 1px solid var(--color-border); color: var(--color-placeholder);
	}
	.health-item.done { color: var(--color-accent); }
	.health-item:last-child { border-bottom: 0; padding-bottom: 0; }
	.health-item strong { display: block; color: var(--color-text); font-size: var(--text-sm); font-weight: 500; }
	.health-item span { display: block; font-size: var(--text-xs); line-height: 1.35; color: var(--color-muted); overflow-wrap: anywhere; }
	.sections { display: flex; flex-direction: column; gap: 16px; }
	.section { display: grid; grid-template-columns: 280px minmax(0, 1fr); gap: 16px; padding-top: 16px; }
	.section-meta h2 { margin: 0 0 var(--space-2); font-size: var(--text-lg); font-weight: 500; letter-spacing: var(--tracking-snug); }
	.section-meta p { margin: 0; color: var(--color-muted); line-height: 1.5; font-size: var(--text-base); }
	.panel { padding: 16px; display: flex; flex-direction: column; gap: 16px; }
	.grid-two { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
	.field { display: flex; flex-direction: column; gap: 8px; }
	.field span { font-size: var(--text-sm); font-weight: 600; color: var(--color-text); }
	.field small { color: var(--color-muted); font-size: var(--text-xs); line-height: 1.35; }
	.field input, .field select, .field textarea {
		width: 100%; min-height: 38px; padding: 8px 12px; border: 1px solid var(--color-border);
		border-radius: var(--radius); background: var(--color-surface); color: var(--color-text); font: inherit;
	}
	.field textarea { resize: vertical; line-height: 1.45; }
	.path-input-row { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 8px; align-items: center; }
	.path-picker-btn { white-space: nowrap; background: var(--color-bg); }
	.asset-path-preview {
		display: flex; align-items: center; gap: 8px;
		min-height: 38px; padding: 8px 8px;
		border: 1px solid var(--color-border); border-radius: var(--radius);
		background: color-mix(in srgb, var(--color-bg) 70%, var(--color-surface));
	}
	.asset-path-preview-dark { background: #1a1a1a; border-color: #333; }
	.asset-path-preview-dark .asset-path-thumb { background: #111; border-color: #333; }
	/* Neutral mid-gray for both light/dark logo previews — both colors visible */
	.asset-path-thumb { background: #8a8a8a; border-color: #6a6a6a; }
	.asset-path-preview-dark small { color: #888; }
	.field-hint { margin: 4px 0 0; font-size: var(--text-xs); color: var(--color-muted); }
	.asset-path-thumb {
		width: 64px; height: 56px;
		display: flex; align-items: center; justify-content: center;
		border: 1px solid var(--color-border); border-radius: var(--radius);
		background: var(--color-surface); overflow: hidden; flex-shrink: 0;
		padding: 4px;
	}
	.asset-path-thumb.favicon-thumb { width: 40px; height: 40px; }
	.asset-path-thumb img {
		width: 100%; height: 100%;
		object-fit: contain; display: block;
		box-sizing: border-box;
	}
	.mono { font-family: var(--font-mono); max-width: 140px; }
	.color-input { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
	.color-input input[type="color"] { width: 44px; padding: 3px; }
	.swatch { width: 34px; height: 34px; border-radius: var(--radius); border: 1px solid var(--color-border); }
	.theme-mode-grid { display: grid; gap: 12px; }
	.theme-mode-grid { grid-template-columns: repeat(4, minmax(0, 1fr)); }
	.direction-builder { display: grid; gap: 20px; padding-bottom: 20px; border-bottom: 1px solid var(--color-border); }
	.direction-group { display: grid; gap: 12px; }
	.direction-head { display: flex; flex-direction: column; gap: 2px; }
	.direction-head strong { font-size: var(--text-sm); font-weight: 600; }
	.direction-head span { color: var(--color-muted); font-size: var(--text-xs); }
	.direction-option-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 12px; }
	.font-pick-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
	.direction-card {
		display: flex; flex-direction: column; align-items: flex-start; gap: 5px; min-width: 0; min-height: 116px;
		padding: 12px; border: 1px solid var(--color-border); border-radius: var(--radius);
		background: var(--color-bg); color: var(--color-text); text-align: left;
	}
	.direction-card:hover { border-color: var(--color-border-strong); }
	.direction-card.active { border-color: var(--color-accent); box-shadow: inset 0 0 0 1px var(--color-accent); }
	.direction-card strong { margin-top: auto; font-size: var(--text-sm); font-weight: 600; }
	.direction-card small { color: var(--color-muted); font-size: var(--text-xs); line-height: 1.35; }
	.direction-sample { font-size: 2rem; line-height: 1; }
	.typography-sample.editorial .direction-sample { font-weight: 400; letter-spacing: 0em; }
	.typography-sample.neutral .direction-sample { font-weight: 500; letter-spacing: 0em; }
	.typography-sample.technical .direction-sample { font-weight: 600; letter-spacing: 0em; }
	.layout-diagram { display: grid; grid-template-columns: repeat(12, 1fr); gap: 3px; width: 100%; height: 40px; }
	.layout-diagram i { grid-column: span 4; border-radius: 2px; background: var(--color-border-strong); }
	.layout-sample.editorial .layout-diagram i:first-child { grid-column: span 5; }
	.layout-sample.editorial .layout-diagram i:nth-child(2) { grid-column: span 3; }
	.layout-sample.gallery .layout-diagram i:first-child { grid-column: span 8; }
	.layout-sample.gallery .layout-diagram i:nth-child(2),
	.layout-sample.gallery .layout-diagram i:nth-child(3) { grid-column: span 4; }
	.theme-builder-actions { display: flex; gap: 8px; align-items: center; flex-shrink: 0; }
	.btn-auto, .btn-reset {
		display: inline-flex; align-items: center; gap: 4px;
		padding: 4px 12px; height: var(--control-h-sm);
		border: 1px solid var(--color-border); border-radius: var(--radius);
		background: var(--color-bg); color: var(--color-text);
		font-size: var(--text-xs); font-weight: 500; cursor: pointer;
		transition: background .15s, border-color .15s;
		white-space: nowrap;
	}
	.btn-auto:hover:not(:disabled) { background: var(--color-surface); border-color: var(--color-border-strong); color: var(--color-text); }
	.btn-auto:disabled { opacity: .45; cursor: default; }
	.btn-reset:hover { background: var(--color-surface); border-color: var(--color-muted); }
	.theme-mode-card {
		position: relative;
		min-height: 104px;
		padding: 12px;
		border: 1px solid var(--color-border);
		border-radius: var(--radius);
		background: var(--color-bg);
		color: var(--color-text);
		text-align: left;
		cursor: pointer;
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		justify-content: flex-start;
		gap: 4px;
		min-width: 0;
	}
	.theme-mode-card.active {
		border-color: var(--color-accent);
		background: color-mix(in srgb, var(--color-accent) 7%, var(--color-bg));
		color: var(--color-accent);
	}
	.theme-mode-card strong,
	.theme-mode-card > span:last-child {
		pointer-events: none;
	}
	.theme-mode-card strong { font-size: var(--text-base); display: block; }
	.theme-mode-card > span:last-child {
		color: var(--color-muted);
		font-size: var(--text-xs);
		line-height: 1.35;
		display: block;
	}
	.theme-builder {
		display: grid;
		gap: 16px;
		margin-top: 16px;
	}
	.theme-builder-head {
		display: flex;
		align-items: flex-start;
		justify-content: space-between;
		gap: 16px;
		padding-top: .15rem;
	}
	.theme-builder-head h3 {
		margin: 0;
		font-size: var(--text-lg);
		font-weight: 600;
		color: var(--color-text);
	}
	.theme-builder-head p {
		margin: .22rem 0 0;
		color: var(--color-muted);
		font-size: var(--text-sm);
		line-height: 1.45;
	}
	.theme-columns {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: 16px;
		align-items: start;
	}
	.theme-column {
		display: grid;
		gap: 12px;
		min-width: 0;
		padding: 12px;
		border: 1px solid var(--color-border);
		border-radius: var(--radius-lg);
		background: color-mix(in srgb, var(--color-surface) 72%, var(--color-bg));
	}
	.theme-column-head {
		display: flex;
		align-items: flex-start;
		gap: 12px;
	}
	.theme-column-head h4 {
		margin: 0;
		font-size: var(--text-md);
		color: var(--color-text);
	}
	.theme-column-head p {
		margin: .14rem 0 0;
		color: var(--color-muted);
		font-size: var(--text-xs);
		line-height: 1.35;
	}
	.theme-column-icon {
		width: 30px;
		height: 30px;
		display: grid;
		place-items: center;
		border-radius: var(--radius);
		flex: 0 0 auto;
	}
	.theme-column-icon.light {
		background: var(--color-surface);
		color: var(--color-text);
		border: 1px solid var(--color-border);
	}
	.theme-column-icon.dark {
		background: #18181b;
		color: #e4e4e7;
		border: 1px solid #3f3f46;
	}
	.theme-mini-preview {
		display: grid;
		gap: 12px;
		padding: 12px;
		border: 1px solid color-mix(in srgb, var(--theme-text) 12%, transparent);
		border-radius: calc(var(--theme-radius) + 4px);
		background: var(--theme-bg);
		color: var(--theme-text);
		min-width: 0;
	}
	.preview-line {
		width: 42%;
		height: 8px;
		border-radius: var(--radius-full);
		background: var(--theme-accent);
	}
	.preview-card {
		display: grid;
		gap: 4px;
		padding: 12px;
		border: 1px solid color-mix(in srgb, var(--theme-text) 10%, transparent);
		border-radius: var(--theme-radius);
		background: var(--theme-surface);
	}
	.preview-card strong {
		font-size: var(--text-base);
		color: var(--theme-text);
	}
	.preview-card span {
		color: var(--theme-muted);
		font-size: var(--text-xs);
		line-height: 1.35;
	}
	.preview-card button {
		justify-self: start;
		margin-top: .2rem;
		height: 28px;
		padding: 0 12px;
		border: 0;
		border-radius: max(5px, calc(var(--theme-radius) - 2px));
		background: var(--theme-accent);
		color: var(--theme-bg);
		font-size: var(--text-xs);
		font-weight: 500;
	}
	.theme-token-list {
		display: grid;
		gap: 12px;
	}
	.radius-field { max-width: 520px; }
	.radius-control { display: grid; grid-template-columns: minmax(160px, 1fr) 78px auto; gap: 8px; align-items: center; }
	.radius-control input[type="range"] { width: 100%; accent-color: var(--color-accent); }
	.radius-control input[type="number"] { min-height: 38px; }
	.radius-unit { color: var(--color-muted); font-size: var(--text-sm); font-weight: 600; }
	.access-grid { display: flex; gap: 12px; flex-wrap: wrap; }
	.access-grid button {
		display: flex; align-items: center; gap: 8px; border: 1px solid var(--color-border);
		background: var(--color-bg); color: var(--color-text); border-radius: var(--radius); cursor: pointer;
	}
	.access-grid button.active {
		border-color: var(--color-accent); background: color-mix(in srgb, var(--color-accent) 7%, var(--color-bg)); color: var(--color-accent);
	}
	.switch-row { display: flex; gap: 12px; align-items: flex-start; padding: 12px; border: 1px solid var(--color-border); border-radius: var(--radius); }
	.switch-row input { margin-top: .15rem; }
	.switch-row strong, .switch-row small { display: block; }
	.switch-row small { color: var(--color-muted); margin-top: .15rem; }
	.access-grid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); }
	.access-grid button { min-height: 104px; padding: 12px; flex-direction: column; align-items: flex-start; justify-content: flex-start; text-align: left; }
	.access-grid strong { font-size: var(--text-base); color: inherit; }
	.access-grid span { color: var(--color-muted); font-size: var(--text-xs); }
	.access-note, .warning-note {
		display: flex; flex-direction: column; gap: .15rem; padding: 12px 12px;
		border: 1px solid var(--color-border); border-radius: var(--radius); background: var(--color-bg);
	}
	.access-note span { color: var(--color-muted); font-size: var(--text-base); }
	.warning-note { flex-direction: row; align-items: center; color: var(--color-warning); background: var(--color-warning-subtle); border-color: var(--color-warning-border); font-size: var(--text-base); }
	.save-bar {
		position: sticky; bottom: 1rem; z-index: 20; margin: 24px auto 0; max-width: 680px;
		display: flex; align-items: center; justify-content: space-between; gap: 16px;
		padding: 12px 12px; background: color-mix(in srgb, var(--color-surface) 94%, transparent);
		backdrop-filter: blur(10px); border: 1px solid var(--color-border); border-radius: var(--radius-lg); box-shadow: 0 12px 32px rgba(0,0,0,.12);
	}
	.save-bar span { display: flex; align-items: center; gap: 8px; color: var(--color-muted); font-size: var(--text-base); }
	.section > *, .panel, .field, .brand-card, .health-card { min-width: 0; }
	.field select { max-width: 100%; text-overflow: ellipsis; }
	.section-meta p, .access-note span, .switch-row small { overflow-wrap: anywhere; }
	.iframe-actions { flex-wrap: wrap; }
	@media (max-width: 960px) {
		.page { padding: var(--space-4); }
		.overview, .section { grid-template-columns: minmax(0, 1fr); }
		.section { padding-top: var(--space-6); }
		.section-meta { max-width: 680px; }
		.access-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
		.theme-mode-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
		.theme-columns { grid-template-columns: 1fr; }
	}
	@media (max-width: 560px) {
		.grid-two, .access-grid, .theme-mode-grid, .direction-option-grid, .font-pick-grid { grid-template-columns: 1fr; }
		.path-input-row { grid-template-columns: 1fr; }
		.path-picker-btn { width: 100%; }
		.theme-builder-head { flex-direction: column; }
		.theme-builder-head .btn-auto { width: 100%; justify-content: center; }
		.theme-column { padding: 12px; }
		.save-bar { left: 1rem; right: 1rem; flex-direction: column; align-items: stretch; }
		.save-bar .btn { min-height: var(--control-h-lg); }
		.field input:not([type="color"]):not([type="range"]):not([type="checkbox"]), .field select,
		.path-picker-btn, .iframe-actions .btn, .btn-auto, .btn-reset { min-height: var(--control-h-lg); }
		.iframe-actions .btn { flex: 1 1 auto; justify-content: center; }
		.color-input input[type="color"] { height: var(--control-h-lg); }
		.mono { flex: 1 1 120px; max-width: none; }
		.theme-builder-actions { width: 100%; }
		.theme-builder-actions > * { flex: 1 1 0; justify-content: center; }
		.switch-row { min-height: var(--control-h-lg); }
		.switch-row input { width: 20px; height: 20px; flex-shrink: 0; }
		.direction-card, .theme-mode-card, .access-grid button { min-height: 0; }
		.radius-control { grid-template-columns: minmax(0, 1fr) 72px auto; }
	}
</style>
