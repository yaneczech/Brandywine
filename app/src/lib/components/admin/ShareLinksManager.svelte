<script lang="ts">
	import * as m from '$lib/paraglide/messages';
	import { getLocale } from '$lib/paraglide/runtime';
	import { toast } from '$lib/ui/toast.svelte';
	import { ask } from '$lib/ui/dialog.svelte';
	import { copyToClipboard } from '$lib/blocks/_shared/clipboard';
	import { IconAlertTriangle, IconCheck, IconCopy, IconLink, IconPlus } from '$lib/icons';

	type ShareLink = {
		id: string;
		label: string | null;
		status: 'active' | 'expired' | 'revoked';
		expiresAt: string | null;
		revokedAt: string | null;
		lastUsedAt: string | null;
		useCount: number;
		createdAt: string;
		createdBy: string | null;
	};
	type Expiry = '7d' | '30d' | '90d' | 'custom' | 'never';

	const { initialLinks, modeSaved }: { initialLinks: ShareLink[]; modeSaved: boolean } = $props();

	// svelte-ignore state_referenced_locally
	let links = $state<ShareLink[]>([...initialLinks]);
	let label = $state('');
	let expiry = $state<Expiry>('30d');
	let expiresOn = $state('');
	let creating = $state(false);
	let created = $state<{ id: string; url: string } | null>(null);
	let copied = $state(false);

	const today = new Date().toISOString().slice(0, 10);
	const dateLocale = getLocale() === 'cs' ? 'cs-CZ' : 'en-GB';

	function formatDate(value: string | null): string {
		if (!value) return '';
		return new Date(value).toLocaleDateString(dateLocale, { day: 'numeric', month: 'short', year: 'numeric' });
	}

	function statusLabel(status: ShareLink['status']): string {
		return { active: m.share_links_status_active, expired: m.share_links_status_expired, revoked: m.share_links_status_revoked }[status]();
	}

	function expiryText(link: ShareLink): string {
		if (link.status === 'revoked') return m.share_links_revoked_on({ date: formatDate(link.revokedAt) });
		if (!link.expiresAt) return m.share_links_never_expires();
		return link.status === 'expired'
			? m.share_links_expired_on({ date: formatDate(link.expiresAt) })
			: m.share_links_expires_on({ date: formatDate(link.expiresAt) });
	}

	function usageText(link: ShareLink): string {
		if (!link.useCount) return m.share_links_never_opened();
		return m.share_links_opened({ count: link.useCount, date: formatDate(link.lastUsedAt) });
	}

	async function errorMessage(res: Response): Promise<string> {
		const body = await res.json().catch(() => null);
		return typeof body?.message === 'string' ? body.message : m.share_links_error();
	}

	async function create() {
		if (expiry === 'custom' && !expiresOn) {
			toast.error(m.share_links_pick_date());
			return;
		}
		creating = true;
		try {
			const res = await fetch('/api/share-links', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ label, expiry, expiresOn: expiry === 'custom' ? expiresOn : undefined })
			});
			if (!res.ok) {
				toast.error(await errorMessage(res));
				return;
			}
			const { url, ...link } = (await res.json()) as ShareLink & { url: string };
			links = [link, ...links];
			created = { id: link.id, url };
			copied = false;
			label = '';
		} catch {
			toast.error(m.share_links_error());
		} finally {
			creating = false;
		}
	}

	async function copy() {
		if (!created) return;
		await copyToClipboard(created.url);
		copied = true;
	}

	async function revoke(link: ShareLink) {
		const confirmed = await ask({
			title: m.share_links_revoke_title(),
			description: m.share_links_revoke_desc(),
			confirmLabel: m.share_links_revoke()
		});
		if (!confirmed) return;
		const res = await fetch(`/api/share-links/${encodeURIComponent(link.id)}`, { method: 'DELETE' }).catch(() => null);
		if (!res?.ok) {
			toast.error(res ? await errorMessage(res) : m.share_links_error());
			return;
		}
		const updated = (await res.json()) as ShareLink;
		links = links.map((item) => (item.id === updated.id ? { ...item, ...updated, createdBy: item.createdBy } : item));
		if (created?.id === updated.id) created = null;
		toast.success(m.share_links_revoked_toast());
	}
</script>

<div class="share-links">
	{#if !modeSaved}
		<div class="hint-note">
			<IconAlertTriangle size={15} stroke={2} />
			{m.share_links_save_mode_first()}
		</div>
	{/if}

	<form class="create" onsubmit={(e) => { e.preventDefault(); create(); }}>
		<label class="field grow">
			<span>{m.share_links_label()}</span>
			<input type="text" bind:value={label} maxlength="120" placeholder={m.share_links_label_placeholder()} />
		</label>
		<label class="field">
			<span>{m.share_links_expiry()}</span>
			<select bind:value={expiry}>
				<option value="7d">{m.share_links_expiry_7d()}</option>
				<option value="30d">{m.share_links_expiry_30d()}</option>
				<option value="90d">{m.share_links_expiry_90d()}</option>
				<option value="custom">{m.share_links_expiry_custom()}</option>
				<option value="never">{m.share_links_expiry_never()}</option>
			</select>
		</label>
		{#if expiry === 'custom'}
			<label class="field">
				<span>{m.share_links_expires_on_label()}</span>
				<input type="date" bind:value={expiresOn} min={today} required />
			</label>
		{/if}
		<button class="btn btn-primary" type="submit" disabled={creating}>
			<IconPlus size={15} stroke={2} />
			{creating ? m.share_links_creating() : m.share_links_create()}
		</button>
	</form>
	{#if expiry === 'never'}
		<p class="field-hint">{m.share_links_never_hint()}</p>
	{/if}

	{#if created}
		<div class="created" role="status">
			<strong>{m.share_links_created_title()}</strong>
			<div class="url-row">
				<input type="text" readonly value={created.url} aria-label={m.share_links_url()} onfocus={(e) => (e.currentTarget as HTMLInputElement).select()} />
				<button class="btn btn-secondary" type="button" onclick={copy}>
					{#if copied}<IconCheck size={15} stroke={2} /> {m.share_links_copied()}{:else}<IconCopy size={15} stroke={2} /> {m.share_links_copy()}{/if}
				</button>
			</div>
			<small>{m.share_links_created_once()}</small>
		</div>
	{/if}

	{#if links.length === 0}
		<p class="empty"><IconLink size={15} stroke={1.75} /> {m.share_links_empty()}</p>
	{:else}
		<ul class="list">
			{#each links as link (link.id)}
				<li class:inactive={link.status !== 'active'}>
					<div class="main">
						<div class="title">
							<strong>{link.label || m.share_links_untitled()}</strong>
							<span class="status status-{link.status}">{statusLabel(link.status)}</span>
						</div>
						<small>
							{expiryText(link)} · {usageText(link)}
							{#if link.createdBy}· {m.share_links_created_by({ name: link.createdBy, date: formatDate(link.createdAt) })}{/if}
						</small>
					</div>
					{#if link.status === 'active'}
						<button class="btn btn-ghost btn-sm" type="button" onclick={() => revoke(link)}>{m.share_links_revoke()}</button>
					{/if}
				</li>
			{/each}
		</ul>
	{/if}
</div>

<style>
	.share-links { display: flex; flex-direction: column; gap: 12px; }
	.create { display: flex; flex-wrap: wrap; align-items: flex-end; gap: 10px; }
	.field { display: flex; flex-direction: column; gap: 8px; }
	.field.grow { flex: 1 1 200px; }
	.field span { font-size: var(--text-sm); font-weight: 600; color: var(--color-text); }
	.field input, .field select {
		height: var(--control-h, 36px); padding: 0 10px; border: 1px solid var(--color-border);
		border-radius: var(--radius); background: var(--color-bg); color: var(--color-text); font: inherit;
	}
	.field-hint { margin: 0; font-size: var(--text-xs); color: var(--color-muted); }
	.hint-note {
		display: flex; align-items: center; gap: 8px; padding: 12px; border: 1px solid var(--color-warning-border);
		border-radius: var(--radius); background: var(--color-warning-subtle); color: var(--color-warning); font-size: var(--text-base);
	}
	.created {
		display: flex; flex-direction: column; gap: 8px; padding: 12px; border: 1px solid var(--color-accent);
		border-radius: var(--radius); background: color-mix(in srgb, var(--color-accent) 6%, var(--color-bg));
	}
	.created small { color: var(--color-muted); font-size: var(--text-xs); }
	.url-row { display: flex; gap: 8px; }
	.url-row input {
		flex: 1; min-width: 0; height: var(--control-h, 36px); padding: 0 10px; border: 1px solid var(--color-border);
		border-radius: var(--radius); background: var(--color-surface); color: var(--color-text); font-family: var(--font-mono, monospace); font-size: var(--text-sm);
	}
	.empty { display: flex; align-items: center; gap: 8px; margin: 0; color: var(--color-muted); font-size: var(--text-base); }
	.list { list-style: none; margin: 0; padding: 0; border: 1px solid var(--color-border); border-radius: var(--radius); }
	.list li { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 10px 12px; }
	.list li + li { border-top: 1px solid var(--color-border); }
	.list li.inactive .main { opacity: .65; }
	.main { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
	.title { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
	.title strong { font-size: var(--text-base); overflow-wrap: anywhere; }
	.main small { color: var(--color-muted); font-size: var(--text-xs); }
	.status { padding: 1px 7px; border-radius: 999px; font-size: var(--text-xs); font-weight: 600; border: 1px solid var(--color-border); color: var(--color-muted); }
	.status-active { color: var(--color-success, #1d7a46); border-color: currentColor; }
	@media (max-width: 640px) {
		.create > .field, .create > .btn { width: 100%; }
		.create > .btn { justify-content: center; }
		.url-row { flex-direction: column; }
		.list li { flex-direction: column; align-items: flex-start; }
	}
</style>
