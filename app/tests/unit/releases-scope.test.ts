/**
 * K7 without a database: which requests read the release, who previews the
 * draft, what the notice says, which settings stay live, and that the pieces
 * are wired (hook, storage guard, help article, admin module).
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
	RELEASE_VIEW_COOKIE, isReleaseReadPath, releaseBannerHtml, releaseViewFor, safeViewReturn
} from '../../src/lib/server/releases/scope';
import { LIVE_BRAND_COLUMNS, RELEASE_TABLES } from '../../src/lib/server/releases/snapshot';
import { getArticle } from '../../src/lib/help/articles';
import { adminModules, adminNav, moduleForPath } from '../../src/lib/modules';

const src = (relative: string) => readFileSync(fileURLToPath(new URL(`../../${relative}`, import.meta.url)), 'utf8');

describe('which requests read the release', () => {
	it('covers manual pages, uploads, llms.txt, Markdown, tokens, exports, downloads and MCP', () => {
		for (const path of [
			'/', '/colors', '/colors/__data.json', '/uploads/2026-01-01/a.svg', '/llms.txt',
			'/api/manual/export.md', '/api/brand/tokens.json', '/api/export/colors/css',
			'/api/assets/abc/download', '/api/manual/blocks/b1/logo-pack', '/api/manual/blocks/b1/font-pack'
		]) expect(isReleaseReadPath(path, 'GET'), path).toBe(true);
		expect(isReleaseReadPath('/api/mcp', 'POST')).toBe(true);
		expect(isReleaseReadPath('/api/mcp', 'GET')).toBe(true);
	});

	it('leaves the editor API, admin, assets of the app and every write on the draft', () => {
		for (const path of ['/admin', '/admin/releases', '/_app/immutable/x.js', '/plugin-assets/p/a.js', '/api/manual/pages', '/api/assets', '/api/settings'])
			expect(isReleaseReadPath(path, 'GET'), path).toBe(false);
		for (const method of ['POST', 'PATCH', 'PUT', 'DELETE']) {
			expect(isReleaseReadPath('/colors', method), method).toBe(false);
			expect(isReleaseReadPath('/api/manual/blocks/b1', method)).toBe(false);
		}
	});
});

describe('draft preview and published view', () => {
	it('shows maintainers the draft unless they chose the published view', () => {
		expect(releaseViewFor({ role: 'admin' }, undefined)).toBe('draft');
		expect(releaseViewFor({ role: 'editor' }, 'draft')).toBe('draft');
		expect(releaseViewFor({ role: 'editor' }, 'published')).toBe('published');
		expect(releaseViewFor({ role: 'admin' }, 'garbage')).toBe('draft');
	});

	it('always shows members and visitors the release, whatever the cookie says', () => {
		for (const user of [null, undefined, { role: 'member' }, { role: 'viewer' }]) {
			expect(releaseViewFor(user, 'draft')).toBe('published');
			expect(releaseViewFor(user, undefined)).toBe('published');
		}
		expect(RELEASE_VIEW_COOKIE).toBe('bw_release_view');
	});

	it('returns only to same-origin paths and never into the switch', () => {
		const origin = 'https://brand.example';
		expect(safeViewReturn('https://brand.example/colors?x=1#a', origin)).toBe('/colors?x=1#a');
		expect(safeViewReturn('https://evil.example/', origin)).toBe('/');
		expect(safeViewReturn('//evil.example/', origin)).toBe('/');
		expect(safeViewReturn('https://brand.example/admin/releases/view?mode=draft', origin)).toBe('/');
		expect(safeViewReturn(null, origin)).toBe('/');
	});

	it('names the draft and the release readers see, in English and Czech', () => {
		const en = releaseBannerHtml('en', 'draft', 4);
		expect(en).toContain('Draft preview');
		expect(en).toContain('Readers see release #4.');
		expect(en).toContain('mode=published');
		const cs = releaseBannerHtml('cs', 'draft', 4);
		expect(cs).toContain('Náhled konceptu');
		expect(cs).toContain('Čtenáři vidí vydání č. 4.');
		const published = releaseBannerHtml('en', 'published', 4);
		expect(published).toContain('Release #4');
		expect(published).toContain('mode=draft');
		expect(releaseBannerHtml('en', 'draft', 4.9 as number)).toContain('#4.');
	});
});

describe('what a release contains', () => {
	it('freezes content, typography, Typofix settings and files, and keeps access live', () => {
		for (const t of ['manual_pages', 'manual_blocks', 'colors', 'color_palettes', 'color_gradients', 'typography_fonts', 'typography_font_files', 'typography_styles', 'assets', 'asset_versions', 'folders'])
			expect(RELEASE_TABLES, t).toContain(t);
		for (const t of ['users', 'sessions', 'share_links', 'permissions', 'asset_jobs', 'releases'])
			expect(RELEASE_TABLES as readonly string[], t).not.toContain(t);
		for (const c of ['access_mode', 'access_password', 'email_whitelist']) expect(LIVE_BRAND_COLUMNS as readonly string[]).toContain(c);
		// Typofix settings, locale rules and fonts chosen for the manual are part of the release
		for (const c of ['typofix', 'locale_rules', 'logo_path', 'logo_dark_path', 'manual_heading_font_id'])
			expect(LIVE_BRAND_COLUMNS as readonly string[], c).not.toContain(c);
	});
});

describe('K7 wiring', () => {
	it('hooks switch manual reads to the release and add the notice for maintainers', () => {
		const hooks = src('src/hooks.server.ts');
		expect(hooks).toMatch(/withContentSchema\(current\.schemaName/);
		expect(hooks).toMatch(/isReleaseReadPath\(pathname, event\.request\.method\)/);
		// The activity log runs after authentication, before the release switch
		expect(hooks).toMatch(/sequence\(pluginsHandle, languageHandle, authHandle, auditHandle, releaseHandle\)/);
		// session lookup and access settings must stay outside the release scope
		expect(hooks.indexOf('authHandle, auditHandle, releaseHandle')).toBeGreaterThan(-1);
	});

	it('file deletion consults the releases', () => {
		const storage = src('src/lib/server/storage.ts');
		expect(storage).toMatch(/pathsHeldByReleases/);
		expect(src('src/lib/server/releases/files.ts')).toMatch(/typography_font_files/);
	});

	it('publish and rollback are administrator-only and guarded against stale reviews', () => {
		const page = src('src/routes/admin/releases/+page.server.ts');
		expect(page).toMatch(/role !== 'admin'/);
		expect(page).toMatch(/publishRelease\(actor, String\(form\.get\('note'\) \?\? ''\), expected\)/);
		expect(page).toMatch(/rollbackRelease\(actor, target, String\(form\.get\('note'\) \?\? ''\), expected\)/);
		expect(src('src/lib/server/releases/index.ts')).toMatch(/throw new ReleaseError\('stale'\)/);
	});

	it('the releases module is visible to editors, and its path maps to it', () => {
		expect(adminModules.map((m) => m.id)).toContain('releases');
		const hrefs = (role: string) => adminNav(role).flatMap((g) => g.items.map((i) => i.href));
		expect(hrefs('editor')).toContain('/admin/releases');
		expect(hrefs('admin')).toContain('/admin/releases');
		expect(hrefs('member')).not.toContain('/admin/releases');
		expect(moduleForPath('/admin/releases/view')?.id).toBe('releases');
	});

	it('the publishing article describes the real behavior in both languages', () => {
		const article = getArticle('publishing')!;
		for (const locale of ['en', 'cs'] as const) {
			const text = article.sections[locale].map((s) => `${s.heading} ${s.body.join(' ')}`).join(' ');
			expect(text, locale).not.toMatch(/no separate publish step|není samostatný krok publikace/);
		}
		const en = article.sections.en.map((s) => s.body.join(' ')).join(' ');
		expect(en).toMatch(/Only an administrator publishes/);
		expect(en).toMatch(/rollback adds a new entry/i);
		expect(en).toMatch(/not part of a release/);
		const cs = article.sections.cs.map((s) => s.body.join(' ')).join(' ');
		expect(cs).toMatch(/Vydává jen správce/);
		expect(cs).toMatch(/Návrat přidá nový záznam/);
	});
});
