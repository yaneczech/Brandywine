<script lang="ts">
	import * as m from '$lib/paraglide/messages';
	import { copyToClipboard } from '$lib/utils/clipboard';
	import { onMount } from 'svelte';
	import { getLocale } from '$lib/paraglide/runtime';
	import { toast } from '$lib/ui/toast.svelte';
	import { IconCopy, IconLink, IconTrash } from '$lib/icons';

	/** Whether token mode is the saved mode; links only admit readers then. */
	const { modeSaved }: { modeSaved: boolean } = $props();

	type ShareLink = { id: string; createdAt: string; expiresAt: string | null; active: boolean };

	const lang = getLocale() === 'cs' ? 'cs' : 'en';
	const t = {
		en: {
			title: 'Shared links',
			hint: 'Each link opens the published manual until it expires or you revoke it. Revoking takes effect on the reader’s next request; files already downloaded cannot be recalled. Signing in alone does not replace a link.',
			notSaved: 'Save the “Secret link” mode to make these links work.',
			validity: 'Valid for',
			days: (n: number) => (n === 1 ? '1 day' : `${n} days`),
			create: 'Create link',
			creating: 'Creating…',
			created: 'Copy this link now. It is shown only once.',
			copy: 'Copy',
			copied: 'Link copied',
			empty: 'No links yet.',
			createdAt: 'Created',
			expiresAt: 'Expires',
			active: 'Active',
			expired: 'Expired',
			revoke: 'Revoke',
			confirmRevoke: 'Revoke this link? Readers using it lose access immediately.',
			revoked: 'Link revoked',
			loadError: 'Unable to load links',
		},
		cs: {
			title: 'Sdílené odkazy',
			hint: 'Každý odkaz otevírá vydaný manuál, dokud nevyprší nebo ho nezrušíte. Zrušení platí od dalšího požadavku čtenáře; již stažené soubory nelze vzít zpět. Samotné přihlášení odkaz nenahrazuje.',
			notSaved: 'Aby odkazy fungovaly, uložte režim „Tajný odkaz“.',
			validity: 'Platnost',
			days: (n: number) => (n === 1 ? '1 den' : n < 5 ? `${n} dny` : `${n} dní`),
			create: 'Vytvořit odkaz',
			creating: 'Vytvářím…',
			created: 'Odkaz si zkopírujte hned. Zobrazí se jen jednou.',
			copy: 'Kopírovat',
			copied: 'Odkaz zkopírován',
			empty: 'Zatím žádné odkazy.',
			createdAt: 'Vytvořeno',
			expiresAt: 'Platí do',
			active: 'Platný',
			expired: 'Vypršel',
			revoke: 'Zrušit',
			confirmRevoke: 'Zrušit tento odkaz? Čtenáři, kteří ho používají, ihned ztratí přístup.',
			revoked: 'Odkaz zrušen',
			loadError: 'Odkazy se nepodařilo načíst',
		},
	}[lang];

	const DAY_OPTIONS = [1, 7, 30, 90, 365];
	const dateFormat = new Intl.DateTimeFormat(lang === 'cs' ? 'cs-CZ' : 'en-GB', { dateStyle: 'medium', timeStyle: 'short' });

	let links = $state<ShareLink[]>([]);
	let loading = $state(true);
	let days = $state(30);
	let busy = $state(false);
	let createdUrl = $state<string | null>(null);

	function formatDate(value: string | null): string {
		return value ? dateFormat.format(new Date(value)) : '—';
	}

	async function load() {
		loading = true;
		try {
			const res = await fetch('/api/share-links');
			if (!res.ok) throw new Error(await res.text());
			links = await res.json();
		} catch {
			toast.error(t.loadError);
		} finally {
			loading = false;
		}
	}

	async function create() {
		busy = true;
		try {
			const res = await fetch('/api/share-links', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ days }),
			});
			if (!res.ok) throw new Error(await res.text());
			const link = await res.json() as ShareLink & { path: string };
			createdUrl = `${location.origin}${link.path}`;
			links = [{ id: link.id, createdAt: link.createdAt, expiresAt: link.expiresAt, active: true }, ...links];
		} catch (e) {
			toast.error(e instanceof Error && e.message ? e.message : t.loadError);
		} finally {
			busy = false;
		}
	}

	async function copy() {
		if (!createdUrl) return;
		if (await copyToClipboard(createdUrl)) toast.success(t.copied);
		else toast.error(m.copy_failed());
	}

	async function revoke(id: string) {
		if (!confirm(t.confirmRevoke)) return;
		const res = await fetch(`/api/share-links/${encodeURIComponent(id)}`, { method: 'DELETE' });
		if (!res.ok && res.status !== 404) {
			toast.error(await res.text());
			return;
		}
		links = links.filter((link) => link.id !== id);
		toast.success(t.revoked);
	}

	onMount(load);
</script>

<div class="share-links">
	<div class="share-head">
		<strong><IconLink size={15} stroke={2} /> {t.title}</strong>
		<small>{t.hint}</small>
	</div>

	{#if !modeSaved}
		<p class="share-note" role="status">{t.notSaved}</p>
	{/if}

	<div class="share-create">
		<label>
			<span>{t.validity}</span>
			<select bind:value={days}>
				{#each DAY_OPTIONS as option (option)}
					<option value={option}>{t.days(option)}</option>
				{/each}
			</select>
		</label>
		<button type="button" class="btn btn-secondary" onclick={create} disabled={busy}>
			{busy ? t.creating : t.create}
		</button>
	</div>

	{#if createdUrl}
		<div class="share-created" role="status">
			<small>{t.created}</small>
			<div class="share-url">
				<input type="text" readonly value={createdUrl} aria-label={t.title} onfocus={(e) => (e.currentTarget as HTMLInputElement).select()} />
				<button type="button" class="btn btn-secondary" onclick={copy}><IconCopy size={14} stroke={2} /> {t.copy}</button>
			</div>
		</div>
	{/if}

	{#if !loading && !links.length}
		<p class="share-empty">{t.empty}</p>
	{:else if links.length}
		<ul class="share-list">
			{#each links as link (link.id)}
				<li>
					<span class="share-status" class:expired={!link.active}>{link.active ? t.active : t.expired}</span>
					<span class="share-dates">
						<small>{t.createdAt} {formatDate(link.createdAt)}</small>
						<small>{t.expiresAt} {formatDate(link.expiresAt)}</small>
					</span>
					<button type="button" class="btn btn-ghost share-revoke" onclick={() => revoke(link.id)} aria-label={`${t.revoke} – ${formatDate(link.createdAt)}`}>
						<IconTrash size={14} stroke={2} /> {t.revoke}
					</button>
				</li>
			{/each}
		</ul>
	{/if}
</div>

<style>
	.share-links { display: flex; flex-direction: column; gap: 12px; padding: 12px; border: 1px solid var(--color-border); border-radius: var(--radius); }
	.share-head { display: flex; flex-direction: column; gap: 4px; }
	.share-head strong { display: inline-flex; align-items: center; gap: 6px; font-size: var(--text-base); }
	.share-head small, .share-created small, .share-dates small { color: var(--color-muted); font-size: var(--text-xs); line-height: 1.4; }
	.share-note { margin: 0; padding: 8px 10px; border-radius: var(--radius); color: var(--color-warning); background: var(--color-warning-subtle); font-size: var(--text-sm); }
	.share-create { display: flex; align-items: flex-end; gap: 8px; flex-wrap: wrap; }
	.share-create label { display: flex; flex-direction: column; gap: 4px; }
	.share-create span { font-size: var(--text-sm); font-weight: 600; }
	.share-create select, .share-url input {
		min-height: 38px; padding: 6px 10px; border: 1px solid var(--color-border); border-radius: var(--radius);
		background: var(--color-surface); color: var(--color-text); font: inherit;
	}
	.share-created { display: flex; flex-direction: column; gap: 6px; }
	.share-url { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 8px; }
	.share-url input { width: 100%; font-family: var(--font-mono, monospace); font-size: var(--text-sm); }
	.share-empty { margin: 0; color: var(--color-muted); font-size: var(--text-sm); }
	.share-list { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 6px; }
	.share-list li { display: grid; grid-template-columns: auto minmax(0, 1fr) auto; align-items: center; gap: 10px; padding: 8px 10px; border: 1px solid var(--color-border); border-radius: var(--radius); }
	.share-status { font-size: var(--text-xs); font-weight: 600; color: var(--color-success, inherit); }
	.share-status.expired { color: var(--color-muted); }
	.share-dates { display: flex; flex-direction: column; min-width: 0; overflow-wrap: anywhere; }
	.share-revoke { display: inline-flex; align-items: center; gap: 4px; }
	@media (max-width: 560px) {
		.share-list li { grid-template-columns: 1fr; }
		.share-url { grid-template-columns: 1fr; }
	}
</style>
