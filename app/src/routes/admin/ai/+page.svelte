<script lang="ts">
	import { copyToClipboard } from '$lib/utils/clipboard';
	/**
	 * AI access: the manual's MCP address, how to connect a client, and the
	 * editor's own personal access tokens (create once-visible, revoke).
	 * Strings are inline (en/cs).
	 */
	import type { PageData } from './$types';
	import { invalidateAll } from '$app/navigation';
	import { getLocale } from '$lib/paraglide/runtime';
	import { toast } from '$lib/ui/toast.svelte';
	import { ask } from '$lib/ui/dialog.svelte';

	const { data }: { data: PageData } = $props();
	const cs = getLocale() === 'cs';

	const t = cs ? {
		title: 'Přístup pro AI',
		sub: 'Připojte Claude, Cursor nebo jiného klienta MCP. Bez tokenu manuál jen čte; s tokenem může stránky, bloky, barvy a textové styly doplňovat a upravovat.',
		draftNote: 'Všechny změny z AI se ukládají do konceptu pod vaším jménem. Čtenáři je uvidí až po vydání v části Vydání. AI nic nemaže a nemění nastavení, uživatele ani přístup.',
		address: 'Adresa MCP',
		copy: 'Kopírovat', copied: 'Zkopírováno', copyFailed: 'Kopírování se nepovedlo. Označte text a zkopírujte ho ručně.',
		connect: 'Připojení',
		claudeCode: 'Claude Code',
		cursor: 'Cursor a další klienti s vlastní hlavičkou',
		yourToken: 'VÁŠ_TOKEN',
		tokens: 'Vaše tokeny',
		none: 'Zatím žádný token.',
		name: 'Název', namePlaceholder: 'např. Claude v notebooku',
		validity: 'Platnost', days: (n: number) => `${n} dní`,
		create: 'Vytvořit token',
		created: 'Token je vytvořený. Zkopírujte ho teď, znovu se nezobrazí.',
		done: 'Hotovo',
		createdAt: 'Vytvořen', expires: 'Platí do', lastUsed: 'Naposledy použit', never: 'zatím ne',
		revoke: 'Zrušit', revokeConfirm: (n: string) => `Zrušit token „${n}“? Klient, který ho používá, ztratí přístup okamžitě.`,
		revoked: 'zrušen', expired: 'vypršel',
		error: 'Akce se nezdařila',
	} : {
		title: 'AI access',
		sub: 'Connect Claude, Cursor or another MCP client. Without a token it only reads the manual; with a token it can add and edit pages, blocks, colours and text styles.',
		draftNote: 'Every change from AI is saved to the draft under your name. Readers see it only after it is published in Releases. AI deletes nothing and does not change settings, users or access.',
		address: 'MCP address',
		copy: 'Copy', copied: 'Copied', copyFailed: 'Copying failed. Select the text and copy it by hand.',
		connect: 'Connect',
		claudeCode: 'Claude Code',
		cursor: 'Cursor and other clients with a custom header',
		yourToken: 'YOUR_TOKEN',
		tokens: 'Your tokens',
		none: 'No token yet.',
		name: 'Name', namePlaceholder: 'e.g. Claude on my laptop',
		validity: 'Valid for', days: (n: number) => `${n} days`,
		create: 'Create token',
		created: 'The token is ready. Copy it now; it is not shown again.',
		done: 'Done',
		createdAt: 'Created', expires: 'Expires', lastUsed: 'Last used', never: 'not yet',
		revoke: 'Revoke', revokeConfirm: (n: string) => `Revoke the token “${n}”? A client that uses it loses access at once.`,
		revoked: 'revoked', expired: 'expired',
		error: 'Something went wrong',
	};

	const DAYS = [30, 90, 365];
	let name = $state('');
	let days = $state(90);
	let busy = $state(false);
	let fresh = $state<string | null>(null);

	const shown = $derived(fresh ?? t.yourToken);
	const claudeCommand = $derived(`claude mcp add --transport http brandywine ${data.mcpUrl} --header "Authorization: Bearer ${shown}"`);
	const cursorConfig = $derived(JSON.stringify({ mcpServers: { brandywine: { url: data.mcpUrl, headers: { Authorization: `Bearer ${shown}` } } } }, null, 2));

	const date = (value: string | Date | null) => (value ? new Date(value).toLocaleDateString(cs ? 'cs-CZ' : 'en-GB') : t.never);

	async function copy(text: string) {
		if (await copyToClipboard(text)) toast.success(t.copied);
		else toast.error(t.copyFailed);
	}

	async function create() {
		if (!name.trim() || busy) return;
		busy = true;
		try {
			const res = await fetch('/api/tokens', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ name: name.trim(), days }),
			});
			if (!res.ok) throw new Error();
			fresh = ((await res.json()) as { token: string }).token;
			name = '';
			await invalidateAll();
		} catch {
			toast.error(t.error);
		} finally {
			busy = false;
		}
	}

	async function revoke(id: string, label: string) {
		if (!(await ask({ title: t.revokeConfirm(label), confirmLabel: t.revoke }))) return;
		const res = await fetch(`/api/tokens/${id}`, { method: 'DELETE' });
		if (!res.ok) { toast.error(t.error); return; }
		await invalidateAll();
	}
</script>

<svelte:head><title>{t.title} · Brandywine</title></svelte:head>

<div class="ap">
	<div class="ap-topbar">
		<div>
			<h1 class="ap-title">{t.title}</h1>
			<p class="ap-sub">{t.sub}</p>
		</div>
	</div>

	<p class="note">{t.draftNote}</p>

	<section aria-labelledby="ai-address">
		<h2 id="ai-address">{t.address}</h2>
		<div class="copy-row">
			<code>{data.mcpUrl}</code>
			<button type="button" class="btn btn-secondary btn-sm" onclick={() => copy(data.mcpUrl)}>{t.copy}</button>
		</div>
	</section>

	<section aria-labelledby="ai-tokens">
		<h2 id="ai-tokens">{t.tokens}</h2>

		{#if fresh}
			<div class="fresh" role="status">
				<p>{t.created}</p>
				<div class="copy-row">
					<code>{fresh}</code>
					<button type="button" class="btn btn-secondary btn-sm" onclick={() => copy(fresh ?? '')}>{t.copy}</button>
				</div>
				<button type="button" class="btn btn-secondary btn-sm" onclick={() => (fresh = null)}>{t.done}</button>
			</div>
		{/if}

		<form class="create" onsubmit={(e) => { e.preventDefault(); void create(); }}>
			<label>
				<span>{t.name}</span>
				<input class="input" type="text" maxlength="80" bind:value={name} placeholder={t.namePlaceholder} required />
			</label>
			<label>
				<span>{t.validity}</span>
				<select class="input" bind:value={days}>
					{#each DAYS as d (d)}<option value={d}>{t.days(d)}</option>{/each}
				</select>
			</label>
			<button type="submit" class="btn btn-primary" disabled={busy || !name.trim()}>{t.create}</button>
		</form>

		{#if data.tokens.length}
			<ul class="tokens">
				{#each data.tokens as token (token.id)}
					<li class:inactive={!token.active}>
						<div class="token-main">
							<strong>{token.name}</strong>
							{#if token.revokedAt}<span class="state">{t.revoked}</span>{:else if !token.active}<span class="state">{t.expired}</span>{/if}
						</div>
						<dl>
							<div><dt>{t.createdAt}</dt><dd>{date(token.createdAt)}</dd></div>
							<div><dt>{t.expires}</dt><dd>{date(token.expiresAt)}</dd></div>
							<div><dt>{t.lastUsed}</dt><dd>{date(token.lastUsedAt)}</dd></div>
						</dl>
						{#if token.active}
							<button type="button" class="btn btn-secondary btn-sm" onclick={() => revoke(token.id, token.name)}>{t.revoke}</button>
						{/if}
					</li>
				{/each}
			</ul>
		{:else}
			<p class="muted">{t.none}</p>
		{/if}
	</section>

	<section aria-labelledby="ai-connect">
		<h2 id="ai-connect">{t.connect}</h2>
		<h3>{t.claudeCode}</h3>
		<div class="copy-row">
			<code class="block">{claudeCommand}</code>
			<button type="button" class="btn btn-secondary btn-sm" onclick={() => copy(claudeCommand)}>{t.copy}</button>
		</div>
		<h3>{t.cursor}</h3>
		<div class="copy-row">
			<pre><code>{cursorConfig}</code></pre>
			<button type="button" class="btn btn-secondary btn-sm" onclick={() => copy(cursorConfig)}>{t.copy}</button>
		</div>
	</section>
</div>

<style>
	section { display: grid; gap: var(--space-3); margin-top: var(--space-8); max-width: 60rem; }
	h2 { margin: 0; font-size: var(--text-md); }
	h3 { margin: var(--space-2) 0 0; font-size: var(--text-sm); font-weight: var(--weight-medium); }
	.note { max-width: 60rem; margin: var(--space-4) 0 0; padding: var(--space-3) var(--space-4); border: 1px solid var(--color-border); border-left: 2px solid var(--color-accent); border-radius: 0 var(--radius) var(--radius) 0; background: var(--color-surface); }
	.copy-row { display: flex; align-items: flex-start; gap: var(--space-2); min-width: 0; }
	.copy-row code, .copy-row pre { flex: 1; min-width: 0; margin: 0; padding: var(--space-2) var(--space-3); border: 1px solid var(--color-border); border-radius: var(--radius); background: var(--color-surface); font-size: var(--text-sm); overflow-wrap: anywhere; }
	.copy-row pre { white-space: pre-wrap; }
	.copy-row pre code { padding: 0; border: 0; background: none; }
	.fresh { display: grid; gap: var(--space-2); padding: var(--space-3) var(--space-4); border: 1px solid var(--color-border); border-left: 2px solid var(--color-accent); border-radius: 0 var(--radius) var(--radius) 0; }
	.fresh p { margin: 0; font-weight: var(--weight-medium); }
	.fresh > .btn { justify-self: start; }
	.create { display: flex; flex-wrap: wrap; align-items: flex-end; gap: var(--space-3); }
	.create label { display: grid; gap: var(--space-1); min-width: 12rem; }
	.create label:first-child { flex: 1 1 16rem; }
	.create span { font-size: var(--text-sm); color: var(--color-muted); }
	.tokens { list-style: none; margin: 0; padding: 0; display: grid; }
	.tokens li { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-2) var(--space-6); padding: var(--space-3) 0; border-top: 1px solid var(--color-border); }
	.tokens li.inactive { color: var(--color-muted); }
	.token-main { flex: 1 1 12rem; display: flex; gap: var(--space-2); align-items: baseline; min-width: 0; }
	.state { font-size: var(--text-sm); }
	dl { display: flex; flex-wrap: wrap; gap: var(--space-1) var(--space-6); margin: 0; }
	dl div { display: grid; }
	dt { font-size: var(--text-xs); color: var(--color-muted); }
	dd { margin: 0; font-size: var(--text-sm); }
	.muted { color: var(--color-muted); margin: 0; }
</style>
