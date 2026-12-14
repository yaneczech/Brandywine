<script lang="ts">
	import * as m from '$lib/paraglide/messages';
	import { getLocale } from '$lib/paraglide/runtime';
	import type { PageData } from './$types';
	import { tick } from 'svelte';
	import { SvelteSet } from 'svelte/reactivity';
	import Modal from '$lib/components/ui/Modal.svelte';
	import ConfirmDialog from '$lib/components/ui/ConfirmDialog.svelte';
	import EmptyState from '$lib/components/ui/EmptyState.svelte';
	import { toast } from '$lib/ui/toast.svelte';
	import { manualPagePath } from '$lib/manual/paths';
	import {
		IconPlus, IconPencil, IconTrash, IconChevronRight,
		IconBook2, IconEye, IconEyeOff, IconListCheck, IconLetterCase
	} from '$lib/icons';

	const { data }: { data: PageData } = $props();

	// ── Types ──────────────────────────────────────────────────────────────────
	type Page = {
		id: string; parentId: string | null; title: string; slug: string;
		description: string | null; sortOrder: number; enabled: boolean;
		isLanding: boolean;
	};

	// ── State ──────────────────────────────────────────────────────────────────
	let pages = $derived(data.pages as Page[]);
	let expanded = $derived(new SvelteSet(['landing', ...(data.pages as Page[]).map((p) => p.id)]));
	let saving = $state(false);
	let errMsg = $state('');

	// Create modal
	let showCreate = $state(false);
	let createParentId = $state<string | null>(null);
	let createTitle = $state('');
	let createSlug = $state('');
	let createDescription = $state('');
	let createTitleEl = $state<HTMLInputElement | null>(null);

	// Rename inline
	let renamingId = $state<string | null>(null);
	let renameValue = $state('');
	let renameInputEl = $state<HTMLInputElement | null>(null);

	// Delete confirm
	let confirmDeleteId = $state<string | null>(null);

	// Landing page (root)
	let landing = $derived(pages.find(p => p.isLanding));

	// ── Tree helpers ───────────────────────────────────────────────────────────
	function children(parentId: string | null): Page[] {
		return pages
			.filter(p => p.parentId === parentId && !p.isLanding)
			.sort((a, b) => a.sortOrder - b.sortOrder);
	}

	function toggleExpand(id: string) {
		const s = new SvelteSet(expanded);
		if (s.has(id)) s.delete(id); else s.add(id);
		expanded = s;
	}

	// Auto-slug from title
	$effect(() => {
		if (showCreate) {
			createSlug = createTitle
				.toLowerCase()
				.normalize('NFD').replace(/[̀-ͯ]/g, '')
				.replace(/[^a-z0-9]+/g, '-')
				.replace(/^-|-$/g, '');
		}
	});

	// ── API helpers ───────────────────────────────────────────────────────────
	type FetchOptions = NonNullable<Parameters<typeof fetch>[1]>;
	async function apiFetch(url: string, opts: FetchOptions) {
		const r = await fetch(url, { headers: { 'Content-Type': 'application/json' }, ...opts });
		if (!r.ok) {
			const txt = await r.text().catch(() => r.statusText);
			throw new Error(txt);
		}
		return r.status === 204 ? null : r.json();
	}

	async function createPage() {
		if (!createTitle.trim() || !createSlug.trim()) return;
		saving = true; errMsg = '';
		try {
			const p = await apiFetch('/api/manual/pages', {
				method: 'POST',
				body: JSON.stringify({ parentId: createParentId, title: createTitle.trim(), slug: createSlug.trim(), description: createDescription.trim() || null }),
			}) as Page;
			pages = [...pages, p];
			if (createParentId) expanded = new SvelteSet([...expanded, createParentId]);
			closeCreate();
			toast.success(m.manual_page_created());
		} catch (e: unknown) {
			errMsg = e instanceof Error ? e.message : String(e);
		} finally {
			saving = false;
		}
	}

	async function renamePage(id: string) {
		if (!renameValue.trim()) { renamingId = null; return; }
		saving = true; errMsg = '';
		try {
			const p = await apiFetch(`/api/manual/pages/${id}`, {
				method: 'PATCH',
				body: JSON.stringify({ title: renameValue.trim() }),
			}) as Page;
			pages = pages.map(x => x.id === id ? p : x);
			renamingId = null;
		} catch (e: unknown) {
			toast.error(e instanceof Error ? e.message : String(e));
		} finally {
			saving = false;
		}
	}

	async function toggleEnabled(page: Page) {
		saving = true; errMsg = '';
		try {
			const p = await apiFetch(`/api/manual/pages/${page.id}`, {
				method: 'PATCH',
				body: JSON.stringify({ enabled: !page.enabled }),
			}) as Page;
			pages = pages.map(x => x.id === page.id ? p : x);
		} catch (e: unknown) {
			toast.error(e instanceof Error ? e.message : String(e));
		} finally {
			saving = false;
		}
	}

	async function deletePage(id: string) {
		saving = true; errMsg = '';
		try {
			await apiFetch(`/api/manual/pages/${id}`, { method: 'DELETE' });
			pages = pages.filter(p => p.id !== id);
			confirmDeleteId = null;
			toast.success(m.manual_page_deleted());
		} catch (e: unknown) {
			toast.error(e instanceof Error ? e.message : String(e));
		} finally {
			saving = false;
		}
	}

	async function openCreate(parentId: string | null) {
		createParentId = parentId;
		createTitle = '';
		createSlug = '';
		createDescription = '';
		showCreate = true;
		await tick();
		createTitleEl?.focus();
	}

	async function startRename(page: Page) {
		renamingId = page.id;
		renameValue = page.title;
		await tick();
		renameInputEl?.focus();
		renameInputEl?.select();
	}

	function closeCreate() {
		showCreate = false;
	}

</script>

<svelte:head><title>{m.admin_manual()} · Brandywine</title></svelte:head>

<div class="page ap">
	<!-- Header -->
	<div class="page-header ap-topbar">
		<div class="ap-left">
			<h1 class="ap-title">{m.admin_manual()}</h1>
			<a class="admin-help-link" href="/admin/help/pages" target="_blank" rel="noopener">{getLocale() === 'cs' ? 'Návod k úpravám stránek (nová záložka)' : 'Page editing guide (new tab)'}</a>
		</div>
		<div class="ap-actions header-actions">
			<a class="btn btn-secondary audit-link" href="/admin/manual/audit">
				<IconListCheck size={16} stroke={1.5} /> {m.manual_audit_link()}
				{#if !data.auditCounts}
					<span class="audit-badge warning">{m.manual_audit_unavailable()}</span>
				{:else if data.auditCounts.error}
					<span class="audit-badge error">{data.auditCounts.error}</span>
				{:else if data.auditCounts.warning}
					<span class="audit-badge warning">{data.auditCounts.warning}</span>
				{/if}
			</a>
			<button class="btn btn-primary" onclick={() => openCreate(null)}>
				<IconPlus size={16} stroke={1.5} /> {m.manual_add_page()}
			</button>
		</div>
	</div>

	<!-- Tree -->
	{#if landing}
		<div class="tree-card">
			<div class="tree-row root-row">
				<div class="row-main">
					<button class="expand-btn" onclick={() => toggleExpand('landing')}
						aria-expanded={expanded.has('landing')} aria-label="{m.common_expand()}: {landing.title}">
						<span class="chev" class:open={expanded.has('landing')}><IconChevronRight size={14} stroke={1.75} /></span>
					</button>
					<span class="root-icon" aria-hidden="true"><IconBook2 size={16} stroke={1.5} /></span>
					<span class="row-text">
						<a href="/admin/manual/{landing.id}" class="page-title-link root-title">{landing.title}</a>
						<span class="page-slug">{manualPagePath(landing, pages)}</span>
					</span>
				</div>
				<div class="row-actions" role="group" aria-label={landing.title}>
					<a href="/admin/manual/{landing.id}" class="act act-labeled" title={m.manual_edit_content()}>
						<IconPencil size={15} stroke={1.5} /> <span>{m.common_editor()}</span>
					</a>
					<button class="act" onclick={() => openCreate(null)} title={m.manual_add_subpage()} aria-label="{m.manual_add_subpage()}: {landing.title}">
						<IconPlus size={15} stroke={1.5} />
					</button>
				</div>
			</div>

			{#if expanded.has('landing')}
				{#if children(null).length}
					<div class="subtree">
						{@render pageList(null, 0)}
					</div>
				{:else}
					<div class="tree-empty">
						<EmptyState compact icon={IconBook2} title={m.manual_empty_sections()}>
							{#snippet action()}
								<button class="btn btn-secondary" onclick={() => openCreate(null)}>
									<IconPlus size={16} stroke={1.5} /> {m.manual_add_subpage()}
								</button>
							{/snippet}
						</EmptyState>
					</div>
				{/if}
			{/if}
		</div>
	{:else}
		<EmptyState icon={IconBook2} title={m.manual_not_configured()}>
			{#snippet action()}
				<button class="btn btn-primary" onclick={() => openCreate(null)}>
					<IconPlus size={16} stroke={1.5} /> {m.manual_add_page()}
				</button>
			{/snippet}
		</EmptyState>
	{/if}
</div>

<!-- Recursive page list snippet -->
{#snippet pageList(parentId: string | null, depth: number)}
	{#each children(parentId) as p (p.id)}
		{@const hasChildren = children(p.id).length > 0}
		<div class="tree-item">
			<div class="tree-row" class:is-hidden={!p.enabled} style="--depth: {depth + 1}">
				<div class="row-main">
					{#if hasChildren}
						<button class="expand-btn" onclick={() => toggleExpand(p.id)}
							aria-expanded={expanded.has(p.id)} aria-label="{m.common_expand()}: {p.title}">
							<span class="chev" class:open={expanded.has(p.id)}><IconChevronRight size={14} stroke={1.75} /></span>
						</button>
					{:else}
						<span class="expand-placeholder" aria-hidden="true"><span class="leaf-dot"></span></span>
					{/if}

					{#if renamingId === p.id}
						<input
							bind:this={renameInputEl}
							class="rename-input"
							aria-label={m.common_rename()}
							bind:value={renameValue}
							onkeydown={e => { if (e.key === 'Enter') renamePage(p.id); if (e.key === 'Escape') renamingId = null; }}
							onblur={() => renamePage(p.id)}
						/>
					{:else}
						<span class="row-text">
							<span class="title-line">
								<a href="/admin/manual/{p.id}" class="page-title-link">{p.title}</a>
								{#if !p.enabled}<span class="hidden-mark" title={m.common_show()}><IconEyeOff size={13} stroke={1.75} /></span>{/if}
							</span>
							<span class="page-slug">{manualPagePath(p, pages)}</span>
						</span>
					{/if}
				</div>

				<div class="row-actions" role="group" aria-label={p.title}>
					<a href="/admin/manual/{p.id}" class="act" title={m.manual_edit_blocks()} aria-label="{m.manual_edit_blocks()}: {p.title}">
						<IconPencil size={15} stroke={1.5} />
					</a>
					<button class="act" onclick={() => startRename(p)} title={m.common_rename()} aria-label="{m.common_rename()}: {p.title}">
						<IconLetterCase size={15} stroke={1.5} />
					</button>
					<button class="act" onclick={() => toggleEnabled(p)} disabled={saving}
						title={p.enabled ? m.common_hide() : m.common_show()}
						aria-label="{p.enabled ? m.common_hide() : m.common_show()}: {p.title}">
						{#if p.enabled}<IconEye size={15} stroke={1.5} />{:else}<IconEyeOff size={15} stroke={1.5} />{/if}
					</button>
					<button class="act" onclick={() => openCreate(p.id)} title={m.manual_add_subpage()} aria-label="{m.manual_add_subpage()}: {p.title}">
						<IconPlus size={15} stroke={1.5} />
					</button>
					<span class="act-sep" aria-hidden="true"></span>
					<button class="act danger" onclick={() => confirmDeleteId = p.id} title={m.common_delete()} aria-label="{m.common_delete()}: {p.title}">
						<IconTrash size={15} stroke={1.5} />
					</button>
				</div>
			</div>

			{#if hasChildren && expanded.has(p.id)}
				<div class="subtree">
					{@render pageList(p.id, depth + 1)}
				</div>
			{/if}
		</div>
	{/each}
{/snippet}

<!-- Create modal -->
<Modal open={showCreate} title={m.manual_new_page()} onClose={closeCreate} initialFocus='input[type="text"]'>
	<div class="form-stack">
		<label class="field">
			<span>{m.manual_field_title()}</span>
			<input class="input" bind:this={createTitleEl} type="text" bind:value={createTitle} placeholder={m.manual_field_title_placeholder()}
				onkeydown={(e) => { if (e.key === 'Enter') createPage(); }} />
		</label>
		<label class="field">
			<span>Slug <span class="muted">{m.manual_field_slug_hint()}</span></span>
			<input class="input mono-input" type="text" bind:value={createSlug} placeholder={m.manual_field_slug_placeholder()} />
		</label>
		<label class="field">
			<span>{m.manual_field_desc()} <span class="muted">{m.common_optional()}</span></span>
			<textarea class="input" bind:value={createDescription} rows={2} placeholder={m.manual_field_desc_placeholder()}></textarea>
		</label>
		{#if errMsg}<p class="field-error">{errMsg}</p>{/if}
	</div>
	{#snippet footer()}
		<button class="btn btn-secondary" onclick={closeCreate} disabled={saving}>{m.common_cancel()}</button>
		<button class="btn btn-primary" onclick={createPage} disabled={saving || !createTitle || !createSlug}>
			{#if saving}<span class="ui-spinner" aria-hidden="true"></span>{/if}
			{saving ? m.common_saving() : m.common_create()}
		</button>
	{/snippet}
</Modal>

<!-- Delete confirm -->
<ConfirmDialog
	open={!!confirmDeleteId}
	title={m.manual_delete_title()}
	busy={saving}
	onCancel={() => (confirmDeleteId = null)}
	onConfirm={() => deletePage(confirmDeleteId!)}
>
	<p>{m.manual_delete_body({ title: pages.find((p) => p.id === confirmDeleteId)?.title ?? '' })}</p>
</ConfirmDialog>

<style>
.page { max-width: 920px; }
.header-actions { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }

/* ── Tree ─────────────────────────────────────────────────────────────── */
.tree-card { background: var(--color-surface); border: 1px solid var(--color-border); border-radius: var(--radius-lg); overflow: hidden; box-shadow: var(--shadow-xs); }
.tree-row {
	--indent: calc(min(var(--depth, 0), 6) * 20px);
	display: flex; align-items: center; gap: var(--space-3);
	padding: 8px var(--space-3) 8px calc(var(--space-3) + var(--indent));
	min-height: 56px; border-bottom: 1px solid var(--color-border);
	transition: background var(--dur-fast) var(--ease);
}
.tree-card > .subtree { margin-bottom: -1px; } /* last row border merges into card edge */
.tree-row:hover, .tree-row:focus-within { background: var(--color-hover); }
.root-row { background: var(--color-surface-raised); border-bottom: 1px solid var(--color-border); }
.root-row:hover, .root-row:focus-within { background: var(--color-surface-raised); }

.row-main { display: flex; align-items: center; gap: 8px; flex: 1 1 auto; min-width: 0; }
.row-text { display: flex; flex-direction: column; gap: 2px; min-width: 0; flex: 1; }
.title-line { display: flex; align-items: center; gap: 6px; min-width: 0; }

.expand-btn {
	width: 28px; height: 28px; display: grid; place-items: center; flex-shrink: 0;
	border: none; background: none; padding: 0; cursor: pointer;
	color: var(--color-muted); border-radius: var(--radius-sm);
}
.expand-btn:hover { background: var(--color-surface); color: var(--color-text); box-shadow: 0 0 0 1px var(--color-border); }
.chev { display: grid; place-items: center; transition: transform var(--dur-fast) var(--ease); }
.chev.open { transform: rotate(90deg); }
.expand-placeholder { width: 28px; height: 28px; display: grid; place-items: center; flex-shrink: 0; }
.leaf-dot { width: 4px; height: 4px; border-radius: 50%; background: var(--color-border-strong); }
.root-icon { display: grid; place-items: center; width: 28px; height: 28px; flex-shrink: 0; border-radius: var(--radius); background: var(--color-surface); box-shadow: 0 0 0 1px var(--color-border); color: var(--color-accent); }

.page-title-link {
	min-width: 0; font-size: var(--text-base); font-weight: 500; letter-spacing: var(--tracking-snug);
	white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
	color: var(--color-text); text-decoration: none; border-radius: var(--radius-xs);
}
.root-title { font-weight: 600; }
.page-title-link:hover { text-decoration: underline; text-decoration-color: var(--color-border-strong); text-underline-offset: 3px; }
.page-slug { font-size: var(--text-xs); color: var(--color-muted); font-family: var(--font-mono); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.is-hidden .page-title-link { color: var(--color-muted); }
.is-hidden .page-slug { text-decoration: line-through; text-decoration-color: var(--color-border-strong); }
.hidden-mark { display: inline-flex; flex-shrink: 0; color: var(--color-warning); }

.rename-input {
	flex: 1; min-width: 0; height: 34px; padding: 0 10px;
	border: 1px solid var(--color-border-focus); border-radius: var(--radius);
	box-shadow: var(--focus-ring); font-size: var(--text-base);
	outline: none; background: var(--color-surface); color: var(--color-text);
}

/* Row actions: always visible, 32px targets, labelled per page */
.row-actions { display: flex; align-items: center; gap: 2px; flex-shrink: 0; }
.act {
	display: inline-flex; align-items: center; justify-content: center; gap: 6px;
	min-width: 32px; height: 32px; padding: 0; flex-shrink: 0;
	border: 1px solid transparent; border-radius: var(--radius); background: none;
	color: var(--color-text-secondary); font-size: var(--text-sm); font-weight: 500;
	text-decoration: none; cursor: pointer;
	transition: background var(--dur-fast) var(--ease), color var(--dur-fast) var(--ease), border-color var(--dur-fast) var(--ease);
}
.act:hover:not(:disabled) { background: var(--color-surface); border-color: var(--color-border); color: var(--color-text); box-shadow: var(--shadow-xs); }
.act:focus-visible, .expand-btn:focus-visible, .page-title-link:focus-visible { outline: none; box-shadow: var(--focus-ring); }
.act:disabled { opacity: .45; cursor: not-allowed; }
.act.danger:hover:not(:disabled) { color: var(--color-danger); border-color: var(--color-danger-border); background: var(--color-danger-subtle); }
.act-labeled { padding: 0 10px; border-color: var(--color-border); background: var(--color-surface); color: var(--color-text); }
.act-sep { width: 1px; height: 18px; margin: 0 4px; background: var(--color-border); }

.tree-empty { padding: var(--space-5); }
.tree-empty :global(.ui-empty) { border-color: var(--color-border); }

@media (pointer: coarse) {
	.act, .expand-btn, .expand-placeholder { min-width: 40px; height: 40px; }
}

@media (max-width: 640px) {
	.tree-row {
		--indent: calc(min(var(--depth, 0), 4) * 12px);
		flex-wrap: wrap; row-gap: 4px; padding-right: var(--space-2);
	}
	.row-actions { width: 100%; padding-left: 36px; }
	.act-sep { margin-left: auto; }
	.root-row .row-actions { padding-left: 72px; }
	.header-actions { width: 100%; }
	.header-actions > :global(*) { flex: 1 1 auto; justify-content: center; }
}

/* Header */
.audit-link { text-decoration: none; gap: 8px; }
.audit-badge { display: inline-grid; place-items: center; min-width: 18px; height: 18px; padding: 0 4px; border-radius: var(--radius-xs); font-size: var(--text-2xs); font-weight: 500; font-variant-numeric: tabular-nums; }
.audit-badge.error { background: var(--color-danger-subtle); color: var(--color-danger); }
.audit-badge.warning { background: var(--color-warning-subtle); color: var(--color-warning); }
.muted { color: var(--color-muted); }

.form-stack { display: flex; flex-direction: column; gap: var(--space-4); }
.field span { font-weight: 500; }
.mono-input { font-family: var(--font-mono); font-size: var(--text-sm); }
.field-error { color: var(--color-danger); font-size: var(--text-sm); margin: 0; }
</style>
