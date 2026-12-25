<script lang="ts">
	import * as m from '$lib/paraglide/messages';
	import { getLocale } from '$lib/paraglide/runtime';
	import { BLOCK_GROUPS, allBlockDefinitions, getBlockDefinition, type BlockGroup } from '$lib/blocks';
	import { blockLabel, blockDesc } from '$lib/blocks/labels';
	import type { PageData } from './$types';
	import {
		IconArrowLeft, IconPlus, IconTrash, IconGripVertical, IconX,
		IconEye, IconEyeOff, IconChevronUp, IconChevronDown, IconSettings,
		IconCheck, IconPhoto, IconExternalLink, IconSearch
	} from '$lib/icons';
	import Modal from '$lib/components/ui/Modal.svelte';
	import ConfirmDialog from '$lib/components/ui/ConfirmDialog.svelte';
	import UnsavedGuard from '$lib/components/ui/UnsavedGuard.svelte';
	import EmptyState from '$lib/components/ui/EmptyState.svelte';
	import { toast } from '$lib/ui/toast.svelte';
	import { onMount, tick } from 'svelte';
	import BlockConfigPanel from './BlockConfigPanel.svelte';
	import BlockPrimaryEditor from './BlockPrimaryEditor.svelte';
	import AssetPickerModal from '$lib/components/admin/AssetPickerModal.svelte';
	import ImageField from '$lib/components/admin/ImageField.svelte';

	const { data }: { data: PageData } = $props();

	// ── Types ──────────────────────────────────────────────────────────────────
	type Block = {
		id: string; pageId: string; type: string; config: Record<string, unknown>;
		sortOrder: number; enabled: boolean; anchor: string | null;
		version: number;
	};

	type BrandColor = { id: string; name: string; hex: string };

	// ── State ──────────────────────────────────────────────────────────────────
	// svelte-ignore state_referenced_locally
	let page = $state(data.page);
	// svelte-ignore state_referenced_locally
	let blocks = $state<Block[]>(data.blocks as Block[]);
	// svelte-ignore state_referenced_locally
	let brandColors = $state<BrandColor[]>((data.brandColors ?? []) as BrandColor[]);
	let saving = $state(false);

	// Page settings panel
	let showPageSettings = $state(false);
	// svelte-ignore state_referenced_locally
	let pageTitle = $state<string>(page.title ?? '');
	// svelte-ignore state_referenced_locally
	let pageDescription = $state<string>(page.description ?? '');
	// svelte-ignore state_referenced_locally
	let pageFeatureImage = $state<string>(page.featureImage ?? '');
	// svelte-ignore state_referenced_locally
	let pageCardImage = $state<string>(page.cardImage ?? '');
	// svelte-ignore state_referenced_locally
	let pageHeroBgSize = $state<string>(page.heroBgSize ?? 'cover');
	// svelte-ignore state_referenced_locally
	let pageBgColor = $state<string>(page.bgColor ?? '');
	// svelte-ignore state_referenced_locally
	let pageTextColor = $state<string>(page.textColor ?? '');
	// svelte-ignore state_referenced_locally
	let pageSubpagesPosition = $state<'start' | 'end'>(page.subpagesPosition ?? 'end');

	// WCAG contrast checker
	function hexLuminance(hex: string): number {
		const h = hex.replace('#', '');
		if (h.length !== 6) return 0;
		const lin = (c: number) => c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
		return 0.2126 * lin(parseInt(h.slice(0,2),16)/255)
		     + 0.7152 * lin(parseInt(h.slice(2,4),16)/255)
		     + 0.0722 * lin(parseInt(h.slice(4,6),16)/255);
	}
	function contrastRatio(a: string, b: string): number {
		const l1 = hexLuminance(a), l2 = hexLuminance(b);
		return (Math.max(l1,l2)+0.05)/(Math.min(l1,l2)+0.05);
	}
	const contrastInfo = $derived.by(() => {
		if (!pageBgColor || !pageTextColor) return null;
		const ratio = contrastRatio(pageBgColor, pageTextColor);
		const r = Math.round(ratio * 10) / 10;
		if (ratio >= 7)   return { label: 'AAA', ok: true,  r };
		if (ratio >= 4.5) return { label: 'AA',  ok: true,  r };
		if (ratio >= 3)   return { label: 'AA Large', ok: true,  r };
		return               { label: 'Fail', ok: false, r };
	});

	// Asset picker for feature image
	let showAssetPicker = $state(false);
	// Which image the asset picker fills
	let assetPickerFor = $state<'hero' | 'card'>('hero');

	function blockConfigText(block: Block, key: string): string {
		const value = block.config?.[key];
		return typeof value === 'string' ? value.trim() : '';
	}

	// Block picker
	let showPicker = $state(false);
	let insertAfterIdx = $state<number | null>(null); // null = append

	// Config panel
	let editingBlockId = $state<string | null>(null);
	let editingBlock = $derived(blocks.find(b => b.id === editingBlockId) ?? null);

	// Shared editing state — both primary editor and context panel write here
	let editingCfg    = $state<Record<string, unknown>>({});
	let editingAnchor = $state('');

	// Block editors copy their lists from the config when they mount, so a new
	// draft and the block it belongs to are always set together, and a new
	// session number remounts them.
	let editSession = $state(0);
	function startDraft(cfg: Record<string, unknown>, anchor: string) {
		editingCfg = { ...cfg };
		editingAnchor = anchor;
		editSession += 1;
	}
	function openBlock(id: string | null) {
		const b = blocks.find((x) => x.id === id);
		startDraft(b?.config ?? {}, b?.anchor ?? '');
		editingBlockId = b?.id ?? null;
	}

	// ── Unsaved changes ───────────────────────────────────────────────────────
	let guard = $state<UnsavedGuard | null>(null);
	const blockDirty = $derived(!!editingBlock && (
		JSON.stringify(editingCfg) !== JSON.stringify(editingBlock.config) || editingAnchor !== (editingBlock.anchor ?? '')
	));
	const settingsDirty = $derived(showPageSettings && (
		pageTitle !== (page.title ?? '') || pageDescription !== (page.description ?? '') ||
		pageFeatureImage !== (page.featureImage ?? '') || pageCardImage !== (page.cardImage ?? '') ||
		(!!pageFeatureImage && pageHeroBgSize !== (page.heroBgSize ?? 'cover')) ||
		pageBgColor !== (page.bgColor ?? '') || pageTextColor !== (page.textColor ?? '') ||
		pageSubpagesPosition !== (page.subpagesPosition ?? 'end')
	));
	function resetPageSettings() {
		pageTitle = page.title ?? '';
		pageDescription = page.description ?? '';
		pageFeatureImage = page.featureImage ?? '';
		pageCardImage = page.cardImage ?? '';
		pageHeroBgSize = page.heroBgSize ?? 'cover';
		pageBgColor = page.bgColor ?? '';
		pageTextColor = page.textColor ?? '';
		pageSubpagesPosition = page.subpagesPosition ?? 'end';
	}
	/** Opens another block (or none); an unsaved draft is only dropped knowingly */
	function requestBlock(id: string | null) {
		if (blockDirty) guard?.run(() => openBlock(id));
		else openBlock(id);
	}

	async function handleSave() {
		if (!editingBlock) return;
		await saveBlockConfig(editingBlock.id, editingCfg, editingAnchor);
	}

	// ── Edit conflicts (K5) ───────────────────────────────────────────────────
	// The server answers 409 when the block changed since this tab loaded it.
	// The draft in editingCfg/editingAnchor is left untouched until the editor
	// chooses: keep their own version (saved on top of the newer one) or load
	// the stored one. After loading, their draft can still be restored once.
	type Conflict = { blockId: string; current: Block };
	let conflict = $state<Conflict | null>(null);
	let setAside = $state<{ blockId: string; cfg: Record<string, unknown>; anchor: string } | null>(null);

	$effect.pre(() => {
		const id = editingBlockId;
		if (conflict && conflict.blockId !== id) conflict = null;
		if (setAside && setAside.blockId !== id) setAside = null;
	});

	const cs = () => getLocale() === 'cs';
	const conflictText = {
		title: () => cs() ? 'Blok mezitím změnil někdo jiný' : 'This block was changed elsewhere',
		body: () => cs()
			? 'Vaše úpravy nebyly uloženy a zůstávají v editoru. Vyberte, která verze má platit.'
			: 'Your edits were not saved and are still in the editor. Choose which version to keep.',
		keepMine: () => cs() ? 'Uložit moji verzi' : 'Save my version',
		useTheirs: () => cs() ? 'Načíst uloženou verzi' : 'Load the saved version',
		restore: () => cs() ? 'Vrátit moje úpravy' : 'Restore my edits',
		restoreHint: () => cs()
			? 'Načtena uložená verze. Vaše neuložené úpravy můžete vrátit.'
			: 'The saved version is loaded. You can bring back your unsaved edits.',
		toast: () => cs() ? 'Neuloženo: blok mezitím změnil někdo jiný.' : 'Not saved: the block was changed elsewhere.',
		toggleConflict: () => cs()
			? 'Blok mezitím změnil někdo jiný. Načetli jsme jeho aktuální stav, zkuste to znovu.'
			: 'The block was changed elsewhere. Its current state was loaded; please try again.',
	};

	function isConflict(e: unknown): e is ApiError & { body: { current: Block } } {
		return e instanceof ApiError && e.status === 409 && e.body?.code === 'version_conflict' && !!e.body?.current;
	}

	async function keepMine() {
		if (!conflict) return;
		const { blockId, current } = conflict;
		await saveBlockConfig(blockId, editingCfg, editingAnchor, current.version);
	}

	function useTheirs() {
		if (!conflict) return;
		const { blockId, current } = conflict;
		setAside = { blockId, cfg: { ...editingCfg }, anchor: editingAnchor };
		conflict = null;
		blocks = blocks.map(b => b.id === blockId ? current : b);
		startDraft(current.config, current.anchor ?? '');
	}

	function restoreMine() {
		if (!setAside) return;
		startDraft(setAside.cfg, setAside.anchor);
		setAside = null;
	}

	// Deep links from the manual audit: ?block=<id> opens that block, ?settings=1 the hero panel
	onMount(async () => {
		const params = new URLSearchParams(location.search);
		const blockId = params.get('block');
		if (params.get('settings')) showPageSettings = true;
		if (blockId && blocks.some(b => b.id === blockId)) {
			openBlock(blockId);
			await tick();
			document.querySelector('.block-row.active')?.scrollIntoView({ block: 'center', behavior: 'smooth' });
		}
	});

	// Delete confirm
	let confirmDeleteId = $state<string | null>(null);

	// ── Block types (from the registry in src/lib/blocks) ────────────────────────
	const BLOCK_LABELS: Record<string, string> = Object.fromEntries(allBlockDefinitions().map((d) => [d.type, blockLabel(d.type)]));
	const GROUP_LABELS: Record<BlockGroup, () => string> = {
		text: m.picker_group_text,
		media: m.picker_group_media,
		brand: m.picker_group_brand,
		structure: m.picker_group_structure,
		files: m.picker_group_files,
		advanced: m.picker_group_advanced,
	};
	const PICKER_GROUPS = BLOCK_GROUPS
		.map((group) => ({ label: GROUP_LABELS[group](), types: allBlockDefinitions().filter((d) => d.group === group && !d.retired).map((d) => d.type) }))
		.filter((group) => group.types.length);

	let pickerQuery = $state('');
	function normalizeQuery(value: string) {
		return value.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
	}
	const pickerGroups = $derived.by(() => {
		const q = normalizeQuery(pickerQuery.trim());
		if (!q) return PICKER_GROUPS;
		return PICKER_GROUPS
			.map((group) => ({
				...group,
				types: group.types.filter((type) =>
					normalizeQuery(`${BLOCK_LABELS[type] ?? type} ${blockDesc(type)} ${type}`).includes(q)
				),
			}))
			.filter((group) => group.types.length);
	});
	function openBlockPicker(afterIdx: number | null) {
		insertAfterIdx = afterIdx;
		pickerQuery = '';
		showPicker = true;
	}


	// ── API helpers ───────────────────────────────────────────────────────────
	class ApiError extends Error {
		status: number;
		body: Record<string, unknown> | null;
		constructor(message: string, status: number, body: Record<string, unknown> | null) {
			super(message);
			this.status = status;
			this.body = body;
		}
	}

	async function apiFetch(url: string, opts: Parameters<typeof fetch>[1]) {
		const r = await fetch(url, { headers: { 'Content-Type': 'application/json' }, ...opts });
		if (!r.ok) {
			const txt = await r.text().catch(() => r.statusText);
			let message = txt || r.statusText;
			let parsed: Record<string, unknown> | null = null;
			try {
				parsed = JSON.parse(txt);
				if (typeof parsed?.message === 'string') message = parsed.message;
			} catch {
				// Keep plain-text response.
			}
			throw new ApiError(message, r.status, parsed);
		}
		return r.status === 204 ? null : r.json();
	}

	async function addBlock(type: string) {
		saving = true;
		try {
			const afterId = insertAfterIdx !== null ? blocks[insertAfterIdx]?.id : undefined;
			const block = await apiFetch(`/api/manual/pages/${page.id}/blocks`, {
				method: 'POST',
				body: JSON.stringify({ type, afterId }),
			}) as Block;
			// Insert in right position
			if (insertAfterIdx !== null) {
				const idx = blocks.findIndex(b => b.id === afterId);
				blocks = [...blocks.slice(0, idx + 1), block, ...blocks.slice(idx + 1)];
			} else {
				blocks = [...blocks, block];
			}
			showPicker = false;
			openBlock(block.id); // immediately open config
		} catch (e: unknown) {
			toast.error(e instanceof Error ? e.message : String(e));
		} finally {
			saving = false;
		}
	}

	async function moveBlock(id: string, dir: 'up' | 'down') {
		const idx = blocks.findIndex(b => b.id === id);
		if (dir === 'up' && idx === 0) return;
		if (dir === 'down' && idx === blocks.length - 1) return;

		const other = dir === 'up' ? blocks[idx - 1] : blocks[idx + 1];
		saving = true;
		try {
			await apiFetch(`/api/manual/blocks/${id}`, {
				method: 'PATCH',
				body: JSON.stringify(dir === 'up' ? { beforeId: other.id } : { afterId: other.id }),
			});
			// Reorder locally
			const newBlocks = [...blocks];
			if (dir === 'up') {
				[newBlocks[idx - 1], newBlocks[idx]] = [newBlocks[idx], newBlocks[idx - 1]];
			} else {
				[newBlocks[idx], newBlocks[idx + 1]] = [newBlocks[idx + 1], newBlocks[idx]];
			}
			blocks = newBlocks;
		} catch (e: unknown) {
			toast.error(e instanceof Error ? e.message : String(e));
		} finally {
			saving = false;
		}
	}

	async function toggleBlockEnabled(block: Block) {
		saving = true;
		try {
			const updated = await apiFetch(`/api/manual/blocks/${block.id}`, {
				method: 'PATCH',
				body: JSON.stringify({ enabled: !block.enabled, version: block.version }),
			}) as Block;
			blocks = blocks.map(b => b.id === block.id ? updated : b);
		} catch (e: unknown) {
			if (isConflict(e)) {
				if (block.id === editingBlockId) {
					// Keep the open draft; let the editor decide
					conflict = { blockId: block.id, current: e.body.current };
					toast.error(conflictText.toast());
				} else {
					blocks = blocks.map(b => b.id === block.id ? e.body.current : b);
					toast.error(conflictText.toggleConflict());
				}
				return;
			}
			toast.error(e instanceof Error ? e.message : String(e));
		} finally {
			saving = false;
		}
	}

	async function deleteBlock(id: string) {
		saving = true;
		try {
			await apiFetch(`/api/manual/blocks/${id}`, { method: 'DELETE' });
			blocks = blocks.filter(b => b.id !== id);
			confirmDeleteId = null;
			if (editingBlockId === id) openBlock(null);
		} catch (e: unknown) {
			toast.error(e instanceof Error ? e.message : String(e));
		} finally {
			saving = false;
		}
	}

	// Save page-level settings and hero content.
	async function savePageSettings() {
		saving = true;
		try {
			const updated = await apiFetch(`/api/manual/pages/${page.id}`, {
				method: 'PATCH',
				body: JSON.stringify({
					title: pageTitle.trim() || page.title,
					description: pageDescription.trim() || null,
					featureImage: pageFeatureImage.trim() || null,
					cardImage: pageCardImage.trim() || null,
					heroBgSize: pageFeatureImage.trim() ? (pageHeroBgSize || 'cover') : null,
					bgColor: pageBgColor || null,
					textColor: pageTextColor || null,
					subpagesPosition: pageSubpagesPosition,
				}),
			});
			page = updated;
			resetPageSettings();
			showPageSettings = false;
		} catch (e: unknown) {
			toast.error(e instanceof Error ? e.message : String(e));
		} finally {
			saving = false;
		}
	}

	// Save block config + anchor
	// `baseVersion` overrides the version the draft is based on (used when the
	// editor deliberately saves their version over a newer one).
	async function saveBlockConfig(blockId: string, config: Record<string, unknown>, anchor?: string, baseVersion?: number) {
		saving = true;
		try {
			const sentConfig = JSON.stringify(config);
			const sentAnchor = editingAnchor;
			const { __anchor, ...cleanConfig } = config;
			const resolvedAnchor = anchor !== undefined ? anchor : (typeof __anchor === 'string' ? __anchor : undefined);
			const version = baseVersion ?? (conflict?.blockId === blockId ? undefined : blocks.find(b => b.id === blockId)?.version);
			if (version === undefined) {
				// Unresolved conflict: never retry silently with the stale version
				toast.error(conflictText.toast());
				return;
			}
			const updated = await apiFetch(`/api/manual/blocks/${blockId}`, {
				method: 'PATCH',
				body: JSON.stringify({
					config: cleanConfig,
					anchor: resolvedAnchor !== undefined ? (resolvedAnchor.trim() || null) : undefined,
					version,
				}),
			}) as Block;
			if (conflict?.blockId === blockId) conflict = null;
			setAside = null;
			blocks = blocks.map(b => b.id === blockId ? updated : b);
			// Take over the stored form, unless someone kept typing meanwhile
			if (editingBlockId === blockId && JSON.stringify(editingCfg) === sentConfig) {
				editingCfg = { ...updated.config };
				if (editingAnchor === sentAnchor) editingAnchor = updated.anchor ?? '';
			}
		} catch (e: unknown) {
			if (isConflict(e)) {
				conflict = { blockId, current: e.body.current };
				toast.error(conflictText.toast());
				return;
			}
			toast.error(e instanceof Error ? e.message : String(e));
		} finally {
			saving = false;
		}
	}
</script>

<svelte:head><title>{page.title} · {m.admin_manual()} · Brandywine</title></svelte:head>

<UnsavedGuard bind:this={guard} dirty={blockDirty || settingsDirty} />

<div class="layout" class:panel-open={!!editingBlockId}>
	<!-- Main column -->
	<div class="main-col">
		<!-- Header -->
		<div class="page-header">
			<a href="/admin/manual" class="back-btn"><IconArrowLeft size={15} stroke={1.5} /> {m.audit_back()}</a>
			<div class="header-main">
				<div class="page-info">
					<h1>{page.title}</h1>
					<span class="page-slug">{data.publicPath}</span>
				</div>
				<div class="header-tools" role="group" aria-label={m.editor_page_settings()}>
					<a href={data.publicPath} target="_blank" rel="noopener" class="tool-btn" title={m.editor_view_in_manual()}>
						<IconExternalLink size={15} stroke={1.5} /> {m.common_view()}
					</a>
					<button class="tool-btn" class:active={showPageSettings}
						aria-expanded={showPageSettings} aria-controls="page-settings-panel"
						onclick={() => showPageSettings = !showPageSettings} title={m.editor_page_settings()}>
						<IconSettings size={15} stroke={1.5} /> {m.editor_hero_and_page()}
					</button>
				</div>
			</div>
		</div>

		<!-- Page settings panel -->
		{#if showPageSettings}
			<div class="page-settings-panel" id="page-settings-panel">
				<div class="settings-section">
					<div class="settings-section-meta">
						<h2>{m.editor_hero_title()}</h2>
						<p>{m.editor_hero_sub()}</p>
					</div>
					<div class="settings-fields">
						<label class="field">
							<span class="field-label">{m.editor_hero_heading()}</span>
							<input type="text" bind:value={pageTitle} placeholder={m.editor_hero_heading_placeholder()} />
						</label>
						<label class="field">
							<span class="field-label">{m.editor_hero_lead()}</span>
							<textarea rows="3" bind:value={pageDescription} placeholder={m.editor_hero_lead_placeholder()}></textarea>
						</label>
						<div class="field">
							<span class="field-label">{m.editor_subpages_position()}</span>
							<div class="bg-size-row" role="radiogroup" aria-label={m.editor_subpages_position()}>
								{#each [['start', m.editor_subpages_start()], ['end', m.editor_subpages_end()]] as [val, label] (val)}
									<label class="bg-size-opt" class:active={pageSubpagesPosition === val}>
										<input type="radio" name="subpagesPosition" value={val} bind:group={pageSubpagesPosition} />
										{label}
									</label>
								{/each}
							</div>
							<span class="field-hint">{m.editor_subpages_hint()}</span>
						</div>
					</div>
				</div>
				<div class="settings-row">
					<!-- Feature image -->
					<div class="field fi-field">
						<span class="field-label">{m.editor_hero_image()}</span>
						<div class="joined-field">
							<input type="text" bind:value={pageFeatureImage} placeholder="/uploads/…" aria-label={m.editor_hero_image()} />
							<button type="button" class="joined-field-action" onclick={() => { assetPickerFor = 'hero'; showAssetPicker = true; }} title={m.editor_pick_asset()}>
								<IconPhoto size={15} stroke={1.5} /> {m.be_choose()}
							</button>
						</div>
						<!-- 3:2 preview -->
						<div class="fi-preview" class:has-image={!!pageFeatureImage}>
							{#if pageFeatureImage}
								<img src={pageFeatureImage} alt="preview"
									onerror={(e) => (e.currentTarget as HTMLImageElement).src = ''} />
							{:else}
								<span class="fi-empty"><IconPhoto size={24} /> 3 : 2</span>
							{/if}
						</div>
						{#if pageFeatureImage}
							<div class="bg-size-row" role="radiogroup" aria-label={m.editor_hero_image()}>
								{#each [['cover', m.editor_fit_cover()], ['contain', m.be_contain()], ['tile', m.editor_fit_tile()]] as [val, label] (val)}
									<label class="bg-size-opt" class:active={pageHeroBgSize === val}>
										<input type="radio" name="heroBgSize" value={val} bind:group={pageHeroBgSize} />
										{label}
									</label>
								{/each}
							</div>
						{/if}
						<!-- Card cover, independent of the hero -->
						<div class="card-image-field">
							<ImageField
								label={m.editor_card_image()}
								hint={m.editor_card_image_hint()}
								value={pageCardImage}
								compact
								onChoose={() => { assetPickerFor = 'card'; showAssetPicker = true; }}
								onChange={(v) => (pageCardImage = v)}
							/>
						</div>
					</div>

					<!-- Colors column: bg + text stacked -->
					<div class="colors-col">
						<!-- Background color -->
						<div class="field" role="group" aria-labelledby="hero-bg-label">
							<span class="field-label" id="hero-bg-label">{m.editor_hero_bg()}</span>
							<div class="color-picker-row">
								<input type="color" bind:value={pageBgColor} class="color-swatch-input" aria-label={m.editor_hero_bg()} />
								<input type="text" bind:value={pageBgColor} placeholder="#92234A" class="color-text-input" aria-label={m.editor_hero_bg()} />
							</div>
							{#if brandColors.length}
								<div class="palette-swatches">
									{#each brandColors as c (c.id)}
										<button
											type="button"
											class="palette-swatch"
											class:selected={pageBgColor === c.hex}
											style="background:{c.hex}"
											title={c.name}
											aria-label={c.name}
											aria-pressed={pageBgColor === c.hex}
											onclick={() => pageBgColor = c.hex}
										></button>
									{/each}
									<button type="button" class="palette-swatch clear-swatch" title={m.editor_no_color()} aria-label={m.editor_no_color()}
										onclick={() => pageBgColor = ''}><IconX size={12} stroke={2} /></button>
								</div>
							{/if}
						</div>

						<!-- Text color + contrast checker -->
						<div class="field" role="group" aria-labelledby="hero-text-label">
							<span class="field-label" id="hero-text-label">{m.editor_hero_text()}
								{#if contrastInfo}
									<span class="contrast-badge" class:ok={contrastInfo.ok} class:fail={!contrastInfo.ok}>
										{contrastInfo.label} · {contrastInfo.r}:1
									</span>
								{/if}
							</span>
							<div class="color-picker-row">
								<input type="color" bind:value={pageTextColor} class="color-swatch-input" aria-label={m.editor_hero_text()} />
								<input type="text" bind:value={pageTextColor} placeholder="#ffffff" class="color-text-input" aria-label={m.editor_hero_text()} />
							</div>
							{#if brandColors.length}
								<div class="palette-swatches">
									{#each brandColors as c (c.id)}
										<button
											type="button"
											class="palette-swatch"
											class:selected={pageTextColor === c.hex}
											style="background:{c.hex}"
											title={c.name}
											aria-label={c.name}
											aria-pressed={pageTextColor === c.hex}
											onclick={() => pageTextColor = c.hex}
										></button>
									{/each}
									<button type="button" class="palette-swatch clear-swatch" title={m.editor_no_color()} aria-label={m.editor_no_color()}
										onclick={() => pageTextColor = ''}><IconX size={12} stroke={2} /></button>
								</div>
							{/if}
							{#if pageBgColor && pageTextColor}
								<div class="contrast-preview" style="background:{pageBgColor}; color:{pageTextColor}">
									{m.editor_contrast_sample()}
								</div>
							{/if}
						</div>
					</div>
				</div>
				<div class="settings-actions">
					<button class="btn btn-secondary" onclick={() => { showPageSettings = false; resetPageSettings(); }}>{m.common_cancel()}</button>
					<button class="btn btn-primary" onclick={savePageSettings} disabled={saving}>
						<IconCheck size={14} /> {saving ? m.common_saving() : m.common_save()}
					</button>
				</div>
			</div>
		{/if}


		<!-- Block list -->
		<div class="block-list" class:spaced={!showPageSettings}>
			{#if blocks.length === 0}
				<EmptyState icon={IconPlus} title={m.editor_no_blocks()}>
					{#snippet action()}
						<button class="btn btn-primary" onclick={() => openBlockPicker(null)}>
							<IconPlus size={16} /> {m.editor_add_first_block()}
						</button>
						<a class="help-inline" href="/admin/help/first-manual" target="_blank" rel="noopener">{cs() ? 'Návod: první manuál (nová záložka)' : 'Guide: your first manual (new tab)'}</a>
					{/snippet}
				</EmptyState>
			{:else}
				{#each blocks as block, i (block.id)}
					{@const def = getBlockDefinition(block.type)}
					{@const label = BLOCK_LABELS[block.type] ?? block.type}
					{@const heading = blockConfigText(block, 'heading')}
					<div class="block-row" class:is-hidden={!block.enabled} class:active={editingBlockId === block.id}>
						<!-- Row header -->
						<div class="block-row-header">
							<div class="block-body" role="button" tabindex="0"
								aria-expanded={editingBlockId === block.id}
								onclick={() => requestBlock(editingBlockId === block.id ? null : block.id)}
								onkeydown={e => {
									if (e.key === 'Enter' || e.key === ' ') {
										e.preventDefault();
										requestBlock(editingBlockId === block.id ? null : block.id);
									}
								}}
								>
									<span class="block-icon" aria-hidden="true">
										{#if def}<def.icon size={16} stroke={1.5} />{:else}<IconGripVertical size={16} />{/if}
									</span>
									<span class="block-text">
										<span class="block-type">{label}</span>
										{#if heading}
											<span class="block-title">{heading}</span>
										{/if}
									</span>
									<span class="block-meta">
										{#if block.anchor}
											<span class="block-anchor">#{block.anchor}</span>
										{/if}
										{#if blockConfigText(block, 'calloutType') === 'attention'}
											<span class="callout-badge">{m.be_callout_info()}</span>
										{:else if blockConfigText(block, 'calloutType') === 'alert'}
											<span class="callout-badge alert">{m.be_callout_warning()}</span>
										{/if}
										{#if !block.enabled}
											<span class="hidden-badge" title={m.audit_block_hidden()}>
												<IconEyeOff size={12} stroke={2} /><span class="sr-only">{m.audit_block_hidden()}</span>
											</span>
										{/if}
									</span>
							</div>

							<div class="block-actions" role="group" aria-label={heading || label}>
								<button class="act" onclick={() => moveBlock(block.id, 'up')} disabled={i === 0 || saving} title={m.editor_move_up()} aria-label="{m.editor_move_up()}: {heading || label}">
									<IconChevronUp size={15} stroke={1.5} />
								</button>
								<button class="act" onclick={() => moveBlock(block.id, 'down')} disabled={i === blocks.length - 1 || saving} title={m.editor_move_down()} aria-label="{m.editor_move_down()}: {heading || label}">
									<IconChevronDown size={15} stroke={1.5} />
								</button>
								<button class="act" onclick={() => toggleBlockEnabled(block)} disabled={saving} title={block.enabled ? m.common_hide() : m.common_show()} aria-label="{block.enabled ? m.common_hide() : m.common_show()}: {heading || label}">
									{#if block.enabled}<IconEye size={15} stroke={1.5} />{:else}<IconEyeOff size={15} stroke={1.5} />{/if}
								</button>
								<span class="act-sep" aria-hidden="true"></span>
								<button class="act danger" onclick={() => confirmDeleteId = block.id} title={m.common_delete()} aria-label="{m.common_delete()}: {heading || label}">
									<IconTrash size={15} stroke={1.5} />
								</button>
							</div>
						</div>

						<!-- Inline primary editor (shown when block is selected) -->
						{#if editingBlockId === block.id}
							<div class="block-inline-editor">
								{#if conflict?.blockId === block.id}
									<div class="edit-conflict" role="alert">
										<strong>{conflictText.title()}</strong>
										<p>{conflictText.body()}</p>
										<div class="edit-conflict-actions">
											<button class="btn btn-primary" onclick={keepMine} disabled={saving}>{conflictText.keepMine()}</button>
											<button class="btn btn-secondary" onclick={useTheirs} disabled={saving}>{conflictText.useTheirs()}</button>
										</div>
									</div>
								{:else if setAside?.blockId === block.id}
									<div class="edit-conflict" role="status">
										<p>{conflictText.restoreHint()}</p>
										<div class="edit-conflict-actions">
											<button class="btn btn-secondary" onclick={restoreMine}>{conflictText.restore()}</button>
										</div>
									</div>
								{/if}
								<BlockPrimaryEditor
									{block}
									cfg={editingCfg}
									session={editSession}
									dirty={blockDirty}
									onUpdate={(newCfg) => { editingCfg = newCfg; }}
									onSave={handleSave}
									{saving}
									{brandColors}
									brandFonts={data.brandFonts ?? []}
									brandPalettes={data.brandPalettes ?? []}
								/>
							</div>
						{/if}
					</div>

					<!-- Insert button between blocks -->
					<button class="insert-btn" onclick={() => openBlockPicker(i)} title={m.editor_insert_block()} aria-label={m.editor_insert_block()}>
						<span class="insert-icon"><IconPlus size={10} /></span>
					</button>
				{/each}
			{/if}

			{#if blocks.length > 0}
				<div class="add-block-row">
					<button class="btn btn-secondary" onclick={() => openBlockPicker(null)}>
						<IconPlus size={16} /> {m.editor_add_block()}
					</button>
				</div>
			{/if}
		</div>
	</div>

	<!-- Context panel (right side) — anchor + kontext sekce only -->
	{#if editingBlock}
		<div class="config-panel">
			<div class="panel-header">
				<div class="panel-header-left">
					<span class="panel-title">{BLOCK_LABELS[editingBlock.type] ?? editingBlock.type}</span>
					<span class="panel-subtitle">{m.block_ctx_title()}</span>
				</div>
				<button class="btn-ghost" onclick={() => requestBlock(null)} aria-label={m.common_close()}><IconX size={18} /></button>
			</div>
			<div class="panel-body">
				<BlockConfigPanel
					block={editingBlock}
					cfg={editingCfg}
					session={editSession}
					anchor={editingAnchor}
					onUpdate={(newCfg) => { editingCfg = newCfg; }}
					onAnchorChange={(a) => { editingAnchor = a; }}
				/>
			</div>
		</div>
	{/if}
</div>

<!-- Block picker -->
<Modal open={showPicker} title={m.editor_add_block()} size="xl" onClose={() => (showPicker = false)} initialFocus=".picker-search input">
	<div class="picker-search">
		<IconSearch size={16} stroke={1.5} />
		<input type="search" bind:value={pickerQuery} placeholder={m.editor_picker_search()}
			onkeydown={(e) => {
				if (e.key === 'Enter' && pickerGroups[0]?.types[0]) { e.preventDefault(); addBlock(pickerGroups[0].types[0]); }
			}} />
		<kbd>↵</kbd>
	</div>
	<p class="help-inline-row">
		<a class="help-inline" href="/admin/help/blocks" target="_blank" rel="noopener">{cs() ? 'Nápověda: jak vybrat blok (nová záložka)' : 'Help: choosing a block (new tab)'}</a>
	</p>
	<div class="picker-body">
		{#each pickerGroups as group (group.label)}
			<section class="picker-group">
				<h3 class="picker-group-label">{group.label}</h3>
				<div class="picker-grid">
					{#each group.types as type (type)}
						{@const definition = getBlockDefinition(type)}
						{@const desc = blockDesc(type)}
						<button class="picker-tile" onclick={() => addBlock(type)} disabled={saving}>
							{#if definition}<span class="tile-icon"><definition.icon size={18} stroke={1.5} /></span>{/if}
							<span class="tile-text">
								<span class="tile-label">{BLOCK_LABELS[type] ?? type}</span>
								{#if desc}<span class="tile-desc">{desc}</span>{/if}
							</span>
						</button>
					{/each}
				</div>
			</section>
		{:else}
			<EmptyState compact icon={IconSearch} title={m.editor_picker_empty({ query: pickerQuery })} />
		{/each}
	</div>
</Modal>

<!-- Asset picker modal (hero or card image) -->
<AssetPickerModal
	open={showAssetPicker}
	mimeFilter="image"
	onPick={(url) => { if (assetPickerFor === 'card') pageCardImage = url; else pageFeatureImage = url; showAssetPicker = false; }}
	onClose={() => (showAssetPicker = false)}
/>

<!-- Delete confirm -->
<ConfirmDialog
	open={!!confirmDeleteId}
	title={m.editor_delete_block_title()}
	description={m.editor_delete_block_body()}
	busy={saving}
	onCancel={() => (confirmDeleteId = null)}
	onConfirm={() => deleteBlock(confirmDeleteId!)}
/>

<style>
/* ── Layout ─────────────────────────────────────────────────────────────────── */
.layout { display: flex; align-items: flex-start; min-height: 100vh; }
.main-col { flex: 1 1 auto; width: min(100%, 920px); max-width: 920px; padding: 32px; box-sizing: border-box; }
.layout.panel-open .main-col { max-width: 920px; }
.config-panel { width: clamp(300px, 22vw, 360px); flex-shrink: 0; border-left: 1px solid var(--color-border); background: var(--color-surface); display: flex; flex-direction: column; position: sticky; top: 0; height: 100vh; overflow-y: auto; }
.panel-header { display: flex; align-items: center; justify-content: space-between; padding: 12px 16px; border-bottom: 1px solid var(--color-border); gap: 8px; }
.panel-header-left { display: flex; flex-direction: column; gap: .1rem; min-width: 0; }
.panel-title { font-weight: 600; font-size: var(--text-base); color: var(--color-text); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.panel-subtitle { font-size: var(--text-xs); color: var(--color-muted); font-weight: 400; }
.panel-body { padding: 16px; flex: 1; }

@media (max-width: 980px) {
	.layout { display: block; }
	.main-col,
	.layout.panel-open .main-col {
		width: 100%;
		max-width: none;
		padding: 20px;
	}
	.config-panel {
		position: static;
		width: 100%;
		height: auto;
		border-left: 0;
		border-top: 1px solid var(--color-border);
		overflow: visible;
	}
}

/* ── Header ─────────────────────────────────────────────────────────────────── */
.page-header { display: flex; flex-direction: column; gap: var(--space-2); }
.header-main { display: flex; align-items: flex-end; justify-content: space-between; gap: var(--space-4); flex-wrap: wrap; }
.header-tools { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.tool-btn {
	display: inline-flex; align-items: center; gap: 6px; height: 34px; padding: 0 12px;
	border: 1px solid var(--color-border); border-radius: var(--radius);
	background: var(--color-surface); color: var(--color-text-secondary);
	font-size: var(--text-sm); font-weight: 500; text-decoration: none; white-space: nowrap; cursor: pointer;
	box-shadow: var(--shadow-xs);
	transition: border-color var(--dur-fast) var(--ease), color var(--dur-fast) var(--ease), background var(--dur-fast) var(--ease);
}
.tool-btn:hover { color: var(--color-text); border-color: var(--color-border-strong); }
.tool-btn.active { color: var(--color-text); border-color: var(--color-text); background: var(--color-surface-raised); }
.tool-btn:focus-visible, .back-btn:focus-visible { outline: none; box-shadow: var(--focus-ring); }
.page-settings-panel {
	background: var(--color-surface-raised); border: 1px solid var(--color-border);
	border-radius: var(--radius-lg); padding: 20px; margin: 12px 0 24px; display: flex; flex-direction: column; gap: 16px;
}
.settings-section {
	display: grid;
	grid-template-columns: minmax(180px, 240px) minmax(0, 1fr);
	gap: 24px;
	padding-bottom: 16px;
	border-bottom: 1px solid var(--color-border);
}
.settings-section-meta h2 { margin: 0 0 4px; font-size: var(--text-md); font-weight: 600; }
.settings-section-meta p { margin: 0; color: var(--color-muted); font-size: var(--text-sm); line-height: 1.5; }
.settings-fields { display: flex; flex-direction: column; gap: 12px; }
.settings-row { display: flex; gap: 24px; flex-wrap: wrap; }
.settings-row .field { display: flex; flex-direction: column; gap: 8px; font-size: var(--text-base); }
.page-settings-panel .field input[type="text"],
.page-settings-panel .field textarea {
	width: 100%;
	padding: 8px 12px;
	border: 1px solid var(--color-border);
	border-radius: var(--radius);
	background: var(--color-surface);
	color: var(--color-text);
	font: inherit;
	font-size: var(--text-base);
	outline: none;
}
.page-settings-panel .field textarea { resize: vertical; line-height: 1.5; }
.page-settings-panel .field input[type="text"]:focus,
.page-settings-panel .field textarea:focus {
	border-color: var(--color-border-focus);
	box-shadow: var(--focus-ring);
}
.colors-col { flex: 1; min-width: min(220px, 100%); display: flex; flex-direction: column; gap: 20px; }
.field-label { font-size: var(--text-sm); font-weight: 600; color: var(--color-text); }
.field-hint { font-size: var(--text-xs); color: var(--color-muted); }
/* feature image field */
.fi-field { flex: 1 1 280px; min-width: 0; }
.card-image-field { margin-top: var(--space-5); }
.fi-preview {
	aspect-ratio: 3 / 2;
	width: 100%;
	max-width: 320px;
	border: 1px solid var(--color-border);
	border-radius: var(--radius);
	overflow: hidden;
	background: var(--color-surface-raised);
	display: flex;
	align-items: center;
	justify-content: center;
}
.fi-preview img { width: 100%; height: 100%; object-fit: cover; display: block; }
.fi-empty { display: flex; flex-direction: column; align-items: center; gap: 4px; color: var(--color-muted); font-size: var(--text-xs); font-weight: 600; letter-spacing: var(--tracking-eyebrow); }
.bg-size-row { display: flex; gap: 4px; margin-top: 8px; flex-wrap: wrap; }
.bg-size-opt {
	display: flex; align-items: center; gap: 4px;
	min-height: 32px; padding: 0 12px;
	border: 1px solid var(--color-border);
	border-radius: var(--radius);
	background: var(--color-surface);
	font-size: var(--text-sm);
	color: var(--color-text-secondary);
	cursor: pointer;
	user-select: none;
	transition: background .1s, border-color .1s, color .1s;
}
/* Visually hidden but still focusable/keyboard-operable */
.bg-size-opt input { position: absolute; opacity: 0; width: 1px; height: 1px; pointer-events: none; }
.bg-size-opt { position: relative; }
.bg-size-opt:has(input:focus-visible) { box-shadow: var(--focus-ring); border-color: var(--color-border-focus); }
.bg-size-opt:hover { background: var(--color-hover); color: var(--color-text); }
.bg-size-opt.active {
	background: var(--color-surface-raised);
	border-color: var(--color-text);
	color: var(--color-text);
	font-weight: 500;
}
/* color field */
.color-picker-row { display: flex; align-items: center; gap: 8px; }
.color-swatch-input { width: 36px; height: 36px; border: 1px solid var(--color-border); border-radius: var(--radius); cursor: pointer; padding: 2px; background: none; flex-shrink: 0; }
.color-text-input { width: 110px; padding: 8px 8px; border: 1px solid var(--color-border); border-radius: var(--radius); font-family: monospace; font-size: var(--text-sm); background: var(--color-surface); color: var(--color-text); outline: none; }
.color-text-input:focus { border-color: var(--color-border-focus); box-shadow: var(--focus-ring); }
.palette-swatches { display: flex; gap: 6px; flex-wrap: wrap; margin-top: 2px; }
.palette-swatch {
	width: 28px; height: 28px; padding: 0; border-radius: var(--radius-sm);
	border: 1px solid color-mix(in srgb, var(--color-text) 14%, transparent);
	cursor: pointer; transition: box-shadow var(--dur-fast) var(--ease);
}
.palette-swatch:hover { box-shadow: 0 0 0 2px var(--color-surface), 0 0 0 3px var(--color-border-strong); }
.palette-swatch.selected { box-shadow: 0 0 0 2px var(--color-surface), 0 0 0 4px var(--color-text); }
.palette-swatch:focus-visible { outline: none; box-shadow: var(--focus-ring); }
.clear-swatch { background: var(--color-surface); border: 1px dashed var(--color-border-strong); color: var(--color-text-secondary); display: grid; place-items: center; }
.contrast-badge { display: inline-flex; align-items: center; margin-left: 8px; padding: 2px 8px; border-radius: var(--radius-sm); font-size: var(--text-xs); font-weight: 600; font-variant-numeric: tabular-nums; vertical-align: middle; border: 1px solid; }
.contrast-badge.ok   { background: var(--color-success-subtle); border-color: var(--color-success-border); color: var(--color-success); }
.contrast-badge.fail { background: var(--color-danger-subtle); border-color: var(--color-danger-border); color: var(--color-danger); }
.contrast-preview { margin-top: 8px; padding: 8px 12px; border-radius: var(--radius); font-size: var(--text-base); font-weight: 500; }
.settings-actions { display: flex; gap: 8px; justify-content: flex-end; flex-wrap: wrap; padding-top: 16px; border-top: 1px solid var(--color-border); }

.back-btn { display: inline-flex; align-self: flex-start; align-items: center; gap: 6px; min-height: 32px; padding: 0 6px 0 2px; margin-left: -2px; color: var(--color-text-secondary); text-decoration: none; font-size: var(--text-sm); font-weight: 500; border-radius: var(--radius); }
.back-btn:hover { color: var(--color-text); }
.page-info { flex: 1 1 260px; min-width: 0; display: flex; flex-direction: column; gap: 4px; }
.page-info h1 { margin: 0; font-size: var(--text-2xl); font-weight: 600; letter-spacing: var(--tracking-tight); line-height: var(--leading-tight); overflow-wrap: anywhere; }
.page-slug { font-family: var(--font-mono); font-size: var(--text-xs); color: var(--color-muted); overflow-wrap: anywhere; }
.sr-only { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip: rect(0,0,0,0); white-space: nowrap; border: 0; }

/* ── Block list ─────────────────────────────────────────────────────────────── */
.block-list { display: flex; flex-direction: column; gap: 0; }
.block-list.spaced { margin-top: var(--space-6); }
.block-row {
	display: flex; flex-direction: column;
	background: var(--color-surface); border: 1px solid var(--color-border);
	border-radius: var(--radius-lg); box-shadow: var(--shadow-xs);
	transition: border-color var(--dur-fast) var(--ease), box-shadow var(--dur-fast) var(--ease);
	overflow: hidden;
}
.block-row:hover { border-color: var(--color-border-strong); }
.block-row.active { border-color: var(--color-text); box-shadow: var(--shadow); }
.block-row.is-hidden { background: var(--color-surface-raised); border-style: dashed; }
.block-row.is-hidden .block-type, .block-row.is-hidden .block-title { color: var(--color-muted); }
.block-row-header { display: flex; align-items: center; gap: 8px; padding: 8px 8px 8px 12px; }
.block-body {
	flex: 1; display: flex; align-items: center; gap: 12px; min-width: 0; min-height: 40px;
	cursor: pointer; border-radius: var(--radius);
}
.block-body:focus-visible { outline: none; box-shadow: var(--focus-ring); }
.block-icon {
	display: grid; place-items: center; flex-shrink: 0; width: 32px; height: 32px;
	border-radius: var(--radius); background: var(--color-surface-raised);
	box-shadow: inset 0 0 0 1px var(--color-border); color: var(--color-text-secondary);
}
.block-row.active .block-icon { color: var(--color-accent); }
.block-text { display: flex; flex-direction: column; gap: 1px; min-width: 0; flex: 1; }
.block-type { font-size: var(--text-xs); font-weight: 500; color: var(--color-text-secondary); letter-spacing: var(--tracking-snug); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.block-text .block-type:only-child { font-size: var(--text-base); color: var(--color-text); }
.block-title { min-width: 0; color: var(--color-text); font-size: var(--text-base); font-weight: 500; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.block-meta { display: flex; align-items: center; gap: 6px; flex-shrink: 0; }
.block-meta:empty { display: none; }
.block-anchor { font-family: var(--font-mono); font-size: var(--text-xs); color: var(--color-muted); max-width: 14ch; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.callout-badge { font-size: var(--text-2xs); font-weight: 500; background: var(--color-accent-subtle); color: var(--color-accent); border-radius: var(--radius-sm); padding: 2px 8px; }
.callout-badge.alert { background: var(--color-danger-subtle); color: var(--color-danger); }
.hidden-badge { display: inline-grid; place-items: center; width: 22px; height: 22px; background: var(--color-warning-subtle); color: var(--color-warning); border-radius: var(--radius-sm); }

/* Row actions: 32px targets, labelled with block name */
.block-actions { display: flex; align-items: center; gap: 2px; flex-shrink: 0; }
.act {
	display: inline-flex; align-items: center; justify-content: center;
	width: 32px; height: 32px; padding: 0; flex-shrink: 0;
	border: 1px solid transparent; border-radius: var(--radius); background: none;
	color: var(--color-text-secondary); cursor: pointer;
	transition: background var(--dur-fast) var(--ease), color var(--dur-fast) var(--ease), border-color var(--dur-fast) var(--ease);
}
.act:hover:not(:disabled) { background: var(--color-surface); border-color: var(--color-border); color: var(--color-text); box-shadow: var(--shadow-xs); }
.act:focus-visible { outline: none; box-shadow: var(--focus-ring); }
.act:disabled { opacity: .35; cursor: not-allowed; }
.act.danger:hover:not(:disabled) { color: var(--color-danger); border-color: var(--color-danger-border); background: var(--color-danger-subtle); }
.act-sep { width: 1px; height: 18px; margin: 0 4px; background: var(--color-border); }

/* Inline primary editor area */
.block-inline-editor {
	padding: 16px 16px 16px 56px; /* aligns with block text, past the type icon */
	border-top: 1px solid var(--color-border);
	background: var(--color-bg);
}

/* Edit conflict (K5): the draft stays in the editor below */
.edit-conflict {
	margin-bottom: 16px; padding: 12px 14px;
	border: 1px solid var(--color-warning, #b7791f); border-radius: 8px;
	background: var(--color-surface);
}
.edit-conflict p { margin: 4px 0 10px; }
.edit-conflict-actions { display: flex; flex-wrap: wrap; gap: 8px; }

/* Insert-between control: quiet by default, legible on hover/focus */
.insert-btn { display: flex; align-items: center; justify-content: center; width: 100%; height: 28px; padding: 0; background: none; border: none; cursor: pointer; color: transparent; transition: color var(--dur-fast) var(--ease); position: relative; }
.insert-btn::before { content: ''; position: absolute; left: var(--space-8); right: var(--space-8); top: 50%; height: 1px; background: currentColor; }
.insert-icon { position: relative; z-index: 1; display: grid; place-items: center; width: 20px; height: 20px; border-radius: 50%; border: 1px solid var(--color-border); color: var(--color-muted); background: var(--color-bg); transition: inherit; }
.insert-btn:hover, .insert-btn:focus-visible { color: var(--color-border-strong); outline: none; }
.insert-btn:hover .insert-icon, .insert-btn:focus-visible .insert-icon { color: var(--color-text); border-color: var(--color-text); }
.insert-btn:focus-visible .insert-icon { box-shadow: var(--focus-ring); }
.add-block-row { display: flex; justify-content: center; padding-top: 12px; }

@media (pointer: coarse) {
	.act { width: 40px; height: 40px; }
	.insert-btn { height: 40px; }
	.insert-icon { width: 26px; height: 26px; }
}

@media (max-width: 640px) {
	.main-col, .layout.panel-open .main-col { padding: 16px; }
	.page-info h1 { font-size: var(--text-xl); }
	.header-tools { width: 100%; }
	.tool-btn { flex: 1 1 auto; justify-content: center; }
	.block-row-header { flex-wrap: wrap; row-gap: 4px; padding: 8px; }
	.block-body { flex-basis: 100%; }
	.block-actions { width: 100%; justify-content: flex-end; padding-top: 4px; border-top: 1px solid var(--color-border); }
	.act-sep { margin-left: 4px; }
	.block-inline-editor { padding: 12px; }
	.page-settings-panel { padding: 16px; }
	.settings-section { grid-template-columns: minmax(0, 1fr); gap: 12px; }
	.settings-actions > :global(.btn) { flex: 1 1 auto; justify-content: center; }
	.add-block-row > :global(.btn) { width: 100%; justify-content: center; }
}

/* ── Buttons ─────────────────────────────────────────────────────────────────── */
.btn-ghost { display: flex; align-items: center; gap: 4px; padding: 4px 8px; background: none; border: none; border-radius: var(--radius-sm); font-size: var(--text-sm); cursor: pointer; color: var(--color-text-secondary); }
.btn-ghost:hover:not(:disabled) { background: var(--color-hover); color: var(--color-text); }
.btn-ghost:focus-visible { outline: none; box-shadow: var(--focus-ring); }
.btn-ghost:disabled { opacity: .4; cursor: not-allowed; }
.panel-header .btn-ghost { width: 32px; height: 32px; padding: 0; justify-content: center; flex-shrink: 0; }

/* ── Modal ──────────────────────────────────────────────────────────────────── */

/* ── Picker ─────────────────────────────────────────────────────────────────── */
.help-inline-row { margin: 0; padding: 4px 0; }
.help-inline { display: inline-flex; align-items: center; min-height: 44px; font-size: var(--text-sm); color: var(--color-text-secondary); text-decoration: underline; }
.help-inline:hover { color: var(--color-text); }
.picker-search {
	position: sticky; top: calc(-1 * var(--space-5)); z-index: 1;
	display: flex; align-items: center; gap: 8px; height: 40px; padding: 0 8px 0 12px; margin-bottom: var(--space-5);
	border: 1px solid var(--color-border); border-radius: var(--radius); background: var(--color-surface);
	box-shadow: var(--shadow-xs), 0 -12px 0 var(--color-surface); color: var(--color-muted);
	transition: border-color var(--dur-fast) var(--ease), box-shadow var(--dur-fast) var(--ease);
}
.picker-search:focus-within { border-color: var(--color-border-focus); box-shadow: var(--focus-ring), 0 -12px 0 var(--color-surface); }
.picker-search input { flex: 1; min-width: 0; border: 0; outline: none; background: transparent; color: var(--color-text); font-size: var(--text-base); }
.picker-search input::-webkit-search-cancel-button { display: none; }
.picker-body { display: flex; flex-direction: column; gap: var(--space-6); }
.picker-group-label { margin-bottom: var(--space-2); font-size: var(--text-2xs); font-weight: 500; text-transform: uppercase; letter-spacing: var(--tracking-eyebrow); color: var(--color-muted); }
.picker-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); gap: var(--space-2); }
.picker-tile {
	display: flex; align-items: flex-start; gap: 12px; padding: 12px; text-align: left;
	border: 1px solid var(--color-border); border-radius: var(--radius-lg); background: var(--color-surface);
	transition: border-color var(--dur-fast) var(--ease), box-shadow var(--dur-fast) var(--ease);
}
.picker-tile:hover:not(:disabled), .picker-tile:focus-visible { border-color: var(--color-border-strong); box-shadow: var(--shadow); }
.picker-tile:hover:not(:disabled) .tile-icon { color: var(--color-accent); }
.picker-tile:disabled { opacity: .5; cursor: not-allowed; }
.tile-icon { display: grid; place-items: center; flex: 0 0 auto; width: 32px; height: 32px; border-radius: var(--radius); background: var(--color-surface-raised); color: var(--color-text-secondary); transition: color var(--dur-fast) var(--ease); }
.tile-text { display: flex; flex-direction: column; gap: 2px; min-width: 0; padding-top: 1px; }
.tile-label { font-size: var(--text-sm); font-weight: 500; color: var(--color-text); letter-spacing: var(--tracking-snug); }
.tile-desc { font-size: var(--text-xs); line-height: var(--leading-snug); color: var(--color-muted); }
</style>
