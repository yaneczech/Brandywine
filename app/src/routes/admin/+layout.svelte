<script lang="ts">
	import { page } from '$app/state';
	import { afterNavigate } from '$app/navigation';
	import { tick } from 'svelte';
	import * as m from '$lib/paraglide/messages';
	import { ensureContrast, readableOn } from '$lib/ui/contrast';
	import Toaster from '$lib/components/ui/Toaster.svelte';
	import DialogHost from '$lib/components/ui/DialogHost.svelte';
	import { IconLogout, IconMenu2, IconExternalLink, IconBook2, IconInfoCircle, IconX } from '$lib/icons';
	import { adminNav } from '$lib/modules';
	import { runtimeModules } from '$lib/plugins/runtime';
	import { getLocale } from '$lib/paraglide/runtime';
	import type { IconComponent } from '$lib/icons';
	const { children, data } = $props();

	const brand = $derived(data.brand);
	const systemName = $derived(brand?.name || brand?.systemName || 'Brandywine');
	const logoSrc = $derived(brand?.logoPath ?? '/logo.svg');
	const primaryColor = $derived(brand?.primaryColor ?? '#92234A');

	$effect(() => {
		const root = document.documentElement.style;
		root.setProperty('--brand', primaryColor);
		root.setProperty('--brand-light', primaryColor + 'cc');
		root.setProperty('--color-accent-contrast', readableOn(primaryColor));
	});

	// Brand as UI accent on the admin background: same hue, ≥ 3:1
	const uiBrand = $derived(ensureContrast(primaryColor, '#f6f4f0'));
	// Sidebar from the module registry (src/lib/modules); $derived so labels follow the language
	const runtime = $derived(runtimeModules((data.runtimePlugins ?? []).map((p) => p.manifest), getLocale));
	const navGroups = $derived(adminNav(data.user?.role, runtime).map((g) => ({
		label: g.label,
		items: g.items.map((mod) => ({ href: mod.href, label: mod.label(), icon: mod.icon })),
	})));

	function isActive(href: string) {
		if (href === '/admin') return page.url.pathname === '/admin';
		return page.url.pathname === href || page.url.pathname.startsWith(href + '/');
	}

	// Editor pages hold unsaved form state, so help must not replace them
	const inEditor = $derived(page.url.pathname.startsWith('/admin/manual/') && page.url.pathname !== '/admin/manual/');

	const userLabel = $derived(data.user ? (data.user.name || data.user.email || '') : '');
	const userInitial = $derived(userLabel.trim().charAt(0).toUpperCase() || '·');

	/* ── Mobile drawer ───────────────────────────────────────────────────── */
	let mobileOpen = $state(false);
	let sidebarEl = $state<HTMLElement>();
	let toggleEl = $state<HTMLButtonElement>();

	async function openNav() {
		mobileOpen = true;
		await tick();
		(sidebarEl?.querySelector<HTMLElement>('.nav-item[aria-current="page"]')
			?? sidebarEl?.querySelector<HTMLElement>('.nav-item'))?.focus();
	}
	function closeNav(restoreFocus = true) {
		if (!mobileOpen) return;
		mobileOpen = false;
		if (restoreFocus) toggleEl?.focus();
	}

	// Close the drawer whenever a navigation completes (link, back/forward, goto)
	afterNavigate(() => closeNav(false));

	// Lock page scroll behind the open drawer
	$effect(() => {
		if (!mobileOpen) return;
		const prev = document.body.style.overflow;
		document.body.style.overflow = 'hidden';
		return () => { document.body.style.overflow = prev; };
	});

	// Leaving the mobile breakpoint with the drawer open resets it
	$effect(() => {
		const mq = window.matchMedia('(min-width: 901px)');
		const onChange = () => { if (mq.matches) mobileOpen = false; };
		mq.addEventListener('change', onChange);
		return () => mq.removeEventListener('change', onChange);
	});

	function onKeydown(e: KeyboardEvent) {
		if (!mobileOpen) return;
		if (e.key === 'Escape') {
			e.preventDefault();
			closeNav();
			return;
		}
		// Keep focus inside the open drawer
		if (e.key === 'Tab' && sidebarEl) {
			const focusables = Array.from(
				sidebarEl.querySelectorAll<HTMLElement>('a[href], button:not([disabled])')
			).filter((el) => el.offsetParent !== null);
			if (!focusables.length) return;
			const first = focusables[0];
			const last = focusables[focusables.length - 1];
			const active = document.activeElement;
			if (e.shiftKey && (active === first || !sidebarEl.contains(active))) {
				e.preventDefault();
				last.focus();
			} else if (!e.shiftKey && (active === last || !sidebarEl.contains(active))) {
				e.preventDefault();
				first.focus();
			}
		}
	}
</script>

<svelte:window onkeydown={onKeydown} />

<!-- eslint-disable svelte/no-navigation-without-resolve -->
{#snippet iconSnippet(Icon: IconComponent)}
	<Icon size={16} stroke={1.5} />
{/snippet}

<!-- brand vars inline too, so SSR paints the right accent before hydration -->
<div class="shell brand-scope admin-shell" class:nav-open={mobileOpen} style="--brand:{uiBrand}; --color-accent-contrast:{readableOn(uiBrand)}">
	<!-- Mobile topbar -->
	<header class="mobile-topbar">
		<button
			bind:this={toggleEl}
			class="icon-btn hamburger"
			type="button"
			aria-label="Menu"
			aria-expanded={mobileOpen}
			aria-controls="admin-sidebar"
			onclick={() => (mobileOpen ? closeNav() : openNav())}
		>
			<IconMenu2 size={20} stroke={1.5} />
		</button>
		<a href="/admin" class="mobile-brand">
			<img src={logoSrc} alt="" class="mobile-logo" />
			<span>{systemName}</span>
		</a>
	</header>

	<!-- Mobile overlay (pointer only; keyboard users close with Escape or the close button) -->
	<button
		class="mobile-overlay"
		type="button"
		tabindex="-1"
		aria-hidden="true"
		onclick={() => closeNav()}
	></button>

	<aside
		id="admin-sidebar"
		class="sidebar"
		class:mobile-open={mobileOpen}
		bind:this={sidebarEl}
		aria-label={systemName}
	>
		<div class="sidebar-logo">
			<a href="/admin" class="logo-link">
				<img src={logoSrc} alt={systemName} class="logo-img" />
				<span class="logo-text">{systemName}</span>
			</a>
			<button class="icon-btn sidebar-close" type="button" aria-label={m.layout_close_nav()} onclick={() => closeNav()}>
				<IconX size={18} stroke={1.5} />
			</button>
		</div>

		<nav class="sidebar-nav">
			{#each navGroups as group (group.label)}
				<div class="nav-group" role="group" aria-label={group.label}>
					<div class="nav-group-label" aria-hidden="true">{group.label}</div>
					{#each group.items as item (item.href)}
						<a
							href={item.href}
							class="nav-item"
							class:active={isActive(item.href)}
							aria-current={isActive(item.href) ? 'page' : undefined}
						>
							<span class="nav-icon">{@render iconSnippet(item.icon)}</span>
							<span class="nav-label">{item.label}</span>
						</a>
					{/each}
				</div>
			{/each}
		</nav>

		<div class="sidebar-foot">
			<!-- K7: what readers see; the draft is what the editors save -->
			{#if data.user}
			<a href="/admin/releases" class="release-state" aria-label={getLocale() === 'cs' ? 'Stav vydání' : 'Release status'}>
				{#if data.release}
					<strong>{getLocale() === 'cs'
						? (data.release.kind === 'rollback' ? `Čtenáři: návrat k vydání č. ${data.release.sourceReleaseId}` : `Čtenáři: vydání č. ${data.release.id}`)
						: (data.release.kind === 'rollback' ? `Readers: rollback to #${data.release.sourceReleaseId}` : `Readers: release #${data.release.id}`)}</strong>
					<span>{getLocale() === 'cs' ? 'Uložené změny jsou jen v konceptu.' : 'Saved changes stay in the draft.'}</span>
				{:else}
					<span>{getLocale() === 'cs' ? 'Nic nevydáno: čtenáři vidí uložené změny.' : 'Nothing published: readers see saved changes.'}</span>
				{/if}
			</a>
			{/if}
			<!-- Stable help entry. In the page editor it opens a new tab so unsaved edits stay put. -->
			<a
				href="/admin/help"
				class="nav-item help-link"
				class:active={isActive('/admin/help')}
				aria-current={isActive('/admin/help') ? 'page' : undefined}
				target={inEditor ? '_blank' : undefined}
				rel={inEditor ? 'noopener' : undefined}
			>
				<span class="nav-icon"><IconInfoCircle size={16} stroke={1.5} /></span>
				<span class="nav-label">{getLocale() === 'cs' ? 'Nápověda' : 'Help'}</span>
				{#if inEditor}
					<IconExternalLink size={13} stroke={1.5} class="ext-icon" />
					<span class="sr-only">{getLocale() === 'cs' ? '(otevře se v nové záložce)' : '(opens in a new tab)'}</span>
				{/if}
			</a>
			<a href="/" target="_blank" rel="noreferrer" class="nav-item manual-link">
				<span class="nav-icon"><IconBook2 size={16} stroke={1.5} /></span>
				<span class="nav-label">{m.layout_view_manual()}</span>
				<IconExternalLink size={13} stroke={1.5} class="ext-icon" />
			</a>

			{#if data.user}
				<div class="user-block">
					<div class="user-avatar" aria-hidden="true">{userInitial}</div>
					<div class="user-meta">
						<div class="user-name">{userLabel}</div>
						<div class="user-role">{data.user.role}</div>
					</div>
					<form method="POST" action="/api/auth/logout" class="logout-form">
						<button type="submit" class="icon-btn logout-btn" title={m.layout_sign_out()} aria-label={m.layout_sign_out()}>
							<IconLogout size={16} stroke={1.5} />
						</button>
					</form>
				</div>
			{/if}
		</div>
	</aside>

	<main class="main" inert={mobileOpen || undefined}>
		{@render children()}
	</main>
</div>

<Toaster />
<DialogHost />

<style>
	.shell {
		display: flex;
		min-height: 100vh;
		min-height: 100dvh;
		background: var(--color-bg);
		color-scheme: light;
	}

	/* ── Shared icon button (touch-friendly) ─────────────────────────────── */
	.icon-btn {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		flex-shrink: 0;
		width: var(--touch-target-sm);
		height: var(--touch-target-sm);
		padding: 0;
		border: 0;
		border-radius: var(--radius);
		background: none;
		color: var(--color-text-secondary);
		transition: background var(--dur-fast) var(--ease), color var(--dur-fast) var(--ease);
		-webkit-tap-highlight-color: transparent;
	}
	.icon-btn:hover { background: var(--color-hover); color: var(--color-text); }
	.icon-btn:active { background: var(--color-pressed); }

	/* ── Sidebar ─────────────────────────────────────────────────────────── */
	.sidebar {
		position: fixed;
		inset: 0 auto 0 0;
		z-index: 20;
		width: var(--sidebar-width);
		height: 100vh;
		height: 100dvh;
		display: flex;
		flex-direction: column;
		background: var(--color-bg);
		border-right: 1px solid var(--color-rule);
	}

	.sidebar-logo {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-2);
		height: var(--topbar-height);
		padding: 0 var(--space-3) 0 var(--space-5);
		flex-shrink: 0;
	}
	.logo-link {
		display: flex;
		align-items: center;
		gap: var(--space-2);
		min-width: 0;
		padding: var(--space-1) 0;
		border-radius: var(--radius-sm);
	}
	.logo-img {
		height: 20px;
		width: auto;
		max-width: 112px;
		object-fit: contain;
	}
	.logo-text {
		font-size: var(--text-sm);
		font-weight: var(--weight-semibold);
		letter-spacing: var(--tracking-snug);
		color: var(--color-text);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.sidebar-close { display: none; }

	/* Nav */
	.sidebar-nav {
		flex: 1;
		min-height: 0;
		display: flex;
		flex-direction: column;
		gap: var(--space-5);
		padding: var(--space-2) var(--space-3) var(--space-6);
		overflow-y: auto;
		overscroll-behavior: contain;
	}
	.nav-group {
		display: flex;
		flex-direction: column;
		gap: 1px;
	}
	.nav-group-label {
		padding: 0 var(--space-2) var(--space-2);
		font-size: var(--text-2xs);
		font-weight: var(--weight-medium);
		letter-spacing: var(--tracking-eyebrow);
		text-transform: uppercase;
		color: var(--color-muted);
	}

	.nav-item {
		position: relative;
		display: flex;
		align-items: center;
		gap: 10px;
		min-height: 32px;
		padding: 0 var(--space-2);
		border-radius: var(--radius);
		font-size: var(--text-sm);
		letter-spacing: var(--tracking-snug);
		color: var(--color-text-secondary);
		transition: background var(--dur-fast) var(--ease), color var(--dur-fast) var(--ease);
		-webkit-tap-highlight-color: transparent;
	}
	.nav-label {
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.nav-item:hover { color: var(--color-text); }
	.nav-item.active { color: var(--color-text); }

	/* Half-pill state marker. It starts at the sidebar edge (the item sits
	   var(--space-3) in from it), covers only the icon and has a flat left
	   end. It slides in from the left. On hover it is a tint, on the current
	   page it is brand. Only transform and colour change, so the icon and
	   label never move. */
	.nav-item::before {
		--pill-h: 28px;
		content: '';
		position: absolute;
		top: 50%;
		left: calc(-1 * var(--space-3));
		width: calc(var(--space-3) + var(--space-2) + 16px + 6px);
		height: var(--pill-h);
		margin-top: calc(var(--pill-h) / -2);
		border-radius: 0 var(--radius-full) var(--radius-full) 0;
		background: color-mix(in srgb, var(--color-accent) 14%, transparent);
		transform: translateX(-100%);
		transition: transform 220ms ease-out, background-color 220ms ease-out;
		pointer-events: none;
	}
	.nav-item:hover::before { transform: translateX(0); }
	.nav-item:active::before { background: color-mix(in srgb, var(--color-accent) 22%, transparent); }
	.nav-item.active::before {
		transform: translateX(0);
		background: var(--color-accent);
	}

	.nav-icon {
		position: relative;
		z-index: 1;
		display: flex;
		align-items: center;
		justify-content: center;
		width: 16px;
		height: 16px;
		flex-shrink: 0;
		color: var(--color-muted);
		transition: color 220ms ease-out;
	}
	.nav-item:hover .nav-icon { color: var(--color-text); }
	.nav-item.active .nav-icon { color: var(--color-accent-contrast); }

	/* Foot: manual link + user */
	.sidebar-foot {
		flex-shrink: 0;
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
		padding: var(--space-2) var(--space-3) var(--space-3);
		padding-bottom: max(var(--space-3), env(safe-area-inset-bottom));
		border-top: 1px solid var(--color-rule);
	}
	.manual-link :global(.ext-icon),
	.help-link :global(.ext-icon) { margin-left: auto; color: var(--color-muted); }
	.release-state { display: flex; flex-direction: column; gap: 2px; padding: 0 var(--space-2); font-size: var(--text-xs); color: var(--color-muted); line-height: var(--leading-snug); }
	.release-state strong { color: var(--color-text); font-weight: var(--weight-medium); }
	.release-state:hover { color: var(--color-text); }
	.sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }

	.user-block {
		display: flex;
		align-items: center;
		gap: 10px;
		padding: var(--space-2) 0 0 var(--space-2);
		border-top: 1px solid var(--color-rule);
	}
	.user-avatar {
		display: flex;
		align-items: center;
		justify-content: center;
		width: 28px;
		height: 28px;
		flex-shrink: 0;
		border-radius: var(--radius-full);
		background: var(--color-accent-subtle);
		box-shadow: inset 0 0 0 1px var(--color-accent-soft);
		color: var(--color-accent);
		font-size: var(--text-xs);
		font-weight: var(--weight-semibold);
	}
	.user-meta {
		flex: 1;
		min-width: 0;
		line-height: var(--leading-snug);
	}
	.user-name {
		font-size: var(--text-sm);
		font-weight: var(--weight-medium);
		color: var(--color-text);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.user-role {
		font-size: var(--text-xs);
		color: var(--color-muted);
		text-transform: capitalize;
	}
	.logout-form { margin-left: auto; }

	/* ── Main ────────────────────────────────────────────────────────────── */
	.main {
		flex: 1;
		min-width: 0;
		min-height: 100vh;
		min-height: 100dvh;
		margin-left: var(--sidebar-width);
		background: var(--color-bg);
	}

	/* ── Mobile ──────────────────────────────────────────────────────────── */
	.mobile-topbar,
	.mobile-overlay { display: none; }

	@media (max-width: 900px) {
		.shell { display: block; }

		.mobile-topbar {
			position: sticky;
			top: 0;
			z-index: 30;
			display: flex;
			align-items: center;
			gap: var(--space-2);
			height: var(--mobile-bar-height);
			padding: 0 var(--space-2);
			padding-left: max(var(--space-2), env(safe-area-inset-left));
			background: color-mix(in srgb, var(--color-bg) 90%, transparent);
			-webkit-backdrop-filter: saturate(160%) blur(12px);
			backdrop-filter: saturate(160%) blur(12px);
			border-bottom: 1px solid var(--color-rule);
		}
		.hamburger { color: var(--color-text); }
		.mobile-brand {
			display: flex;
			align-items: center;
			gap: var(--space-2);
			min-width: 0;
			padding: var(--space-1) var(--space-2);
			border-radius: var(--radius-sm);
			font-size: var(--text-sm);
			font-weight: var(--weight-semibold);
			letter-spacing: var(--tracking-snug);
			color: var(--color-text);
		}
		.mobile-brand span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
		.mobile-logo { height: 18px; width: auto; max-width: 88px; object-fit: contain; }

		.mobile-overlay {
			display: block;
			position: fixed;
			inset: 0;
			z-index: 35;
			padding: 0;
			border: 0;
			cursor: pointer;
			background: var(--color-scrim);
			opacity: 0;
			visibility: hidden;
			transition: opacity var(--dur-slow) var(--ease), visibility 0s linear var(--dur-slow);
		}
		.nav-open .mobile-overlay {
			opacity: 1;
			visibility: visible;
			transition: opacity var(--dur-slow) var(--ease), visibility 0s;
		}

		.sidebar {
			z-index: 40;
			width: min(86vw, 304px);
			background: var(--color-surface);
			border-right-color: var(--color-border);
			transform: translateX(-100%);
			visibility: hidden; /* keeps closed drawer out of tab order + AT */
			transition: transform var(--dur-slow) var(--ease), visibility 0s linear var(--dur-slow);
		}
		.sidebar.mobile-open {
			transform: translateX(0);
			visibility: visible;
			box-shadow: var(--shadow-lg);
			transition: transform var(--dur-slow) var(--ease), visibility 0s;
		}
		.sidebar-close { display: inline-flex; }
		.sidebar-logo { padding-left: var(--space-4); }

		/* Touch-sized rows inside the drawer */
		.nav-item { min-height: var(--touch-target); font-size: var(--text-base); }
		.icon-btn { width: var(--touch-target); height: var(--touch-target); }

		.main {
			width: 100%;
			max-width: 100%;
			margin-left: 0;
			min-height: calc(100dvh - var(--mobile-bar-height));
		}
	}

	@media (pointer: coarse) {
		.nav-item { min-height: var(--touch-target); }
		.icon-btn { width: var(--touch-target); height: var(--touch-target); }
	}

	@media (prefers-reduced-motion: reduce) {
		.sidebar,
		.sidebar.mobile-open,
		.mobile-overlay,
		.nav-open .mobile-overlay,
		.nav-item::before,
		.nav-icon { transition: none; }
	}

	/* ── Shared admin page utilities ─────────────────────────────────────── */
	/* Use these classes on all admin pages to keep layout consistent.       */
	/* ap = admin page                                                        */

	:global(.ap) {
		padding: var(--page-pad-top) var(--page-pad-x) var(--page-pad-bottom);
	}
	/* topbar: title/sub on left, actions on right */
	:global(.ap-topbar) {
		display: flex;
		align-items: flex-end;
		justify-content: space-between;
		gap: var(--space-3) var(--space-4);
		margin-bottom: clamp(var(--space-5), 3vw, var(--space-8));
		flex-wrap: wrap;
	}
	:global(.ap-title) {
		margin: 0 0 6px;
		font-size: var(--text-page-title);
		font-weight: var(--weight-semibold);
		letter-spacing: var(--tracking-tight);
		line-height: var(--leading-tight);
		color: var(--color-text);
	}
	:global(.ap-sub) {
		margin: 0;
		max-width: 64ch;
		font-size: var(--text-base);
		color: var(--color-muted);
		line-height: var(--leading-normal);
	}
	:global(.ap-actions) {
		display: flex;
		align-items: center;
		gap: var(--space-2);
		flex-shrink: 0;
		flex-wrap: wrap;
	}
	/* pages that use split-padding (topbar + scrollable sub-sections) */
	:global(.ap-split) {
		padding: 0;
	}
	:global(.ap-split .ap-topbar) {
		padding: var(--page-pad-top) var(--page-pad-x) 0;
		margin-bottom: 0;
	}
	:global(.ap-content) {
		padding: 0 var(--page-pad-x) var(--page-pad-bottom);
	}
	/* .ap already pads the page; only split pages pad their content */
	:global(.ap:not(.ap-split) > .ap-content) {
		padding: 0;
	}

	@media (max-width: 900px) {
		:global(.ap-topbar) { align-items: flex-start; }
	}
</style>
