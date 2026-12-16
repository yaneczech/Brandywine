import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { HELP_ARTICLES, getArticle, helpArticleForBlock, helpHref, type HelpLocale } from '../../src/lib/help/articles';
import { excerpt, fold, queryWords, searchHelp } from '../../src/lib/help/search';

const file = (relative: string) => fileURLToPath(new URL(`../../${relative}`, import.meta.url));
const src = (relative: string) => readFileSync(file(`src/${relative}`), 'utf8');
const repo = (relative: string) => readFileSync(fileURLToPath(new URL(`../../../${relative}`, import.meta.url)), 'utf8');
const ids = (q: string, locale: HelpLocale) => searchHelp(q, locale).map((r) => r.article.id);
const text = (id: string, locale: HelpLocale) => {
	const a = getArticle(id)!;
	return [a.title[locale], a.summary[locale], ...a.sections[locale].flatMap((s) => [s.heading, ...s.body])].join('\n');
};

const TASK_SLUGS = ['assets', 'colors', 'typography', 'pages', 'access', 'audit', 'backup', 'plugins', 'activity'];

describe('help articles', () => {
	it('keeps the six original guides and adds the task guides with unique ids', () => {
		expect(HELP_ARTICLES.map((a) => a.id)).toEqual([
			'first-manual', 'blocks', 'usage-examples', 'publishing', 'markdown', 'mcp', ...TASK_SLUGS,
		]);
		expect(new Set(HELP_ARTICLES.map((a) => a.id)).size).toBe(HELP_ARTICLES.length);
	});

	it('has non-empty English and Czech text for every article', () => {
		for (const a of HELP_ARTICLES) {
			for (const l of ['en', 'cs'] as const) {
				expect(a.title[l].trim(), `${a.id} title ${l}`).not.toBe('');
				expect(a.summary[l].trim()).not.toBe('');
				expect(a.keywords[l].length, `${a.id} keywords ${l}`).toBeGreaterThan(0);
				expect(a.sections[l].length).toBeGreaterThan(0);
				for (const s of a.sections[l]) expect(s.body.join('').trim()).not.toBe('');
			}
			expect(a.sections.en.length).toBe(a.sections.cs.length);
		}
	});

	it('uses unique section headings per article (the page keys sections by heading)', () => {
		for (const a of HELP_ARTICLES) {
			for (const l of ['en', 'cs'] as const) {
				const headings = a.sections[l].map((s) => s.heading);
				expect(new Set(headings).size, `${a.id} ${l}`).toBe(headings.length);
			}
		}
	});

	it('builds stable direct links and resolves them, including the task slugs', () => {
		expect(helpHref()).toBe('/admin/help');
		expect(helpHref('publishing')).toBe('/admin/help/publishing');
		for (const slug of TASK_SLUGS) {
			expect(helpHref(slug)).toBe(`/admin/help/${slug}`);
			expect(getArticle(slug)?.id).toBe(slug);
		}
		expect(getArticle('mcp')?.id).toBe('mcp');
		expect(getArticle('nope')).toBeUndefined();
	});

	it('maps block types to a guide that exists', () => {
		expect(helpArticleForBlock('do_dont')).toBe('usage-examples');
		expect(helpArticleForBlock('logo_spec')).toBe('usage-examples');
		expect(helpArticleForBlock('rich_text')).toBe('blocks');
		expect(helpArticleForBlock('some_plugin_block')).toBe('blocks');
		expect(helpArticleForBlock(undefined)).toBe('blocks');
		for (const t of ['do_dont', 'x', null]) expect(getArticle(helpArticleForBlock(t))).toBeDefined();
	});

	it('refers to other guides by their real titles', () => {
		for (const l of ['en', 'cs'] as const) {
			expect(text('first-manual', l)).toContain(getArticle('publishing')!.title[l]);
			expect(text('markdown', l)).toContain(getArticle('typography')!.title[l]);
			expect(text('markdown', l)).toContain(getArticle('access')!.title[l]);
		}
	});
});

describe('first manual and publishing agree', () => {
	it('tells the author that readers see releases once one exists, in both languages', () => {
		for (const l of ['en', 'cs'] as const) {
			const first = text('first-manual', l);
			expect(first).toMatch(l === 'en' ? /Releases/ : /Vydání/);
			expect(first).toMatch(l === 'en' ? /Draft preview/ : /Náhled konceptu/);
			// the old claim that every saved edit reaches readers on the next load is gone
			expect(first).not.toMatch(/Edits you save are what readers see on the next load/);
			expect(first).not.toMatch(/Uložené změny uvidí čtenář při dalším načtení\./);
		}
	});

	it('uses the real editor label and the screen where access is set', () => {
		const en = JSON.parse(src('messages/en.json')) as Record<string, string>;
		const cs = JSON.parse(src('messages/cs.json')) as Record<string, string>;
		expect(text('first-manual', 'en')).toContain(`"${en.editor_view_in_manual}"`);
		expect(text('first-manual', 'cs')).toContain(`„${cs.editor_view_in_manual}“`);
		expect(text('publishing', 'en')).toContain(`Brand Settings (Access)`);
		expect(en.admin_brand).toBe('Brand Settings');
		expect(cs.admin_brand).toBe('Nastavení značky');
		expect(text('publishing', 'cs')).toContain('Nastavení značky (Přístup)');
	});
});

describe('help content matches the source', () => {
	const en = JSON.parse(src('messages/en.json')) as Record<string, string>;
	const cs = JSON.parse(src('messages/cs.json')) as Record<string, string>;

	it('names screens and controls with the labels the app shows', () => {
		const expectLabel = (id: string, key: string, l: HelpLocale, dict: Record<string, string>) =>
			expect(text(id, l), `${id} ${l} ${key}`).toContain(dict[key]);
		for (const [id, keys] of Object.entries({
			assets: ['assets_upload', 'assets_detail_convert'],
			colors: ['colors_add', 'colors_export'],
			typography: ['typo_add_font'],
			pages: ['manual_add_page', 'editor_page_settings', 'editor_insert_block', 'editor_move_up', 'editor_move_down'],
			access: ['users_add', 'brand_access_email_whitelist', 'brand_access_token'],
			audit: ['audit_title', 'audit_errors', 'audit_warnings', 'audit_tips', 'audit_recheck'],
			plugins: ['plugins_upload'],
		} as Record<string, string[]>)) {
			for (const key of keys) {
				expect(en[key], key).toBeTruthy();
				expect(cs[key], key).toBeTruthy();
				// Czech UI labels are inflected in running text only where noted; compare the stem
				expect(text(id, 'en').toLowerCase(), `${id} en ${key}`).toContain(en[key].toLowerCase().replace(/ \(\.zip\)$/, ''));
				expect(text(id, 'cs').toLowerCase(), `${id} cs ${key}`).toContain(cs[key].toLowerCase().replace(/ \(\.zip\)$/, ''));
			}
		}
		expectLabel('access', 'brand_access', 'cs', cs);
	});

	it('limits screens to administrators exactly where the module registry does', () => {
		for (const mod of ['brand', 'users', 'settings', 'plugins']) {
			expect(src(`lib/modules/${mod}/index.ts`), mod).toMatch(/minRole: 'admin'/);
		}
		for (const mod of ['assets', 'colors', 'typography', 'manual']) {
			expect(src(`lib/modules/${mod}/index.ts`), mod).not.toMatch(/minRole/);
		}
		expect(src('routes/admin/users/+page.server.ts')).toMatch(/role !== 'admin'/);
	});

	it('describes the access modes and share links as implemented', () => {
		const access = src('lib/server/manual-access.ts');
		expect(access).toMatch(/startsWith\('\*@'\)/); // *@domain entries
		expect(access).toMatch(/mode === 'token'\) return shareLinkValid/);
		expect(access).toMatch(/isMaintainer/);
		expect(src('routes/admin/brand/ShareLinksPanel.svelte')).toMatch(/DAY_OPTIONS = \[1, 7, 30, 90, 365\]/);
		expect(text('access', 'en')).toContain('(1, 7, 30, 90 or 365 days)');
		expect(text('access', 'cs')).toContain('(1, 7, 30, 90 nebo 365 dní)');
		expect(en.users_magic_duration).toBe('15 minutes');
		expect(en.users_password_min).toContain('8');
		expect(text('access', 'en')).toMatch(/15 minutes/);
		expect(text('access', 'en')).toMatch(/at least 8 characters/);
	});

	it('lists the MCP tools and limits the server really has', () => {
		const mcp = src('routes/api/mcp/+server.ts');
		for (const tool of ['list_pages', 'get_page', 'search', 'get_colors', 'get_typography', 'get_full_manual']) {
			expect(mcp).toContain(`name: '${tool}'`);
			expect(text('mcp', 'en')).toContain(tool);
		}
		expect(mcp).toMatch(/SEARCH_MAX = 20/);
		expect(mcp).toMatch(/\|\| 5\)/);
		expect(src('lib/server/manual-export.ts')).toMatch(/ASSET_LIST_LIMIT = 100/);
		expect(mcp).toMatch(/Manual access required/);
		expect(mcp).toMatch(/export const GET[\s\S]*405/);
		expect(text('mcp', 'en')).toMatch(/POST only/);
	});

	it('points to machine-readable routes that exist', () => {
		for (const route of ['llms.txt', 'api/manual/export.md', 'api/brand/tokens.json', 'api/mcp']) {
			expect(existsSync(file(`src/routes/${route}/+server.ts`)), route).toBe(true);
		}
		expect(text('markdown', 'en')).toContain('/llms.txt');
		expect(text('markdown', 'en')).toContain('/api/brand/tokens.json');
	});

	it('lists the colour export formats the route serves', () => {
		const route = src('routes/api/export/colors/[format]/+server.ts');
		for (const format of ['css', 'scss', 'json', 'gpl', 'ase']) expect(route).toContain(`case '${format}'`);
		expect(route).toMatch(/if \(!locals\.user\) error\(401/);
		expect(text('colors', 'en')).toMatch(/signed-in account/);
	});

	it('uses the processing labels of the asset screen', () => {
		const page = src('routes/admin/assets/+page.svelte');
		for (const status of ['Waiting', 'Processing', 'Ready', 'Failed']) {
			expect(page).toContain(`'${status}'`);
			expect(text('assets', 'en')).toContain(status);
		}
		for (const status of ['Čeká', 'Zpracovává se', 'Připraveno', 'Chyba']) expect(text('assets', 'cs')).toContain(status);
		expect(page).toMatch(/STALLED_AFTER_MS = 10 \* 60_000/);
		expect(text('assets', 'en')).toMatch(/ten minutes/);
		expect(page).toContain("'Retry failed'");
		expect(en.assets_upload_confirm_one).toBeTruthy();
		expect(repo('docs/INSTALL.md')).toMatch(/up to \*\*200 MiB\*\*/);
		expect(text('assets', 'en')).toContain('200 MiB');
	});

	it('quotes only backup commands and defaults documented in INSTALL.md', () => {
		const install = repo('docs/INSTALL.md');
		const commands = new Set<string>();
		for (const l of ['en', 'cs'] as const) {
			for (const m of text('backup', l).matchAll(/\.\/brandywine ([a-z]+)/g)) commands.add(m[1]);
		}
		expect([...commands].sort()).toEqual(['backup', 'doctor', 'logs', 'restore', 'update']);
		for (const c of commands) expect(install).toContain(`./brandywine ${c}`);
		expect(install).toMatch(/BACKUP_INTERVAL_HOURS` \| `24`/);
		expect(install).toMatch(/BACKUP_RETENTION_DAYS` \| `14`/);
		expect(install).toContain('Nothing was changed.');
		expect(install).toContain('SHA256SUMS');
		expect(text('backup', 'en')).toMatch(/every 24 hours, kept 14 days/);
		expect(text('backup', 'cs')).toMatch(/každých 24 hodin, uchování 14 dní/);
		for (const f of ['database.dump', 'uploads.tar.gz', 'plugins.tar.gz', 'manifest.txt', 'SHA256SUMS']) {
			expect(text('backup', 'en')).toContain(f);
		}
	});

	it('matches the runtime plugin documentation', () => {
		const doc = repo('docs/extending/runtime-plugins.md');
		expect(doc).toContain('PLUGIN_INSTALLS=disabled');
		expect(text('plugins', 'en')).toContain('PLUGIN_INSTALLS=disabled');
		expect(doc).toContain('# Runtime plugins');
		expect(text('plugins', 'en')).toContain('docs/extending/runtime-plugins.md');
		expect(en.plugins_installed).toContain('Enable it in the list');
		expect(text('plugins', 'en')).toContain('installed switched off');
	});

	it('names Typofix settings and the review panel as implemented', () => {
		const settings = src('lib/components/admin/TypofixSettings.svelte');
		const check = src('lib/components/admin/TypofixCheck.svelte');
		for (const label of ['Follow manual language', 'Choose rule set manually', 'Turn checking off', 'Save typography', 'Typography rules (Typofix)']) {
			expect(settings).toContain(label);
			expect(text('typography', 'en')).toContain(label.replace(' (Typofix)', ''));
		}
		for (const label of ['Podle jazyka manuálu', 'Vybrat sadu ručně', 'Vypnout kontrolu', 'Uložit typografii']) {
			expect(settings).toContain(label);
			expect(text('typography', 'cs')).toContain(label);
		}
		expect(check).toContain("button: 'Typography'");
		expect(check).toContain("apply: 'Apply selected'");
		expect(src('routes/admin/typography/+page.svelte')).toContain('<TypofixSettings />');
	});
});

describe('Typofix credit', () => {
	const url = 'https://www.umprum.cz/en/web/about-umprum/science-and-research/research-projects/european-typographic-proofreader';

	it('credits the project, the international team and its main researchers with the UMPRUM source', () => {
		for (const l of ['en', 'cs'] as const) {
			const t = text('typography', l);
			expect(getArticle('typography')?.sections[l].flatMap((section) => section.links ?? []).map((link) => link.href)).toContain(url);
			expect(t).toContain('UMPRUM');
			expect(t).toContain('Typofix');
			expect(t).toMatch(/international team|mezinárodního týmu/);
		}
		expect(text('typography', 'en')).toContain('Filip Blažek');
		expect(text('typography', 'en')).toContain('Radek Sidun');
		expect(text('typography', 'cs')).toContain('Filipa Blažka');
		expect(text('typography', 'cs')).toContain('Radka Siduna');
	});

	it('states the data release and licence the app really ships', () => {
		const readme = src('lib/server/typofix/README.md');
		expect(readme).toContain('release **2.0.0**');
		expect(readme).toContain('CC BY 4.0');
		expect(text('typography', 'en')).toMatch(/2\.0\.0 under CC BY 4\.0/);
		expect(text('typography', 'cs')).toMatch(/2\.0\.0 pod licencí CC BY 4\.0/);
	});
});

describe('help search', () => {
	it('folds Czech accents and case', () => {
		expect(fold('Ochranná ZÓNA')).toBe('ochranna zona');
	});

	it('finds guides by the spec queries, Czech with and without accents', () => {
		expect(ids('logo', 'cs')[0]).toBe('usage-examples');
		expect(ids('ochranna zona', 'cs')).toContain('usage-examples');
		expect(ids('ochranná zóna', 'cs')).toEqual(ids('ochranna zona', 'cs'));
		expect(ids('jak publikovat', 'cs')[0]).toBe('publishing');
		expect(ids('publish', 'en')[0]).toBe('publishing');
	});

	it('searches body text, not only titles', () => {
		expect(ids('stretch', 'en')).toEqual(['usage-examples']);
		expect(ids('list_pages', 'en')).toContain('mcp');
	});

	it('ranks title hits above body hits', () => {
		expect(ids('markdown', 'en')[0]).toBe('markdown');
	});

	it('returns every guide for an empty query and none for nonsense', () => {
		expect(ids('  ', 'en')).toHaveLength(HELP_ARTICLES.length);
		expect(ids('zzzzqx', 'cs')).toEqual([]);
		expect(ids('zzzzqx', 'en')).toEqual([]);
	});

	it('does not match Czech text from the English index', () => {
		expect(ids('stazeni', 'en')).toEqual([]);
		expect(ids('stazeni', 'cs').length).toBeGreaterThan(0);
	});

	it('finds every task guide by its plain task name in both languages', () => {
		const english: Record<string, string> = {
			assets: 'upload files', colors: 'contrast', typography: 'typofix', pages: 'hide page',
			access: 'share link', audit: 'manual check', backup: 'restore', plugins: 'plugin zip',
		};
		const czech: Record<string, string> = {
			assets: 'nahrát soubory', colors: 'kontrast', typography: 'typofix', pages: 'skrýt stránku',
			access: 'sdílený odkaz', audit: 'kontrola manuálu', backup: 'obnova', plugins: 'plugin zip',
		};
		for (const [slug, q] of Object.entries(english)) expect(ids(q, 'en'), `en ${q}`).toContain(slug);
		for (const [slug, q] of Object.entries(czech)) expect(ids(q, 'cs'), `cs ${q}`).toContain(slug);
	});

	describe('natural task questions', () => {
		it('drops question filler but keeps content words', () => {
			expect(queryWords('How do I back up the manual?', 'en')).toEqual(['back', 'up', 'manual']);
			expect(queryWords('Jak se zálohuje manuál', 'cs')).toEqual(['zalohuje', 'manual']);
			// a query that is only filler still searches instead of becoming empty
			expect(queryWords('how to', 'en')).toEqual(['how', 'to']);
			// filler lists are per language: Czech "jak" is a real word to the English index
			expect(queryWords('jak plugin', 'en')).toEqual(['jak', 'plugin']);
		});

		it('finds the guide from English questions', () => {
			expect(ids('how do I back up the database', 'en')[0]).toBe('backup');
			expect(ids('how do I invite a user', 'en')[0]).toBe('access');
			expect(ids('where do I upload a dark logo variant', 'en')[0]).toBe('assets');
			expect(ids('how can I check color contrast', 'en')[0]).toBe('colors');
			expect(ids('how do I review typofix suggestions', 'en')[0]).toBe('typography');
		});

		it('finds the guide from Czech questions, with and without diacritics', () => {
			expect(ids('jak zálohovat data', 'cs')[0]).toBe('backup');
			expect(ids('jak zalohovat data', 'cs')).toEqual(ids('jak zálohovat data', 'cs'));
			expect(ids('jak zalohovat data', 'cs')[0]).toBe('backup');
			expect(ids('jak obnovit zálohu', 'cs')[0]).toBe('backup');
			expect(ids('jak přidat uživatele', 'cs')[0]).toBe('access');
			expect(ids('kde nahraju tmavé logo', 'cs')).toContain('assets');
			expect(ids('jak ověřit kontrast barev', 'cs')[0]).toBe('colors');
			expect(ids('jak se nastavuje typofix', 'cs')[0]).toBe('typography');
		});

		it('matches Czech word endings by stem only in Czech', () => {
			expect(ids('publikovat', 'cs')).toContain('publishing');
			expect(ids('zálohovat', 'cs')).toContain('backup');
			expect(ids('pluginů', 'cs')).toContain('plugins');
			// English words match as typed: no accidental stemming
			expect(ids('backuping', 'en')).toEqual([]);
			expect(ids('zalohovat', 'en')).toEqual([]);
		});

		it('keeps results precise: a query with one unrelated word finds nothing', () => {
			expect(ids('how do I back up zzzzqx', 'en')).toEqual([]);
			expect(ids('jak zálohovat zzzzqx', 'cs')).toEqual([]);
		});

		it('builds an excerpt around the content word, not the filler', () => {
			const backup = getArticle('backup')!;
			expect(excerpt(backup, 'how do I back up', 'en').toLowerCase()).toContain('back');
			expect(excerpt(backup, 'jak zálohovat', 'cs').toLowerCase()).toContain('záloh');
			expect(excerpt(backup, 'zzzzqx', 'en')).toBe(backup.summary.en);
		});
	});
});

describe('help wiring', () => {
	it('admin layout has a stable help link that opens a new tab only in the editor', () => {
		const layout = src('routes/admin/+layout.svelte');
		expect(layout).toMatch(/href="\/admin\/help"/);
		expect(layout).toMatch(/target=\{inEditor \? '_blank' : undefined\}/);
		expect(layout).toMatch(/Nápověda/);
	});

	it('editor links to help open in a new tab so unsaved edits stay', () => {
		const picker = src('routes/admin/manual/[pageId]/+page.svelte');
		for (const href of ['/admin/help/blocks', '/admin/help/first-manual']) {
			expect(picker).toMatch(new RegExp(`href="${href.replace(/\//g, '\\/')}" target="_blank" rel="noopener"`));
		}
		const block = src('routes/admin/manual/[pageId]/BlockPrimaryEditor.svelte');
		expect(block).toMatch(/helpHref\(helpArticleForBlock\(block\.type\)\)\}\s+target="_blank" rel="noopener"/);
	});

	it('article route answers 404 for unknown slugs', () => {
		expect(src('routes/admin/help/[slug]/+page.ts')).toMatch(/error\(404/);
	});

	it('keeps help local: no network calls, beacons or analytics in help code', () => {
		const files = ['lib/help/articles.ts', 'lib/help/search.ts', 'routes/admin/help/+page.svelte', 'routes/admin/help/[slug]/+page.svelte', 'routes/admin/help/[slug]/+page.ts'];
		for (const f of files) {
			expect(src(f), f).not.toMatch(/\bfetch\(|sendBeacon|XMLHttpRequest|analytics|gtag\(|plausible/i);
		}
	});
});
