<script lang="ts">
	import type { PageData } from './$types';
	import * as m from '$lib/paraglide/messages';
	import {
		IconPalette, IconTypography, IconFolder, IconUsers, IconBook, IconArrowUpRight, IconAlertTriangle
	} from '$lib/icons';
	import type { IconComponent } from '$lib/icons';

	const { data }: { data: PageData } = $props();

	const greeting = $derived((() => {
		const h = new Date().getHours();
		if (h < 12) return m.dash_greeting_morning();
		if (h < 17) return m.dash_greeting_afternoon();
		return m.dash_greeting_evening();
	})());
	const firstName = $derived(data.user?.name?.trim().split(/\s+/)[0] ?? '');
	const brandName = $derived(data.brand?.name?.trim() || 'Brandywine');

	// Media processing: one line per problem, nothing when all is well
	const mediaLines = $derived.by(() => {
		const media = data.media;
		if (!media || media.status === 'ok') return [];
		const lines: string[] = [];
		if (media.problems.includes('worker_stopped')) {
			lines.push(media.worker.secondsAgo === null
				? m.dash_media_worker_missing()
				: m.dash_media_worker_stopped({ minutes: Math.max(1, Math.round(media.worker.secondsAgo / 60)) }));
		}
		if (media.problems.includes('backlog')) {
			lines.push(m.dash_media_backlog({ count: media.jobs.pending, minutes: media.jobs.oldestPendingMinutes ?? 0 }));
		}
		if (media.problems.includes('failures')) lines.push(m.dash_media_failures({ count: media.jobs.failedLast24h }));
		return lines;
	});

	type Card = {
		href: string; title: string; description: string;
		count: number; unit: string | null;
		icon: IconComponent;
	};

	// Unit is omitted where it would only repeat the title (Colors, Users).
	const sections: Card[] = $derived([
		{ href: '/admin/colors',     title: m.admin_colors(),      description: m.dash_colors_desc(),     count: data.stats.colors, unit: null,                                icon: IconPalette },
		{ href: '/admin/typography', title: m.admin_typography(),  description: m.dash_typography_desc(), count: data.stats.fonts,  unit: m.dash_stat_fonts().toLowerCase(),   icon: IconTypography },
		{ href: '/admin/assets',     title: m.admin_assets(),      description: m.dash_assets_desc(),     count: data.stats.assets, unit: m.dash_stat_files(),                 icon: IconFolder },
		{ href: '/admin/users',      title: m.dash_users_title(),  description: m.dash_users_desc(),      count: data.stats.users,  unit: null,                                icon: IconUsers },
	].filter(section => section.href !== '/admin/users' || data.user?.role === 'admin'));
</script>

<svelte:head><title>Dashboard · Brandywine</title></svelte:head>

<!-- eslint-disable svelte/no-navigation-without-resolve -->
<div class="page ap">
	<header class="ap-topbar dash-head">
		<div>
			<h1 class="ap-title">{greeting}{firstName ? `, ${firstName}` : ''}.</h1>
			<p class="ap-sub">{m.dash_sub()}</p>
		</div>
	</header>

	{#if data.showOnboarding}
		<a class="onboarding" href="/admin/welcome">
			<span class="onboarding-text">{m.dash_finish_setup()}</span>
			<span class="onboarding-action">
				{m.dash_finish_setup_action()}
				<IconArrowUpRight size={15} stroke={1.5} />
			</span>
		</a>
	{/if}

	{#if mediaLines.length}
		<div class="media-alert" class:media-alert--error={data.media?.status === 'error'} role="status">
			<IconAlertTriangle size={16} stroke={1.5} />
			<div class="media-alert-text">
				{#each mediaLines as line (line)}<p>{line}</p>{/each}
			</div>
			<a class="media-alert-action" href="/admin/assets">
				{m.dash_media_action()}
				<IconArrowUpRight size={15} stroke={1.5} />
			</a>
		</div>
	{/if}

	<!-- Lead: the manual is the primary artefact -->
	<section class="lead" aria-labelledby="lead-title">
		<a href="/admin/manual" class="lead-main">
			<span class="lead-eyebrow">
				<IconBook size={14} stroke={1.5} />
				{m.admin_manual()}
			</span>
			<h2 id="lead-title" class="lead-title">{brandName}</h2>
			<p class="lead-desc">{m.dash_manual_desc()}</p>
		</a>
		<div class="lead-side">
			<div class="lead-count">
				<span class="lead-num">{data.stats.pages}</span>
				<span class="lead-unit">{m.dash_stat_pages()}</span>
			</div>
			<div class="lead-actions">
				<a href="/admin/manual" class="lead-btn lead-btn--primary">
					{m.admin_manual()}
					<IconArrowUpRight size={15} stroke={1.5} />
				</a>
				<a href="/" target="_blank" rel="noreferrer" class="lead-btn">
					{m.brand_open_manual()}
					<IconArrowUpRight size={15} stroke={1.5} />
				</a>
			</div>
		</div>
	</section>

	<ul class="sections" style:--cols={sections.length}>
		{#each sections as s (s.href)}
			<li class="section-cell">
				<a href={s.href} class="section-card">
					<span class="card-icon" aria-hidden="true"><s.icon size={18} stroke={1.5} /></span>
					<span class="card-titles">
						<span class="card-title">{s.title}</span>
						<span class="card-desc">{s.description}</span>
					</span>
					<span class="card-count">
						<span class="card-num">{s.count}</span>
						{#if s.unit}<span class="card-unit">{s.unit}</span>{/if}
					</span>
					<span class="card-arrow" aria-hidden="true"><IconArrowUpRight size={16} stroke={1.5} /></span>
				</a>
			</li>
		{/each}
	</ul>

	<footer class="dash-meta">
		<span>Brandywine</span>
		<span class="dash-meta-sep" aria-hidden="true"></span>
		<span>{m.dash_version()} <span class="mono">{data.version}</span></span>
	</footer>
</div>

<style>
	.page {
		display: flex;
		flex-direction: column;
		min-height: 100%;
	}

	/* ── Onboarding ──────────────────────────────────────────────────────── */
	.onboarding {
		display: flex;
		align-items: center;
		justify-content: space-between;
		flex-wrap: wrap;
		gap: var(--space-2) var(--space-4);
		min-height: var(--touch-target);
		margin-bottom: clamp(var(--space-5), 3vw, var(--space-8));
		padding: var(--space-3) var(--space-4);
		border: 1px solid var(--color-border);
		border-left: 2px solid var(--color-accent);
		border-radius: 0 var(--radius) var(--radius) 0;
		background: var(--color-surface);
		font-size: var(--text-sm);
		color: var(--color-text);
		transition: border-color var(--dur-fast) var(--ease);
	}
	.onboarding:hover { border-color: var(--color-border-strong); border-left-color: var(--color-accent); }
	.onboarding-text { min-width: 0; }
	.onboarding-action {
		display: inline-flex;
		align-items: center;
		gap: var(--space-1);
		font-weight: var(--weight-medium);
		color: var(--color-accent);
		white-space: nowrap;
	}

	/* State: a rule and an icon, never a tinted surface (DESIGN.md → States) */
	.media-alert {
		display: flex;
		align-items: flex-start;
		flex-wrap: wrap;
		gap: var(--space-2) var(--space-3);
		margin-bottom: clamp(var(--space-5), 3vw, var(--space-8));
		padding: var(--space-3) var(--space-4);
		border: 1px solid var(--color-border);
		border-left: 2px solid var(--color-warning, #b26a00);
		border-radius: 0 var(--radius) var(--radius) 0;
		background: var(--color-surface);
		color: var(--color-text);
	}
	.media-alert--error { border-left-color: var(--color-danger, #c62828); }
	.media-alert :global(svg) { flex-shrink: 0; margin-top: 2px; color: var(--color-warning, #b26a00); }
	.media-alert--error :global(svg) { color: var(--color-danger, #c62828); }
	.media-alert-text { flex: 1 1 20rem; min-width: 0; }
	.media-alert-text p { margin: 0; }
	.media-alert-text p + p { margin-top: var(--space-1); }
	.media-alert-action {
		display: inline-flex;
		align-items: center;
		gap: var(--space-1);
		min-height: var(--touch-target);
		margin-block: calc(var(--space-3) * -1);
		font-weight: var(--weight-medium);
		color: var(--color-accent);
		white-space: nowrap;
	}

	/* ── Lead row ────────────────────────────────────────────────────────── */
	.lead {
		position: relative;
		display: grid;
		grid-template-columns: minmax(0, 1fr) auto;
		align-items: end;
		gap: var(--space-6) clamp(var(--space-6), 4vw, var(--space-12, 3rem));
		padding: clamp(var(--space-5), 3vw, var(--space-8)) clamp(var(--space-5), 3vw, var(--space-8));
		border: 1px solid var(--color-border);
		border-radius: var(--radius-lg) var(--radius-lg) 0 0;
		background: var(--color-surface);
		overflow: hidden;
	}
	.lead::before {
		content: '';
		position: absolute;
		inset: 0 auto 0 0;
		width: 2px;
		background: var(--color-accent);
	}
	.lead-main {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
		min-width: 0;
		color: var(--color-text);
	}
	.lead-main:focus-visible { outline: 2px solid var(--color-border-focus); outline-offset: 4px; border-radius: var(--radius); }
	.lead-eyebrow {
		display: inline-flex;
		align-items: center;
		gap: var(--space-2);
		font-size: var(--text-2xs);
		font-weight: var(--weight-medium);
		letter-spacing: var(--tracking-eyebrow);
		text-transform: uppercase;
		color: var(--color-accent);
	}
	.lead-title {
		margin: 0;
		font-size: clamp(var(--text-3xl), 1.4rem + 2vw, var(--text-5xl));
		font-weight: var(--weight-regular);
		letter-spacing: var(--tracking-display);
		line-height: 1;
		overflow-wrap: anywhere;
	}
	.lead-main:hover .lead-title { color: var(--color-accent); }
	.lead-desc {
		max-width: 52ch;
		font-size: var(--text-sm);
		line-height: var(--leading-snug);
		color: var(--color-muted);
	}
	.lead-side {
		display: flex;
		flex-direction: column;
		align-items: flex-end;
		gap: var(--space-4);
	}
	.lead-count {
		display: flex;
		align-items: baseline;
		gap: var(--space-2);
	}
	.lead-num {
		font-size: clamp(var(--text-4xl), 1.6rem + 1.6vw, var(--text-5xl));
		letter-spacing: var(--tracking-display);
		line-height: 0.9;
		font-variant-numeric: tabular-nums;
	}
	.lead-unit { font-size: var(--text-sm); color: var(--color-muted); }
	.lead-actions {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
		justify-content: flex-end;
	}
	.lead-btn {
		display: inline-flex;
		align-items: center;
		gap: var(--space-1);
		min-height: var(--touch-target);
		padding: 0 var(--space-4);
		border: 1px solid var(--color-border);
		border-radius: var(--radius);
		font-size: var(--text-sm);
		font-weight: var(--weight-medium);
		color: var(--color-text);
		white-space: nowrap;
		transition: border-color var(--dur-fast) var(--ease), background var(--dur-fast) var(--ease);
	}
	.lead-btn:hover { border-color: var(--color-border-strong); background: var(--color-surface-raised); }
	.lead-btn--primary {
		border-color: var(--color-accent);
		color: var(--color-accent);
	}
	.lead-btn--primary:hover { border-color: var(--color-accent); }
	.lead-btn:focus-visible { outline: 2px solid var(--color-border-focus); outline-offset: 2px; }

	/* ── Sections — hairline grid, always fills its rows ─────────────────── */
	/* 1px gap over a border-coloured background draws the rules; columns
	   match the actual section count, so there are never empty cells. */
	.sections {
		list-style: none;
		display: grid;
		grid-template-columns: repeat(var(--cols, 4), minmax(0, 1fr));
		gap: 1px;
		margin: 0;
		padding: 0;
		border: 1px solid var(--color-border);
		border-top: 0;
		border-radius: 0 0 var(--radius-lg) var(--radius-lg);
		background: var(--color-border);
		overflow: hidden;
	}
	.section-cell { display: flex; background: var(--color-surface); }

	.section-card {
		flex: 1;
		display: grid;
		grid-template-columns: auto 1fr;
		grid-template-areas:
			'icon  arrow'
			'count count'
			'text  text';
		align-content: start;
		gap: var(--space-4) var(--space-3);
		padding: var(--space-5) clamp(var(--space-4), 2vw, var(--space-6));
		color: var(--color-text);
		transition: background var(--dur) var(--ease);
		-webkit-tap-highlight-color: transparent;
	}
	.section-card:hover { background: var(--color-surface-raised); }
	.section-card:active { background: var(--color-surface-sunken); }
	.section-card:focus-visible { outline: 2px solid var(--color-border-focus); outline-offset: -2px; }

	.card-icon {
		grid-area: icon;
		display: flex;
		color: var(--color-muted);
		transition: color var(--dur-fast) var(--ease);
	}
	.card-arrow {
		grid-area: arrow;
		justify-self: end;
		display: flex;
		color: var(--color-muted);
		transition: color var(--dur) var(--ease), transform var(--dur) var(--ease);
	}
	.section-card:hover .card-icon,
	.section-card:hover .card-arrow,
	.section-card:focus-visible .card-arrow { color: var(--color-accent); }
	.section-card:hover .card-arrow,
	.section-card:focus-visible .card-arrow { transform: translate(2px, -2px); }

	.card-count {
		grid-area: count;
		display: flex;
		align-items: baseline;
		gap: var(--space-2);
	}
	.card-num {
		font-size: var(--text-4xl);
		letter-spacing: var(--tracking-display);
		line-height: 0.9;
		font-variant-numeric: tabular-nums;
	}
	.card-unit { font-size: var(--text-sm); color: var(--color-muted); }

	.card-titles {
		grid-area: text;
		display: flex;
		flex-direction: column;
		gap: var(--space-1);
		min-width: 0;
	}
	.card-title {
		font-size: var(--text-md);
		font-weight: var(--weight-medium);
		letter-spacing: var(--tracking-snug);
	}
	.card-desc {
		font-size: var(--text-sm);
		line-height: var(--leading-snug);
		color: var(--color-muted);
	}

	/* ── Meta ────────────────────────────────────────────────────────────── */
	.dash-meta {
		display: flex;
		align-items: center;
		gap: var(--space-3);
		margin-top: var(--space-6);
		font-size: var(--text-xs);
		color: var(--color-muted);
	}
	.dash-meta-sep {
		width: 3px;
		height: 3px;
		border-radius: 50%;
		background: currentColor;
		opacity: 0.5;
	}

	/* Tablet: 4 → 2×2, 3 stays 3 across */
	@media (max-width: 960px) {
		.sections { grid-template-columns: repeat(min(var(--cols, 4), 2), minmax(0, 1fr)); }
		.sections:has(> :nth-child(3):last-child) { grid-template-columns: repeat(3, minmax(0, 1fr)); }
	}

	/* Phone: lead stacks, sections become compact horizontal rows */
	@media (max-width: 640px) {
		.lead {
			grid-template-columns: 1fr;
			align-items: start;
			border-radius: var(--radius) var(--radius) 0 0;
		}
		.lead-side {
			flex-direction: row;
			align-items: center;
			justify-content: space-between;
			flex-wrap: wrap;
		}
		.lead-num { font-size: var(--text-3xl); }
		.lead-actions { justify-content: flex-start; }

		.sections,
		.sections:has(> :nth-child(3):last-child) {
			grid-template-columns: 1fr;
			border-radius: 0 0 var(--radius) var(--radius);
		}
		.section-card {
			grid-template-columns: auto minmax(0, 1fr) auto auto;
			grid-template-areas: 'icon text count arrow';
			align-items: center;
			gap: var(--space-3);
			padding: var(--space-3) var(--space-4);
			min-height: var(--touch-target);
		}
		.card-desc { display: none; }
		.card-num { font-size: var(--text-lg); line-height: 1; }
		.card-unit { font-size: var(--text-xs); }
	}

	@media (prefers-reduced-motion: reduce) {
		.section-card:hover .card-arrow,
		.section-card:focus-visible .card-arrow { transform: none; }
	}
</style>
