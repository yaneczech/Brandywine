/**
 * The typofix_rules block: reader view without runtime patterns, language /
 * variant / disabled rules / exceptions respected, a compact export entry that
 * does not repeat the rules, source credit checked against the vendored
 * metadata, and loading only for pages that place the block.
 */
import { describe, expect, it, vi } from 'vitest';

vi.mock('$env/dynamic/private', () => ({ env: { SESSION_SECRET: 'typofix-block-test-secret-0123456789ab' } }));
vi.mock('$server/auth', () => ({ verifyPassword: async () => false }));
vi.mock('$db', () => ({ db: {} }));

import { readFileSync } from 'node:fs';
import {
	resolveLanguages, resolveTypofix, typofixBlockMarkdown, typofixMarkdown, typofixRulesView, typofixViewForBlocks, TYPOFIX_BLOCK_TYPE, TYPOFIX_SOURCE,
} from '../../src/lib/server/typofix';
import { blockMarkdown, manualMarkdown, type ManualSnapshot } from '../../src/lib/server/manual-export';
import { getBlockDefinition, isLandingBlockVisible } from '../../src/lib/blocks';
import { blockLanguages, viewLocale } from '../../src/lib/typofix/view';

const CS = { cs: { mode: 'manual', variant: 'cs-CZ-x-01', disabledRules: [66], exceptions: ['Yahoo !'] } };
const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');

function snapshot(typofix: ManualSnapshot['typofix'], blocks: unknown[] = []): ManualSnapshot {
	return {
		brandName: 'Acme', origin: 'https://brand.example.com',
		pages: [{ id: 'p1', parentId: null, title: 'Writing', slug: 'writing', isLanding: false, enabled: true, description: '', sortOrder: 0 }],
		blocks, colors: [], palettes: [], fonts: [], styles: [], assets: [], typofix,
	} as unknown as ManualSnapshot;
}
const placed = (config = {}) => ({ id: 'b1', pageId: 'p1', type: TYPOFIX_BLOCK_TYPE, config, anchor: null, enabled: true, sortOrder: 0 });

describe('typofix_rules block registration', () => {
	it('is a built-in block that renders without its own config and has en + cs labels', () => {
		const def = getBlockDefinition(TYPOFIX_BLOCK_TYPE)!;
		expect(def).toBeDefined();
		expect(def.rendersWithoutConfig).toBe(true);
		expect(def.shell).not.toBe(false); // normal heading / introduction shell
		expect(def.label?.en && def.label?.cs).toBeTruthy();
		expect(isLandingBlockVisible({ type: TYPOFIX_BLOCK_TYPE, enabled: true, config: {} })).toBe(true);
	});
	it('does not replace the manual typographic rules block', () => {
		expect(getBlockDefinition('typo_rules')).toBeDefined();
	});
});

describe('reader view', () => {
	it('follows language, chosen variant, disabled rules and exceptions', async () => {
		const view = typofixRulesView(await resolveTypofix('cs', CS));
		expect(view.status).toBe('active');
		expect(view.language).toBe('cs');
		expect(view.mode).toBe('manual');
		expect(view.variant?.type).toBe('cs-CZ-x-01');
		expect(view.exceptions).toEqual(['Yahoo !']);
		expect(view.disabled.map((r) => r.id)).toContain(66);
		expect(view.rules.map((r) => r.id)).not.toContain(66);
		expect(view.rules.length).toBeGreaterThan(0);
	});

	it('shows no binding rules or exceptions when ambiguous, unsupported or off', async () => {
		const ambiguous = typofixRulesView(await resolveTypofix('cs', {}));
		expect(ambiguous.status).toBe('needs_variant');
		expect(ambiguous.candidates.length).toBe(2);
		const unsupported = typofixRulesView(await resolveTypofix('ja', { ja: { mode: 'auto', exceptions: ['X'] } }));
		const off = typofixRulesView(await resolveTypofix('cs', { cs: { mode: 'off', variant: 'cs-CZ-x-01', exceptions: ['X'] } }));
		for (const v of [ambiguous, unsupported, off]) {
			expect(v.rules).toEqual([]);
			expect(v.exceptions).toEqual([]);
		}
		expect(off.status).toBe('off');
	});

	it('uses the manual language, not another one', async () => {
		const en = typofixRulesView(await resolveTypofix('en-GB', {}));
		expect(en.variant?.type).toBe('en-GB');
		expect(viewLocale('cs-CZ')).toBe('cs');
		expect(viewLocale('en-GB')).toBe('en');
		expect(viewLocale('de')).toBe('en');
	});

	it('exposes no runtime patterns, templates or error text', async () => {
		const ctx = await resolveTypofix('cs', CS);
		expect(ctx.incompatible.length).toBeGreaterThan(0); // cs-CZ-x-01 has rules that cannot run
		const view = typofixRulesView(ctx);
		const json = JSON.stringify(view);
		for (const rule of [...ctx.rules, ...ctx.incompatible]) {
			if (rule.error) expect(json).not.toContain(rule.error);
		}
		const keys = new Set<string>();
		const walk = (v: unknown) => {
			if (Array.isArray(v)) v.forEach(walk);
			else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) { keys.add(k); walk(x); }
		};
		walk(view);
		for (const forbidden of ['regex', 'replace', 'search', 'error', 'resolved', 'flags']) expect(keys.has(forbidden)).toBe(false);
		expect(view.unavailable.length).toBe(ctx.incompatible.length);
		expect(JSON.parse(json)).toEqual(view); // plain, serialisable data
	});
});

describe('source credit and licence', () => {
	const readme = read('../../src/lib/server/typofix/README.md');
	const licence = read('../../src/lib/server/typofix/data/LICENSE');

	it('matches the vendored metadata', () => {
		expect(readme).toContain(`release **${TYPOFIX_SOURCE.version}**`);
		expect(readme).toContain(`](${TYPOFIX_SOURCE.url})`);
		expect(readme).toContain(`[CC BY 4.0](${TYPOFIX_SOURCE.licenseUrl})`);
		expect(licence.trimStart()).toMatch(/^Attribution 4\.0 International/);
		// README states whether the data files were changed; the credit must say the same
		expect(readme).toContain('Modifications: none to the data files');
		expect(TYPOFIX_SOURCE.dataModified).toBe(false);
	});

	it('names no author or holder that the data does not record', () => {
		const file = JSON.parse(read('../../src/lib/server/typofix/data/json/main/cs-CZ-x-01/rules.json')) as Record<string, unknown>;
		for (const key of ['author', 'authors', 'copyright', 'license', 'licence', 'creator']) expect(file).not.toHaveProperty(key);
		expect(Object.keys(TYPOFIX_SOURCE)).not.toEqual(expect.arrayContaining(['author', 'copyright']));
	});

	it('is carried by the view with a linked licence', async () => {
		const { source } = typofixRulesView(await resolveTypofix('cs', CS));
		expect(source).toEqual({
			name: 'Typofix', version: TYPOFIX_SOURCE.version, url: TYPOFIX_SOURCE.url,
			license: 'CC BY 4.0', licenseUrl: 'https://creativecommons.org/licenses/by/4.0/', dataModified: false,
		});
	});

	it('shows the block Render markup with credit, linked licence and the local modifications', () => {
		const render = read('../../src/lib/blocks/typofix_rules/Render.svelte');
		expect(render).toContain('href={views[0].source.licenseUrl}');
		expect(render).toContain('href={views[0].source.url}');
		expect(render).toContain('t.adaptation');
		expect(render).toMatch(/cs: \{[^]*Zdrojové soubory přebíráme beze změny/); // Czech wording present inline
	});
});

describe('export', () => {
	it('represents a placed block compactly, without repeating the rules', async () => {
		const ctx = await resolveTypofix('cs', CS);
		const snap = snapshot(ctx, [placed()]);
		const md = blockMarkdown(snap.blocks[0], snap);
		expect(md).toBe(typofixBlockMarkdown(ctx));
		expect(md).toContain('cs-CZ-x-01');
		expect(md).toContain(`Typofix ${TYPOFIX_SOURCE.version}`);
		expect(md).toContain(TYPOFIX_SOURCE.licenseUrl);
		expect(md).toContain('"Typography rules" section');
		expect(md).not.toContain('Rule 1 —');
		expect(md.length).toBeLessThan(typofixMarkdown(ctx).length / 4);
	});

	it('keeps the manual-level section with or without a placed block, exactly once', async () => {
		const ctx = await resolveTypofix('cs', CS);
		const without = manualMarkdown(snapshot(ctx));
		const withBlock = manualMarkdown(snapshot(ctx, [placed({ heading: 'Typesetting' })]));
		const section = (md: string) => md.split('## Typography rules').length - 1;
		expect(section(without)).toBe(1);
		expect(section(withBlock)).toBe(1);
		expect(withBlock).toContain('### Typesetting');
		expect(withBlock).toContain(typofixBlockMarkdown(ctx));
	});

	it('states why nothing is binding when the language has no rule set', async () => {
		const ctx = await resolveTypofix('ja', {});
		expect(typofixBlockMarkdown(ctx)).toContain('no Typofix rule set exists');
	});
});

describe('loading', () => {
	it('reads nothing unless a typofix_rules block is on the page', async () => {
		const settings = { get defaultLanguage(): string { throw new Error('settings must not be read'); }, typofix: {} };
		expect(await typofixViewForBlocks([{ type: 'rich_text' }], settings)).toBeNull();
	});

	it('resolves from the given settings row: frozen Typofix settings, live language', async () => {
		const view = (await typofixViewForBlocks([{ id: 'b1', type: TYPOFIX_BLOCK_TYPE }], { defaultLanguage: 'cs', typofix: CS }))?.b1[0];
		expect(view?.variant?.type).toBe('cs-CZ-x-01');
		// The same release row with another language falls back to that language's own settings (none stored here)
		const other = (await typofixViewForBlocks([{ id: 'b1', type: TYPOFIX_BLOCK_TYPE }], { defaultLanguage: 'en', typofix: CS }))?.b1[0];
		expect(other?.language).toBe('en');
		expect(other?.exceptions).toEqual([]);
		expect(other?.status).toBe('needs_variant');
	});

	it('falls back to English with no settings row', async () => {
		const view = (await typofixViewForBlocks([{ id: 'b1', type: TYPOFIX_BLOCK_TYPE }], null))?.b1[0];
		expect(view?.language).toBe('en');
	});
});

describe('language selection', () => {
	const SETTINGS = {
		defaultLanguage: 'cs',
		typofix: {
			...CS,
			en: { mode: 'manual', variant: 'en-GB', disabledRules: [], exceptions: ['iPhone'] },
			ja: { mode: 'auto', exceptions: ['X'] },
		},
	};
	const block = (id: string, languages?: unknown) => ({ id, type: TYPOFIX_BLOCK_TYPE, config: languages === undefined ? {} : { languages } });

	it('normalises the stored selection', () => {
		expect(blockLanguages({})).toEqual([]);
		expect(blockLanguages(null)).toEqual([]);
		expect(blockLanguages({ languages: 'cs' })).toEqual([]);
		expect(blockLanguages({ languages: ['en', 'en', 'x y', 5, 'cs', '../etc'] })).toEqual(['en', 'cs']);
		expect(blockLanguages({ languages: Array.from({ length: 60 }, (_, i) => `a${String.fromCharCode(97 + (i % 26))}${String.fromCharCode(97 + Math.floor(i / 26))}`) }).length).toBe(60);
	});

	it('shows only the manual language when nothing is selected', async () => {
		const views = await typofixViewForBlocks([block('a'), block('b', [])], SETTINGS);
		expect(views?.a.map((v) => v.language)).toEqual(['cs']);
		expect(views?.b.map((v) => v.language)).toEqual(['cs']);
		expect(views?.a[0].variant?.type).toBe('cs-CZ-x-01');
	});

	it('shows exactly the selected languages with their own variant, status and exceptions', async () => {
		const views = await typofixViewForBlocks([block('a', ['en', 'ja', 'cs'])], SETTINGS);
		const [en, ja, cs] = views!.a;
		expect([en.language, ja.language, cs.language]).toEqual(['en', 'ja', 'cs']);
		expect(en.status).toBe('active');
		expect(en.variant?.type).toBe('en-GB');
		expect(en.exceptions).toEqual(['iPhone']);
		expect(ja.status).toBe('unsupported');
		expect(ja.exceptions).toEqual([]);
		expect(ja.rules).toEqual([]);
		expect(cs.disabled.map((r) => r.id)).toContain(66);
		expect(cs.exceptions).toEqual(['Yahoo !']);
	});

	it('does not add the manual language to an explicit selection', async () => {
		const views = await typofixViewForBlocks([block('a', ['en'])], SETTINGS);
		expect(views?.a.map((v) => v.language)).toEqual(['en']);
	});

	it('is independent of the admin interface language and follows frozen settings', async () => {
		const frozen = { defaultLanguage: 'cs', typofix: { en: { mode: 'off', variant: 'en-GB' } } };
		const [en] = (await typofixViewForBlocks([block('a', ['en'])], frozen))!.a;
		expect(en.status).toBe('off');
		expect(viewLocale(en.language)).toBe('en');
		const render = read('../../src/lib/blocks/typofix_rules/Render.svelte');
		expect(render).not.toContain('getLocale');
		expect(render).toContain('viewLocale(view.language)');
	});

	it('resolves a language once even when several blocks select it', async () => {
		const views = await typofixViewForBlocks([block('a', ['en']), block('b', ['en', 'cs'])], SETTINGS);
		expect(views?.a[0]).toEqual(views?.b[0]);
	});

	it('loads nothing for a page without the block, whatever the settings say', async () => {
		expect(await typofixViewForBlocks([{ id: 'x', type: 'rich_text', config: { languages: ['en'] } }], SETTINGS)).toBeNull();
	});
});

describe('language selection in the export', () => {
	const settings = { defaultLanguage: 'cs', typofix: { ...CS, en: { mode: 'manual', variant: 'en-GB', disabledRules: [], exceptions: [] } } };

	it('is unchanged without a selection', async () => {
		const ctx = await resolveTypofix('cs', CS);
		expect(typofixBlockMarkdown(ctx, [])).toBe(typofixBlockMarkdown(ctx));
		expect(typofixBlockMarkdown(ctx, undefined, {})).toBe(typofixBlockMarkdown(ctx));
	});

	it('summarises selected languages and does not claim full rules for the others', async () => {
		const contexts = await resolveLanguages(['cs', 'en'], settings);
		const md = typofixBlockMarkdown(contexts.get('cs')!, ['cs', 'en'], { en: contexts.get('en')! });
		expect(md).toContain('- cs: cs-CZ-x-01');
		expect(md).toContain('- en: en-GB');
		expect(md).toContain('full rule list for the manual language cs');
		expect(md).toContain('full rules of en are not part of this export');
		expect(md).not.toContain('Rule 1 —');
	});

	it('says the full section covers only the manual language when it is not selected', async () => {
		const contexts = await resolveLanguages(['cs', 'en'], settings);
		const md = typofixBlockMarkdown(contexts.get('cs')!, ['en'], { en: contexts.get('en')! });
		expect(md).toContain('not part of this export');
		expect(md).toContain('describe only the manual language cs');
		expect(md).not.toContain('The full rule list for the manual language');
	});

	it('flags a selected language that was not resolved', async () => {
		const ctx = await resolveTypofix('cs', CS);
		expect(typofixBlockMarkdown(ctx, ['de'], {})).toContain('- de: not resolved for this export');
	});

	it('passes the block selection through the export', async () => {
		const contexts = await resolveLanguages(['cs', 'en'], settings);
		const snap = { ...snapshot(contexts.get('cs'), [placed({ languages: ['en'] })]), typofixLanguages: { en: contexts.get('en')! } };
		const md = blockMarkdown(snap.blocks[0], snap);
		expect(md).toContain('- en: en-GB');
		expect(md).toContain('describe only the manual language cs');
	});
});

describe('block and Typography strings', () => {
	const editor = read('../../src/lib/blocks/typofix_rules/Editor.svelte');
	const typography = read('../../src/lib/components/admin/TypofixSettings.svelte');
	const keys = (source: string, locale: 'en' | 'cs', next: 'cs' | 'as const') => {
		const start = source.indexOf(`${locale}: {`);
		const end = source.indexOf(next === 'cs' ? 'cs: {' : '} as const', start + 1);
		return [...source.slice(source.indexOf('\n', start), end).matchAll(/^\s*([a-zA-Z]+):/gm)].map((m) => m[1]).sort();
	};

	it('editor has the same keys in English and Czech', () => {
		const en = keys(editor, 'en', 'cs');
		const cs = keys(editor, 'cs', 'as const');
		expect(en.length).toBeGreaterThan(5);
		expect(cs).toEqual(en);
		expect(editor).toContain('Languages to show');
		expect(editor).toContain('Zobrazené jazyky');
	});

	it('Typography labels the additional languages in both languages', () => {
		expect(typography).toContain("otherLanguages: 'Další jazyky Typofixu'");
		expect(typography).toContain("otherLanguages: 'Other Typofix languages'");
	});

	it('Typography API lists catalogue languages and loads no extra rule set for the list', () => {
		const api = read('../../src/routes/api/typofix/+server.ts');
		expect(api).toContain('languageOptions');
		expect(api).toContain("get('options') === '1'");
	});
});
