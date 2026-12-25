<script lang="ts">
	import { enhance } from '$app/forms';
	import { invalidateAll } from '$app/navigation';
	import { getLocale } from '$lib/paraglide/runtime';
	import type { ReleaseIssue } from '$server/releases';
	import type { ActionData, PageData } from './$types';

	const { data, form }: { data: PageData; form: ActionData } = $props();

	const cs = $derived(getLocale() === 'cs');
	const t = $derived(cs
		? {
			title: 'Vydání',
			sub: 'Čtenáři, exporty i MCP vidí poslední vydání. Úpravy zůstávají v konceptu, dokud je správce nevydá.',
			readers: 'Čtenáři právě vidí',
			nothing: 'Zatím nic nevydáno. Čtenáři vidí uložené změny.',
			release: (n: number) => `Vydání č. ${n}`,
			rollbackOf: (n: number) => `Návrat k vydání č. ${n}`,
			by: 'Vydal(a)',
			base: (n: number | null) => n ? `Koncept vychází z vydání č. ${n}.` : 'Koncept zatím nebyl vydán.',
			rolledNote: 'Po návratu se koncept liší od toho, co čtenáři vidí. Další vydání přinese zpět i tyto úpravy.',
			preview: 'Náhled konceptu',
			previewPublished: 'Náhled vydaného',
			changes: 'Změny konceptu proti vydání',
			noChanges: 'Koncept se neliší od vydání.',
			firstRelease: 'První vydání obsahuje celý koncept.',
			pages: 'Stránky',
			added: 'přidáno', changed: 'změněno', removed: 'odebráno',
			more: 'Seznam stránek je zkrácený na 25.',
			tables: { folders: 'Složky', assets: 'Soubory', asset_versions: 'Verze souborů', color_palettes: 'Palety', colors: 'Barvy', color_gradients: 'Gradienty', typography_fonts: 'Písma', typography_font_files: 'Soubory písem', typography_styles: 'Styly textu', manual_pages: 'Stránky manuálu', manual_blocks: 'Bloky', brand_settings: 'Vzhled a nastavení značky' } as Record<string, string>,
			problems: 'Před vydáním',
			ok: 'Vydání nic nebrání.',
			fullCheck: 'Prázdné bloky a chybějící popisy ukáže kontrola manuálu',
			error: 'Chyba', warning: 'Varování',
			fix: 'Opravit',
			issue: (i: ReleaseIssue) => i.code === 'unknown_block' ? `Blok „${i.blockType}“ na stránce „${i.pageTitle}“ nemá dostupnou definici.`
				: i.code === 'plugin_block' ? `Blok „${i.blockType}“ na stránce „${i.pageTitle}“ pochází z pluginu a jeho výstup nelze do vydání uložit (vydání kopíruje jen data bloku). Vydání je zastaveno; blok vypněte nebo nahraďte vestavěným.`
				: i.code === 'missing_block_file' ? `Blok „${i.blockType}“ na stránce „${i.pageTitle}“ odkazuje na chybějící soubor: ${i.path}`
				: i.code === 'missing_page_image' ? `Stránka „${i.pageTitle}“ odkazuje na chybějící obrázek (${i.field === 'cardImage' ? 'karta' : 'hlavní obrázek'}): ${i.path}`
				: i.code === 'missing_brand_file' ? `Chybí soubor značky (${i.field}): ${i.path}`
				: `Chybí soubor písma „${i.fontName}“: ${i.path}`,
			publish: 'Vydat', publishing: 'Vydávám…',
			noteLabel: 'Poznámka k vydání (volitelné)',
			confirm: 'Potvrzuji vydání konceptu čtenářům',
			blocked: 'Vydání zastavily chyby výše. Opravte je a zkuste to znovu.',
			stale: 'Mezitím někdo vydal nebo vrátil jiné vydání. Stránka se obnovila, zkontrolujte změny a potvrďte znovu.',
			no_changes: 'Není co vydat, koncept se neliší od vydání.',
			already_current: 'Toto vydání už čtenáři vidí.',
			not_found: 'Vydání neexistuje.',
			nothing_published: 'Zatím nic nevydáno.',
			forbidden: 'Vydávat a vracet vydání smí jen správce.',
			invalid: 'Neplatný požadavek.',
			editorOnly: 'Vydávat a vracet vydání smí jen správce. Vy vidíte stav konceptu.',
			published: (n: number) => `Vydáno jako vydání č. ${n}.`,
			rolled: (n: number) => `Čtenáři teď vidí obnovené vydání (nový záznam č. ${n}).`,
			history: 'Historie',
			rollback: 'Vrátit toto vydání',
			rollbackConfirm: 'Potvrzuji návrat. Koncept zůstane beze změny.',
			current: 'aktuální',
			rollbackSub: 'Návrat vytvoří nový záznam a nic nesmaže. Přístupová pravidla a účty zůstávají beze změny.'
		}
		: {
			title: 'Releases',
			sub: 'Readers, exports and MCP see the latest release. Edits stay in the draft until an administrator publishes them.',
			readers: 'Readers currently see',
			nothing: 'Nothing published yet. Readers see saved changes.',
			release: (n: number) => `Release #${n}`,
			rollbackOf: (n: number) => `Rollback to release #${n}`,
			by: 'Published by',
			base: (n: number | null) => n ? `The draft is based on release #${n}.` : 'The draft has not been published yet.',
			rolledNote: 'After a rollback the draft differs from what readers see. The next publish brings those edits back.',
			preview: 'Preview draft',
			previewPublished: 'Preview published',
			changes: 'Draft changes against the release',
			noChanges: 'The draft equals the release.',
			firstRelease: 'The first release contains the whole draft.',
			pages: 'Pages',
			added: 'added', changed: 'changed', removed: 'removed',
			more: 'The page list is cut at 25.',
			tables: { folders: 'Folders', assets: 'Files', asset_versions: 'File versions', color_palettes: 'Palettes', colors: 'Colors', color_gradients: 'Gradients', typography_fonts: 'Fonts', typography_font_files: 'Font files', typography_styles: 'Text styles', manual_pages: 'Manual pages', manual_blocks: 'Blocks', brand_settings: 'Brand appearance and settings' } as Record<string, string>,
			problems: 'Before publishing',
			ok: 'Nothing blocks this release.',
			fullCheck: 'See empty blocks and missing descriptions in the manual check',
			error: 'Error', warning: 'Warning',
			fix: 'Fix',
			issue: (i: ReleaseIssue) => i.code === 'unknown_block' ? `Block "${i.blockType}" on page "${i.pageTitle}" has no available definition.`
				: i.code === 'plugin_block' ? `Block "${i.blockType}" on page "${i.pageTitle}" comes from a plugin and its output cannot be stored in a release (a release copies only block data). Publishing is stopped; turn the block off or replace it with a built-in one.`
				: i.code === 'missing_block_file' ? `Block "${i.blockType}" on page "${i.pageTitle}" refers to a missing file: ${i.path}`
				: i.code === 'missing_page_image' ? `Page "${i.pageTitle}" refers to a missing image (${i.field === 'cardImage' ? 'card' : 'feature image'}): ${i.path}`
				: i.code === 'missing_brand_file' ? `Brand file missing (${i.field}): ${i.path}`
				: `Font file missing for "${i.fontName}": ${i.path}`,
			publish: 'Publish', publishing: 'Publishing…',
			noteLabel: 'Release note (optional)',
			confirm: 'I confirm publishing the draft to readers',
			blocked: 'Errors above stopped the release. Fix them and try again.',
			stale: 'Someone published or rolled back in the meantime. The page was refreshed; review the changes and confirm again.',
			no_changes: 'Nothing to publish, the draft equals the release.',
			already_current: 'Readers already see this release.',
			not_found: 'That release does not exist.',
			nothing_published: 'Nothing is published yet.',
			forbidden: 'Only an administrator can publish or roll back.',
			invalid: 'Invalid request.',
			editorOnly: 'Only an administrator can publish or roll back. You can see the state of the draft.',
			published: (n: number) => `Published as release #${n}.`,
			rolled: (n: number) => `Readers now see the restored release (new entry #${n}).`,
			history: 'History',
			rollback: 'Roll back to this release',
			rollbackConfirm: 'I confirm the rollback. The draft stays unchanged.',
			current: 'current',
			rollbackSub: 'A rollback adds a new entry and deletes nothing. Access rules and accounts stay as they are.'
		});

	const fmt = (iso: string) => new Date(iso).toLocaleString(cs ? 'cs-CZ' : 'en-GB');
	const errors = $derived(data.issues.filter((i) => i.severity === 'error'));
	const expected = $derived(data.current ? String(data.current.id) : '');
	const failure = $derived(form && 'error' in form ? (form.error as keyof typeof t) : null);
	const failureIssues = $derived(form && 'issues' in form && Array.isArray(form.issues) ? (form.issues as ReleaseIssue[]) : []);
	let busy = $state(false);

	const submit = () => {
		busy = true;
		return async ({ update }: { update: (o?: { reset?: boolean }) => Promise<void> }) => {
			await update({ reset: false });
			await invalidateAll();
			busy = false;
		};
	};
</script>

<svelte:head><title>{t.title} · Brandywine</title></svelte:head>

<div class="ap">
	<div class="ap-topbar">
		<div>
			<h1 class="ap-title">{t.title}</h1>
			<a class="admin-help-link" href="/admin/help/publishing" target="_blank" rel="noopener">{getLocale() === 'cs' ? 'Návod k publikaci (nová záložka)' : 'Publishing guide (new tab)'}</a>
			<p class="ap-sub">{t.sub}</p>
		</div>
		<div class="ap-actions">
			<a class="btn btn-secondary" href="/admin/releases/view?mode=draft" data-sveltekit-reload>{t.preview}</a>
			{#if data.current}<a class="btn btn-secondary" href="/admin/releases/view?mode=published" data-sveltekit-reload>{t.previewPublished}</a>{/if}
		</div>
	</div>

	<div class="ap-content">
		<div role="status" aria-live="polite">
			{#if form && 'published' in form}<p class="msg ok">{t.published(form.published as number)}</p>{/if}
			{#if form && 'rolledBack' in form}<p class="msg ok">{t.rolled(form.rolledBack as number)}</p>{/if}
			{#if failure}<p class="msg bad">{t[failure] as string}</p>{/if}
		</div>

		<section aria-labelledby="readers-h">
			<h2 id="readers-h" class="h">{t.readers}</h2>
			{#if data.current}
				<p>
					<strong>{data.current.kind === 'rollback' && data.current.sourceReleaseId ? t.rollbackOf(data.current.sourceReleaseId) : t.release(data.current.id)}</strong>
					· {fmt(data.current.publishedAt)}{#if data.current.publishedByName} · {t.by} {data.current.publishedByName}{/if}
				</p>
				{#if data.current.note}<p class="muted">{data.current.note}</p>{/if}
				<p class="muted">{t.base(data.base?.id ?? null)}</p>
				{#if data.current.kind === 'rollback'}<p class="msg warn">{t.rolledNote}</p>{/if}
			{:else}
				<p>{t.nothing}</p>
			{/if}
		</section>

		<section aria-labelledby="changes-h">
			<h2 id="changes-h" class="h">{t.changes}</h2>
			{#if !data.current}
				<p class="muted">{t.firstRelease}</p>
			{:else if data.changes.total === 0}
				<p>{t.noChanges}</p>
			{/if}
			{#if data.changes.total > 0}
				<ul class="list">
					{#each data.changes.tables.filter((x) => x.added + x.changed + x.removed > 0) as row (row.table)}
						<li>
							<strong>{t.tables[row.table] ?? row.table}</strong>:
							{#if data.current}
								{row.added} {t.added}, {row.changed} {t.changed}, {row.removed} {t.removed}
							{:else}
								{row.added + row.changed}
							{/if}
						</li>
					{/each}
				</ul>
				{#if data.changes.pages.length && data.current}
					<h3 class="h3">{t.pages}</h3>
					<ul class="list">
						{#each data.changes.pages as p (p.id)}
							<li>{p.title} <span class="muted">({t[p.status]})</span></li>
						{/each}
					</ul>
					{#if data.changes.pagesTruncated}<p class="muted">{t.more}</p>{/if}
				{/if}
			{/if}
		</section>

		<section aria-labelledby="problems-h">
			<h2 id="problems-h" class="h">{t.problems}</h2>
			{#if data.issues.length === 0}
				<p>{t.ok}</p>
				<p><a class="admin-help-link" href="/admin/manual/audit">{t.fullCheck}</a></p>
			{:else}
				<ul class="list">
					{#each data.issues as issue, i (i)}
						<li class={issue.severity === 'error' ? 'bad-text' : ''}>
							<strong>{issue.severity === 'error' ? t.error : t.warning}:</strong>
							{t.issue(issue)}
							<a href={issue.href}>{t.fix}</a>
						</li>
					{/each}
				</ul>
			{/if}
			{#if failureIssues.length && failure === 'blocked'}<p class="msg bad">{t.blocked}</p>{/if}
		</section>

		{#if data.canPublish}
			<form method="POST" action="?/publish" use:enhance={submit} class="box">
				<input type="hidden" name="expected" value={expected} />
				<label class="field">{t.noteLabel}
					<textarea class="input" name="note" rows="2" maxlength="500"></textarea>
				</label>
				<label class="check"><input type="checkbox" required /> {t.confirm}</label>
				<button class="btn btn-primary" type="submit" disabled={busy || errors.length > 0 || (data.current !== null && data.changes.total === 0)}>
					{busy ? t.publishing : t.publish}
				</button>
			</form>
		{:else}
			<p class="muted">{t.editorOnly}</p>
		{/if}

		{#if data.releases.length}
			<section aria-labelledby="history-h">
				<h2 id="history-h" class="h">{t.history}</h2>
				<p class="muted">{t.rollbackSub}</p>
				<ul class="history">
					{#each data.releases as r (r.id)}
						<li>
							<div>
								<strong>{r.kind === 'rollback' && r.sourceReleaseId ? t.rollbackOf(r.sourceReleaseId) : t.release(r.id)}</strong>
								{#if r.id === data.current?.id}<span class="tag">{t.current}</span>{/if}
								<div class="muted">{fmt(r.publishedAt)}{#if r.publishedByName} · {r.publishedByName}{/if}</div>
								{#if r.note}<div>{r.note}</div>{/if}
							</div>
							{#if data.canPublish && r.schemaName !== data.current?.schemaName}
								<form method="POST" action="?/rollback" use:enhance={submit}>
									<input type="hidden" name="expected" value={expected} />
									<input type="hidden" name="target" value={r.id} />
									<label class="check"><input type="checkbox" required /> {t.rollbackConfirm}</label>
									<button class="btn btn-secondary" type="submit" disabled={busy}>{t.rollback}</button>
								</form>
							{/if}
						</li>
					{/each}
				</ul>
			</section>
		{/if}
	</div>
</div>

<style>
	section { margin: 0 0 var(--space-8); max-width: 72ch; }
	.h { margin: 0 0 var(--space-2); font-size: var(--text-lg); }
	.h3 { margin: var(--space-4) 0 var(--space-1); font-size: var(--text-base); }
	.list { margin: 0; padding-left: 1.2em; display: grid; gap: var(--space-1); }
	.muted { color: var(--color-muted); font-size: var(--text-sm); margin: 0; }
	.msg { margin: 0 0 var(--space-3); padding-left: var(--space-3); border-left: 3px solid var(--color-border); }
	.msg.ok { border-color: var(--color-success, #15803d); }
	.msg.warn { border-color: var(--color-warning, #b45309); }
	.msg.bad { border-color: var(--color-danger, #b91c1c); }
	.bad-text { color: var(--color-danger, #b91c1c); }
	.box { display: grid; gap: var(--space-3); max-width: 72ch; margin: 0 0 var(--space-8); }
	.field { display: grid; gap: var(--space-1); font-size: var(--text-sm); }
	.check { display: flex; gap: var(--space-2); align-items: center; font-size: var(--text-sm); }
	.history { margin: 0; padding: 0; list-style: none; border-top: 1px solid var(--color-border); }
	.history li { display: flex; justify-content: space-between; gap: var(--space-4); padding: var(--space-3) 0; border-bottom: 1px solid var(--color-border); flex-wrap: wrap; }
	.history form { display: grid; gap: var(--space-2); }
	.tag { margin-left: var(--space-2); font-size: var(--text-xs); text-transform: uppercase; color: var(--color-muted); }
</style>
