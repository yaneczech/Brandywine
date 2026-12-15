/**
 * Typofix: variant choice per manual language, ECMAScript compatibility of the
 * shipped Czech and English sets, suggestions that never touch code, URLs or
 * brand exceptions, confirm-only application, and one "Typography rules"
 * section shared by MCP get_typography, get_full_manual and the export.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const ctx = vi.hoisted(() => ({
	env: { SESSION_SECRET: 'typofix-test-session-secret-0123456789ab' } as Record<string, string>,
	settings: null as Record<string, unknown> | null,
}));

vi.mock('$env/dynamic/private', () => ({ env: ctx.env }));
vi.mock('$server/auth', () => ({ verifyPassword: async () => false }));
vi.mock('$db', async () => {
	const { getTableName } = await import('drizzle-orm');
	return {
		db: {
			select: () => ({
				from: (table: Parameters<typeof getTableName>[0]) => {
					const rows = getTableName(table) === 'brand_settings' ? (ctx.settings ? [ctx.settings] : []) : [];
					const builder = {
						where: () => builder,
						orderBy: () => builder,
						then: (ok: (v: unknown[]) => unknown, fail?: (e: unknown) => unknown) => Promise.resolve(rows).then(ok, fail),
					};
					return builder;
				},
			}),
		},
	};
});

import { readFileSync } from 'node:fs';
import {
	buildVariableTable, candidatesFor, compileRule, expandReplacement, loadCatalog, typofixLanguageOptions, resolveTypofix, suggestForHtml, suggestForText,
	typofixMarkdown, TYPOFIX_SOURCE,
} from '../../src/lib/server/typofix';
import { applySuggestions, describeInvisibles, normalizeSettings, splitHtml } from '../../src/lib/typofix/shared';
import { POST } from '../../src/routes/api/mcp/+server';

const CS_ACADEMIC = { cs: { mode: 'manual', variant: 'cs-CZ-x-01', disabledRules: [], exceptions: [] } };

describe('variant per manual language', () => {
	it('ships both Czech and both English sets', async () => {
		const types = (await loadCatalog()).map((c) => c.type);
		expect(types).toEqual(expect.arrayContaining(['cs-CZ-x-01', 'cs-CZ-x-02', 'en-US', 'en-GB']));
	});

	it('starts with the first set when the language is ambiguous', async () => {
		for (const [lang, first] of [['cs', 'cs-CZ-x-01'], ['en', 'en-GB']]) {
			const c = await resolveTypofix(lang, {});
			expect(c.status).toBe('active');
			expect(c.candidates.length).toBe(2);
			expect(c.variant?.type).toBe(first);
			expect(c.rules.length).toBeGreaterThan(0);
		}
	});

	it('resolves a region code directly and keeps each language independent', async () => {
		const stored = { cs: { mode: 'auto', variant: 'cs-CZ-x-02' }, en: { mode: 'auto', variant: 'en-US' } };
		expect((await resolveTypofix('en-GB', {})).variant?.type).toBe('en-GB');
		expect((await resolveTypofix('cs', stored)).variant?.type).toBe('cs-CZ-x-02');
		expect((await resolveTypofix('en', stored)).variant?.type).toBe('en-US');
		// Switching the manual language back returns the stored choice
		expect((await resolveTypofix('cs', stored)).status).toBe('active');
	});

	it('explains unsupported languages and off, without binding rules', async () => {
		const ja = await resolveTypofix('ja', {});
		expect(ja.status).toBe('unsupported');
		const off = await resolveTypofix('cs', { cs: { mode: 'off', variant: 'cs-CZ-x-01' } });
		expect(off.status).toBe('off');
		expect(off.variant?.type).toBe('cs-CZ-x-01'); // remembered for later
		expect(off.rules).toEqual([]);
		expect(typofixMarkdown(off)).toContain('switched off');
		expect(typofixMarkdown(off)).not.toContain('### Rule');
	});

	it('drops invalid stored settings', () => {
		expect(normalizeSettings({ cs: { mode: 'manual' }, 'bad lang': { mode: 'auto' }, en: { mode: 'off', disabledRules: [1, -2, 'x'] } }))
			.toEqual({ en: { mode: 'off', variant: null, disabledRules: [1], exceptions: [] } });
	});
});

describe('ECMAScript compatibility', () => {
	// The only rules allowed to stay unavailable are those whose upstream ECMAScript form carries an
	// escaped placeholder (`@\{QL1\}`), which can never resolve. Anything else must compile.
	it.each(['cs-CZ-x-01', 'cs-CZ-x-02', 'en-US', 'en-GB'])('%s: every rule compiles except upstream-defective ones', async (variant) => {
		const lang = variant.slice(0, 2);
		const c = await resolveTypofix(lang, { [lang]: { mode: 'manual', variant } });
		expect(c.status).toBe('active');
		const unexpected = c.incompatible.filter((r) => !r.error?.startsWith('Upstream ECMAScript pattern'));
		expect(unexpected.map((r) => `${r.id}: ${r.error}`)).toEqual([]);
		expect(c.rules.length).toBeGreaterThan(10);
	});
});

// ── Variable resolution ──────────────────────────────────────────────────────
const DATA = new URL('../../src/lib/server/typofix/data/json/', import.meta.url);
const readJson = (path: string) => JSON.parse(readFileSync(new URL(path, DATA), 'utf8'));
type SharedVar = { code: string; values: { ecma?: string[] } };
type RawFile = { variables?: Parameters<typeof buildVariableTable>[1]; rules: { id: number; resolved: { ecma: { search: string } } }[] };

const rawRule = (search: string, replace = '') => ({
	id: 1, order: 1, name: 'test', description: '', resolved: { ecma: { search, replace, flags: 'gv' } },
});
const table = (shared: Record<string, string[]>, local?: Parameters<typeof buildVariableTable>[1]) =>
	buildVariableTable(new Map(Object.entries(shared)), local);

describe('variable resolution', () => {
	it('uses a rule set\'s own extend values and upstream default, not an empty shared list', () => {
		const t = table({ InitSpace: [] }, [{ code: 'InitSpace', extend: { ecma: ['\\u{00A0}'] }, preference: { defaultValue: { ecma: '\\u{00A0}' } } }]);
		const rule = compileRule(rawRule('a\\.\\p{Zs}?(?=b)', '.@{InitSpace}'), t);
		expect(rule.error).toBeNull();
		expect(rule.replace).toBe('. ');
		expect(compileRule(rawRule('x@{InitSpace}y'), t).regex?.test('x y')).toBe(true);
	});

	it('treats values as regex fragments and expands nested variables', () => {
		const t = table({ Kr: ['[Kk]r\\.?'], LB: ['(?<![\\p{L}\\p{M}\\p{N}])'], Word: ['@{LB}ab'] });
		expect('kr.'.match(compileRule(rawRule('@{Kr}'), t).regex!)?.[0]).toBe('kr.');
		const nested = compileRule(rawRule('@{Word}'), t);
		expect(nested.error).toBeNull();
		expect('ab'.match(nested.regex!)).not.toBeNull();
		expect('xab'.match(nested.regex!)).toBeNull();
	});

	it('does not invent a default: no value, or several values without a default, stay unavailable', () => {
		const t = table({ Empty: [], Many: ['\\u{00A0}', '\\u{202F}'] });
		expect(compileRule(rawRule('a@{Empty}'), t)).toMatchObject({ regex: null, error: expect.stringContaining('Empty: no values defined') });
		expect(compileRule(rawRule('a', '.@{Empty}'), t).regex).toBeNull();
		expect(compileRule(rawRule('a', '.@{Many}'), t).error).toContain('Many: several values and no default');
		expect(compileRule(rawRule('a@{Many}'), t).error).toBeNull(); // matching may accept every listed form
		expect(compileRule(rawRule('a@{Nope}'), t).error).toContain('Nope: unknown variable');
	});

	it('decodes \\u{…} / \\x{…} in replacements and keeps a produced $ literal', () => {
		const t = table({});
		expect(compileRule(rawRule('\\u{2011}', '\\u{002D}'), t).replace).toBe('-');
		expect(compileRule(rawRule('a', '\\x{00A0}'), t).replace).toBe(' ');
		const dollar = compileRule(rawRule('a', '\\u{0024}1'), t);
		const m = [...'a'.matchAll(dollar.regex!)][0];
		expect(expandReplacement(dollar.replace, m, 'a')).toBe('$1');
	});

	it('rejects an escaped, unresolvable placeholder instead of matching its characters', () => {
		const rule = compileRule(rawRule('[^@\\{QL1\\}]+'), table({ QL1: ['„'] }));
		expect(rule.regex).toBeNull();
		expect(rule.error).toContain('escaped, unresolvable placeholder');
	});

	it('resolves InitSpace for Czech academic rule 28 (the former abbSpace/InitSpace failure)', async () => {
		const c = await resolveTypofix('cs', CS_ACADEMIC);
		const rule = c.rules.find((r) => r.id === 28);
		expect(rule?.replace).toBe('. ');
		expect(c.incompatible.map((r) => r.error).join('\n')).not.toMatch(/InitSpace|abbSpace/);
	});
});

describe('all shipped rule sets', () => {
	it('offers one content language per base language in Localization', async () => {
		const catalog = await loadCatalog();
		const available = await typofixLanguageOptions();
		expect(available.map(({ code }) => code).sort()).toEqual([...new Set(catalog.map(({ language }) => language))].sort());
		expect(available.filter(({ code }) => code === 'cs')).toHaveLength(1);
		expect(available.map(({ code }) => code)).toContain('ga');
	});

	it('matches future language sets by the requested script and region', () => {
		const shared = { language: 'sr', region: 'RS', privateuse: '', title: 'Serbian', localName: 'Srpski' };
		const latin = { ...shared, type: 'sr-Latn-RS', script: 'Latn' };
		const cyrillic = { ...shared, type: 'sr-Cyrl-RS', script: 'Cyrl' };
		expect(candidatesFor('sr-Latn-RS', [latin, cyrillic])).toEqual([latin]);
		expect(candidatesFor('sr-Cyrl-RS', [latin, cyrillic])).toEqual([cyrillic]);
		expect(candidatesFor('sr', [latin, cyrillic])).toEqual([latin, cyrillic]);
		expect(candidatesFor('../rules', [latin, cyrillic])).toEqual([]);
	});

	it('every unavailable rule has a stated reason that the raw data confirms', { timeout: 20_000 }, async () => {
		const catalog = await loadCatalog();
		expect(catalog.length).toBeGreaterThanOrEqual(26);
		const shared = new Map((readJson('supplemental/variables.json').supplemental.variables as SharedVar[]).map((v) => [v.code, v.values.ecma ?? []]));
		for (const id of catalog) {
			const c = await resolveTypofix(id.language, { [id.language]: { mode: 'manual', variant: id.type } });
			expect(c.status, id.type).toBe('active');
			const file = readJson(`main/${id.type}/rules.json`).main[id.type] as RawFile;
			const vars = buildVariableTable(shared, file.variables);
			for (const r of c.incompatible) {
				const where = `${id.type} #${r.id}`;
				expect(r.error, where).toBeTruthy();
				if (r.error!.startsWith('Upstream ECMAScript pattern')) {
					expect(file.rules.find((x) => x.id === r.id)!.resolved.ecma.search, where).toContain('@\\{');
				} else if (r.error!.startsWith('Unresolved variable')) {
					for (const m of r.error!.matchAll(/(\w+): (no values defined|several values|unknown variable)/g)) {
						const entry = vars.get(m[1]);
						if (m[2] === 'unknown variable') expect(entry, `${where} ${m[1]}`).toBeUndefined();
						else if (m[2] === 'no values defined') expect(entry?.values.length, `${where} ${m[1]}`).toBe(0);
						else expect(entry && entry.values.length > 1 && entry.preferred === null, `${where} ${m[1]}`).toBe(true);
					}
				}
				// anything else is the JavaScript engine's own refusal; its message is kept as the reason
			}
		}
	});
});

describe('suggestions', () => {
	it('suggests the Typofix fix and changes nothing by itself', async () => {
		const c = await resolveTypofix('cs', CS_ACADEMIC);
		const text = 'Ahoj !';
		const list = suggestForText(text, c);
		expect(list).toContainEqual(expect.objectContaining({ ruleId: 66, start: 4, end: 6, before: ' !', after: '!' }));
		expect(text).toBe('Ahoj !');
	});

	it('leaves inline code and brand exceptions alone', { timeout: 15_000 }, async () => {
		const base = await resolveTypofix('cs', CS_ACADEMIC);
		const withException = await resolveTypofix('cs', { cs: { ...CS_ACADEMIC.cs, exceptions: ['Yahoo !'] } });
		const hits = (text: string, c = base) => suggestForText(text, c).filter((s) => s.ruleId === 66);
		expect(hits('Spusť `echo !`')).toEqual([]);
		expect(hits('Yahoo !', withException)).toEqual([]);
		expect(hits('Yahoo !')).toHaveLength(1);
	});

	it('respects rules switched off by the brand', async () => {
		const c = await resolveTypofix('cs', { cs: { ...CS_ACADEMIC.cs, disabledRules: [66] } });
		expect(suggestForText('Ahoj !', c).some((s) => s.ruleId === 66)).toBe(false);
		expect(c.disabled.map((r) => r.id)).toContain(66);
		expect(typofixMarkdown(c)).toMatch(/Switched off by the brand[^]*#66 /);
	});

	it('works on editor HTML without touching tags, links or code; rejecting keeps the original', async () => {
		const c = await resolveTypofix('cs', CS_ACADEMIC);
		const html = '<p>Ahoj !<a href="https://example.cz/?a= !">odkaz</a><code>x !</code></p>';
		const list = suggestForHtml(html, c);
		const parts = splitHtml(html);
		expect(list.every((s) => parts[s.part].kind === 'text' && parts[s.part].checkable)).toBe(true);
		expect(applySuggestions(html, [])).toBe(html);
		const fixed = applySuggestions(html, list.filter((s) => s.ruleId === 66));
		expect(fixed).toBe('<p>Ahoj!<a href="https://example.cz/?a= !">odkaz</a><code>x !</code></p>');
	});

	it('skips stale suggestions after the text changed', async () => {
		const c = await resolveTypofix('cs', CS_ACADEMIC);
		const list = suggestForHtml('<p>Ahoj !</p>', c);
		expect(applySuggestions('<p>Nazdar</p>', list)).toBe('<p>Nazdar</p>');
	});
});

describe('Markdown for AI agents', () => {
	it('lists status, source, licence and readable rules', async () => {
		const c = await resolveTypofix('cs', CS_ACADEMIC);
		const md = typofixMarkdown(c);
		expect(md).toContain('## Typography rules (Typografická pravidla)');
		expect(md).toContain('cs-CZ-x-01');
		expect(md).toContain(`Typofix ${TYPOFIX_SOURCE.version}`);
		expect(md).toContain('CC BY 4.0');
		expect(md).toContain('### Rule 66 — ');
		expect(md).toContain('- Example: `Ahoj ! ⏎ Příteli , kde jsi ?` → `Ahoj! ⏎ Příteli, kde jsi?`');
	});

	it('never offers an unavailable rule as binding', async () => {
		const c = await resolveTypofix('cs', CS_ACADEMIC);
		const md = typofixMarkdown(c);
		expect(c.incompatible.map((r) => r.id)).toContain(77); // escaped placeholder in the upstream ECMAScript form
		expect(md).toMatch(/Not available in this installation[^]*#77 /);
		expect(md).not.toContain('### Rule 77 —');	});

	it('names invisible characters by code point', () => {
		expect(describeInvisibles('5 kg')).toBe('5[U+00A0 NO-BREAK SPACE]kg');
	});
});

describe('MCP', () => {
	const call = (name: string, settings: Record<string, unknown>) => {
		ctx.settings = settings;
		const url = new URL('http://localhost/api/mcp');
		return Promise.resolve(POST({
			request: new Request(url, { method: 'POST', body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: {} } }) }),
			url, locals: { user: null }, cookies: { get: () => undefined },
		} as unknown as Parameters<typeof POST>[0]));
	};
	const textOf = async (res: Response) => ((await res.json()) as { result: { content: { text: string }[] } }).result.content[0].text;
	const section = (md: string) => md.slice(md.indexOf('## Typography rules'));
	const publicCs = { id: 1, name: 'Acme', accessMode: 'public', defaultLanguage: 'cs', typofix: CS_ACADEMIC };

	beforeEach(() => { ctx.settings = null; });

	it('get_typography keeps the typeface fallback and adds the same section as get_full_manual', async () => {
		const typo = await textOf(await call('get_typography', publicCs));
		const full = await textOf(await call('get_full_manual', publicCs));
		expect(typo.startsWith('No typefaces defined.')).toBe(true);
		expect(section(typo)).toContain('### Rule 66');
		expect(section(full).trim()).toBe(section(typo).trim());
	});

	it('states the status when checking is off', async () => {
		const typo = await textOf(await call('get_typography', { ...publicCs, typofix: { cs: { mode: 'off' } } }));
		expect(typo).toContain('switched off by the brand');
		expect(typo).not.toContain('### Rule');
	});

	it('denies protected manuals before reading rules', async () => {
		const res = await call('get_typography', { ...publicCs, accessMode: 'password', accessPassword: '$2b$10$fakehashfakehashfakehashfakehashfakehashfakehashfake' });
		expect(res.status).toBe(403);
	});

	it('describes the rules in tools/list', async () => {
		ctx.settings = publicCs;
		const url = new URL('http://localhost/api/mcp');
		const res = await POST({
			request: new Request(url, { method: 'POST', body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }) }),
			url, locals: { user: null }, cookies: { get: () => undefined },
		} as unknown as Parameters<typeof POST>[0]);
		const tools = ((await res.json()) as { result: { tools: { name: string; description: string }[] } }).result.tools;
		expect(tools.find((t) => t.name === 'get_typography')?.description).toContain('Typography rules');
		expect(tools.find((t) => t.name === 'get_full_manual')?.description).toContain('Typography rules');
	});
});
