/**
 * Which requests read the published release, and what maintainers see about it.
 * Pure helpers shared by hooks.server.ts, the release routes and their tests.
 */

/** Maintainers set this to `published` to see exactly what readers see. */
export const RELEASE_VIEW_COOKIE = 'bw_release_view';

export type ReleaseView = 'draft' | 'published';

/**
 * Read-only API endpoints that serve manual content to readers: MCP, exports,
 * tokens, Markdown and downloads. Everything else under /api is the editor's
 * API and keeps working on the draft.
 */
const PUBLIC_API_READS: RegExp[] = [
	/^\/api\/mcp\/?$/,
	/^\/api\/export\//,
	/^\/api\/brand\//,
	/^\/api\/manual\/export\.md\/?$/,
	/^\/api\/assets\/[^/]+\/download\/?$/,
	/^\/api\/manual\/blocks\/[^/]+\/(?:logo|font)-pack\/?$/
];

function under(pathname: string, prefix: string): boolean {
	return pathname === prefix || pathname.startsWith(`${prefix}/`);
}

/**
 * Whether a request reads manual content and therefore uses the published
 * release: manual pages (and their __data.json), /uploads, llms.txt, the
 * language redirects and the public API reads above. MCP is JSON-RPC over
 * POST; every other non-GET request is a write and stays on `public`.
 */
export function isReleaseReadPath(pathname: string, method: string): boolean {
	const verb = method.toUpperCase();
	const read = verb === 'GET' || verb === 'HEAD';
	if (/^\/api\/mcp\/?$/.test(pathname)) return read || verb === 'POST';
	if (!read) return false;
	if (under(pathname, '/admin')) return false;
	if (pathname.startsWith('/_app/') || under(pathname, '/plugin-assets')) return false;
	if (under(pathname, '/api')) return PUBLIC_API_READS.some((re) => re.test(pathname));
	return true;
}

/**
 * Editors and admins preview the draft unless they switched to the published
 * view; members and visitors always read the release.
 */
export function releaseViewFor(user: { role: string } | null | undefined, cookie: string | undefined): ReleaseView {
	const maintainer = user?.role === 'admin' || user?.role === 'editor';
	if (!maintainer) return 'published';
	return cookie === 'published' ? 'published' : 'draft';
}

/** Same-origin path to return to after switching the view; never back into the switch itself. */
export function safeViewReturn(candidate: string | null | undefined, origin: string): string {
	if (!candidate) return '/';
	let url: URL;
	try {
		url = new URL(candidate, origin);
	} catch {
		return '/';
	}
	if (url.origin !== origin || url.pathname.startsWith('/admin/releases/view')) return '/';
	return `${url.pathname}${url.search}${url.hash}`;
}

type BannerLang = 'en' | 'cs';

const BANNER_TEXT = {
	en: {
		draft: 'Draft preview',
		draftDetail: (n: number) => `Readers see release #${n}.`,
		published: (n: number) => `Release #${n}`,
		publishedDetail: 'You see what readers see.',
		showPublished: 'Show published',
		showDraft: 'Show draft',
		releases: 'Releases'
	},
	cs: {
		draft: 'Náhled konceptu',
		draftDetail: (n: number) => `Čtenáři vidí vydání č. ${n}.`,
		published: (n: number) => `Vydání č. ${n}`,
		publishedDetail: 'Vidíte totéž co čtenáři.',
		showPublished: 'Zobrazit vydané',
		showDraft: 'Zobrazit koncept',
		releases: 'Vydání'
	}
} as const;

/**
 * Small fixed notice injected into manual pages for maintainers, so the
 * preview can never be mistaken for the published manual. Rendered outside
 * the Svelte root, so hydration and client navigation leave it alone; the
 * switch link returns to the current page through the Referer header.
 */
export function releaseBannerHtml(lang: string | undefined, view: ReleaseView, releaseId: number): string {
	const t = BANNER_TEXT[(lang === 'cs' ? 'cs' : 'en') as BannerLang];
	const id = Math.trunc(releaseId);
	const title = view === 'draft' ? t.draft : t.published(id);
	const detail = view === 'draft' ? t.draftDetail(id) : t.publishedDetail;
	const switchHref = `/admin/releases/view?mode=${view === 'draft' ? 'published' : 'draft'}`;
	const switchLabel = view === 'draft' ? t.showPublished : t.showDraft;
	const accent = view === 'draft' ? '#b45309' : '#15803d';
	const link = 'color:inherit;text-decoration:underline;text-underline-offset:2px;';
	return `<aside data-release-banner="${view}" role="status" style="position:fixed;left:12px;bottom:12px;z-index:2147483000;display:flex;flex-wrap:wrap;align-items:center;gap:4px 12px;max-width:calc(100vw - 24px);padding:8px 12px;border-left:3px solid ${accent};border-radius:6px;background:#111;color:#fff;font:13px/1.4 system-ui,sans-serif;box-shadow:0 4px 16px rgba(0,0,0,.25)">`
		+ `<strong>${title}</strong><span>${detail}</span>`
		+ `<a href="${switchHref}" data-sveltekit-reload style="${link}">${switchLabel}</a>`
		+ `<a href="/admin/releases" data-sveltekit-reload style="${link}">${t.releases}</a>`
		+ `</aside>`;
}
