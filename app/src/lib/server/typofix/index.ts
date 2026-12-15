/**
 * Typofix — language-specific typographic rules for the manual.
 *
 * Data: local, versioned copy of Typofix data (see ./README.md, licence in
 * ./data/LICENSE). Rules are used only through their pre-resolved ECMAScript
 * form; `@{Name}` variables still left in it are resolved from
 * supplemental/variables.json plus the rule set's own `variables` (`extend`
 * values, `preference.defaultValue` for replacements). A variable with no
 * value anywhere, or an ambiguous one, makes the rule unavailable with the
 * reason recorded; nothing is defaulted here. Rule files load lazily per variant.
 *
 * One source for everything: the editor suggestions, the admin screen, MCP
 * get_typography / get_full_manual and the Markdown export all go through
 * `loadTypofixContext` + `typofixMarkdown` / `suggestForHtml`.
 * Nothing here edits content: suggestions are applied only by the editor after
 * the user confirms them.
 */
import { typofixRuleCopy } from '$lib/typofix/czech-rule-copy';
import {
	describeInvisibles, languageSetting, splitHtml,
	isLanguageCode, type TypofixLanguageSetting, type TypofixMode, type TypofixSuggestion,
} from '$lib/typofix/shared';
import { TYPOFIX_APPS, TYPOFIX_PROJECT, blockLanguages, readerRules, type TypofixBlockViews, type TypofixRulesView, type TypofixViewVariant } from '$lib/typofix/view';

/**
 * Credit for the vendored data. Every value is recorded in ./README.md and
 * ./data/LICENSE (tests compare them). The data files name no author or
 * copyright holder. UMPRUM separately credits the project leads.
 */
export const TYPOFIX_SOURCE = {
	name: 'Typofix',
	version: '2.0.0',
	url: 'https://github.com/Typofix-org/typofix-data',
	license: 'CC BY 4.0',
	licenseUrl: 'https://creativecommons.org/licenses/by/4.0/',
	/** The data files are copied as released (README: "Modifications: none to the data files"). */
	dataModified: false,
	modifications: 'Rule data unchanged. Brandywine uses the ECMAScript form, resolves @{…} variables from shared and per-set values and defaults, and applies brand exceptions and switched-off rules on top.',
} as const;

export type TypofixIdentity = {
	type: string; language: string; script?: string; region: string; privateuse: string; title: string; localName: string;
};

type RawRule = {
	id: number; order: number; name: string; description: string; category?: string[];
	resolved?: { ecma?: { search: string; replace: string; flags?: string } };
	unresolved?: string[]; caseInsensitive?: boolean; alertOnly?: boolean; automatic?: boolean; manual?: boolean;
	examples?: { before: string; after: string }[];
};
/** Per-rule-set addition to a shared variable: more accepted forms and/or the upstream default for replacements. */
type VariableDef = { code: string; extend?: { ecma?: string[] }; preference?: { defaultValue?: { ecma?: string } } };
type RulesFile = { main: Record<string, { identity: TypofixIdentity; rules: RawRule[]; variables?: VariableDef[] }> };
type LanguagesFile = { supplemental: { languages: TypofixIdentity[] } };
type VariablesFile = { supplemental: { variables: { code: string; values: { ecma?: string[] } }[] } };

export type TypofixRule = {
	id: number;
	order: number;
	name: string;
	description: string;
	category: string[];
	alertOnly: boolean;
	automatic: boolean;
	examples: { before: string; after: string }[];
	regex: RegExp | null;
	replace: string;
	/** Why the rule cannot run here (ECMAScript incompatibility, unknown variable). */
	error: string | null;
};

export type TypofixVariant = { identity: TypofixIdentity; rules: TypofixRule[] };

export type TypofixStatus = 'active' | 'off' | 'needs_variant' | 'unsupported' | 'unavailable';

export type TypofixContext = {
	language: string;
	mode: TypofixMode;
	status: TypofixStatus;
	setting: TypofixLanguageSetting;
	/** Variant in use (or remembered for later when off). */
	variant: TypofixIdentity | null;
	/** Variants matching the manual language — more than one means the user chooses. */
	candidates: TypofixIdentity[];
	/** Rules that apply (status active only), sorted by Typofix order. */
	rules: TypofixRule[];
	/** Rules the brand switched off. */
	disabled: TypofixRule[];
	/** Rules that cannot run in this runtime; never offered as binding. */
	incompatible: TypofixRule[];
};

// Lazy imports: each variant is its own chunk, nothing is read until needed.
const RULE_FILES = import.meta.glob<RulesFile>('./data/json/main/*/rules.json', { import: 'default' });
const SUPPLEMENTAL = import.meta.glob<unknown>('./data/json/supplemental/*.json', { import: 'default' });

const variantPath = (code: string) => `./data/json/main/${code}/rules.json`;

let catalogPromise: Promise<TypofixIdentity[]> | null = null;
let variablesPromise: Promise<Map<string, string[]>> | null = null;
const variantCache = new Map<string, Promise<TypofixVariant | null>>();

/** All variants shipped with the local data copy. */
export function loadCatalog(): Promise<TypofixIdentity[]> {
	catalogPromise ??= (async () => {
		const loader = SUPPLEMENTAL['./data/json/supplemental/languages.json'];
		const data = loader ? ((await loader()) as LanguagesFile) : null;
		return (data?.supplemental.languages ?? []).filter((l) => variantPath(l.type) in RULE_FILES);
	})().catch((err) => { catalogPromise = null; throw err; });
	return catalogPromise;
}

function loadVariables(): Promise<Map<string, string[]>> {
	variablesPromise ??= (async () => {
		const loader = SUPPLEMENTAL['./data/json/supplemental/variables.json'];
		const data = loader ? ((await loader()) as VariablesFile) : null;
		return new Map((data?.supplemental.variables ?? []).map((v) => [v.code, v.values.ecma ?? []]));
	})().catch((err) => { variablesPromise = null; throw err; });
	return variablesPromise;
}

// ── Variables ────────────────────────────────────────────────────────────────
/**
 * Effective values of one `@{Name}` variable in one rule set.
 * `values` = shared values from variables.json plus the rule set's own `extend`
 * list (ECMAScript regex fragments, used for matching). `preferred` = the
 * rule set's `preference.defaultValue`, the only upstream-defined form used when
 * a variable is written into a replacement.
 */
export type VariableValues = { values: string[]; preferred: string | null };
export type VariableTable = Map<string, VariableValues>;

export function buildVariableTable(shared: Map<string, string[]>, local: VariableDef[] = []): VariableTable {
	const table: VariableTable = new Map();
	for (const [code, values] of shared) table.set(code, { values: [...new Set(values)], preferred: null });
	for (const def of local) {
		const entry = table.get(def.code) ?? { values: [], preferred: null };
		for (const v of def.extend?.ecma ?? []) if (!entry.values.includes(v)) entry.values.push(v);
		const pref = def.preference?.defaultValue?.ecma;
		if (typeof pref === 'string') entry.preferred = pref;
		table.set(def.code, entry);
	}
	return table;
}

const VARIABLE_RE = /@\{([A-Za-z0-9_]+)\}/g;
const MAX_VARIABLE_DEPTH = 8;

/** Search side: every variable becomes a non-capturing alternation of its regex fragments; nested variables are expanded too. */
function expandSearch(source: string, table: VariableTable, problems: Set<string>, stack: string[] = []): string {
	return source.replace(VARIABLE_RE, (all, code: string) => {
		const entry = table.get(code);
		if (!entry) { problems.add(`${code}: unknown variable`); return all; }
		if (stack.includes(code) || stack.length >= MAX_VARIABLE_DEPTH) { problems.add(`${code}: circular reference`); return all; }
		if (!entry.values.length) { problems.add(`${code}: no values defined for this rule set`); return all; }
		const parts = entry.values.map((v) => expandSearch(v, table, problems, [...stack, code]));
		return `(?:${parts.join('|')})`;
	});
}

/** `\u{…}`, `\x{…}` and `\uXXXX` → the character; a produced `$` is doubled so String.replace keeps it literal. */
function decodeEscapes(text: string): string {
	return text.replace(/\\(?:[ux]\{([0-9A-Fa-f]{1,6})\}|u([0-9A-Fa-f]{4}))/g, (all, long?: string, short?: string) => {
		const cp = parseInt(long ?? short ?? '', 16);
		if (!(cp >= 0 && cp <= 0x10ffff)) return all;
		const ch = String.fromCodePoint(cp);
		return ch === '$' ? '$$' : ch;
	});
}

/** A variable written into a replacement must be one plain character sequence, never a pattern. */
const isPlainText = (value: string) => !/@\{|[\\[\]()|?*+{}^$.]/.test(value.replace(/\\(?:[ux]\{[0-9A-Fa-f]{1,6}\}|u[0-9A-Fa-f]{4})/g, ''));

/**
 * Replacement side: the rule set's own default, else the only value there is.
 * Several values without a stated default stay unresolved — nothing is guessed.
 */
function expandReplace(source: string, table: VariableTable, problems: Set<string>): string {
	let out = '';
	let last = 0;
	for (const m of source.matchAll(VARIABLE_RE)) {
		out += decodeEscapes(source.slice(last, m.index!));
		last = m.index! + m[0].length;
		const entry = table.get(m[1]);
		if (!entry) { problems.add(`${m[1]}: unknown variable`); continue; }
		const value = entry.preferred ?? (entry.values.length === 1 ? entry.values[0] : null);
		if (value === null) {
			problems.add(entry.values.length
				? `${m[1]}: several values and no default for replacements in this rule set`
				: `${m[1]}: no values defined for this rule set`);
		} else if (!isPlainText(value)) {
			problems.add(`${m[1]}: value is a pattern, not text for a replacement`);
		} else out += decodeEscapes(value);
	}
	return out + decodeEscapes(source.slice(last));
}

/** Builds the runnable rule; failures are recorded, never thrown. */
export function compileRule(raw: RawRule, variables: VariableTable): TypofixRule {
	const base = {
		id: raw.id, order: raw.order, name: raw.name, description: raw.description ?? '',
		category: raw.category ?? [], alertOnly: Boolean(raw.alertOnly), automatic: Boolean(raw.automatic),
		examples: raw.examples ?? [],
	};
	const ecma = raw.resolved?.ecma;
	if (!ecma?.search) return { ...base, regex: null, replace: '', error: 'No ECMAScript form' };
	// Upstream defect: a placeholder escaped inside the pattern (`@\{QL1\}`) can never be resolved
	// and would silently match the literal characters instead.
	if (/@\\\{/.test(ecma.search)) {
		return { ...base, regex: null, replace: '', error: 'Upstream ECMAScript pattern contains an escaped, unresolvable placeholder (@\\{…\\})' };
	}
	const problems = new Set<string>();
	const search = expandSearch(ecma.search, variables, problems);
	const replace = expandReplace(ecma.replace ?? '', variables, problems);
	if (problems.size) return { ...base, regex: null, replace, error: `Unresolved variable — ${[...problems].join('; ')}` };
	let flags = ecma.flags || 'gv';
	if (!flags.includes('g')) flags += 'g';
	if (raw.caseInsensitive && !flags.includes('i')) flags += 'i';
	try {
		return { ...base, regex: new RegExp(search, flags), replace, error: null };
	} catch (e) {
		return { ...base, regex: null, replace, error: e instanceof Error ? e.message : 'Invalid pattern' };
	}
}

export function loadVariant(code: string): Promise<TypofixVariant | null> {
	let cached = variantCache.get(code);
	if (!cached) {
		cached = (async () => {
			const loader = RULE_FILES[variantPath(code)];
			if (!loader) return null;
			const file = await loader();
			const entry = file.main?.[code];
			if (!entry) return null;
			const needsVariables = entry.rules.some((r) => /@\{/.test(`${r.resolved?.ecma?.search ?? ''}${r.resolved?.ecma?.replace ?? ''}`));
			const shared = needsVariables ? await loadVariables() : new Map<string, string[]>();
				const variables = buildVariableTable(shared, entry.variables);
			const rules = entry.rules.map((r) => compileRule(r, variables)).sort((a, b) => a.order - b.order);
			return { identity: entry.identity, rules };
		})().catch(() => { variantCache.delete(code); return null; });
		variantCache.set(code, cached);
	}
	return cached;
}

/** Variants for a manual language code: "cs" → both Czech sets, "en-GB" → en-GB only. */
/** Base languages that have a Typofix rule set. Variant selection happens separately. */
export async function typofixLanguageOptions(extra: string[] = []) {
	const catalog = await loadCatalog().catch(() => []);
	const english = new Intl.DisplayNames(['en'], { type: 'language' });
	const codes = [...new Set([...catalog.map(({ language }) => language), ...extra.filter(isLanguageCode)])];
	return codes.map((code) => ({
		code,
		name: english.of(code) ?? code,
		native: new Intl.DisplayNames([code], { type: 'language' }).of(code) ?? code,
	})).sort((a, b) => a.name.localeCompare(b.name, 'en'));
}

export function candidatesFor(language: string, catalog: TypofixIdentity[]): TypofixIdentity[] {
	if (!isLanguageCode(language)) return [];
	const { language: base, script, region } = new Intl.Locale(language);
	return catalog.filter((identity) => {
		if (identity.language !== base || (region && identity.region !== region)) return false;
		if (!script) return true;
		const setScript = identity.script || (isLanguageCode(identity.type) ? new Intl.Locale(identity.type).maximize().script : undefined);
		return setScript === script;
	});
}

/**
 * Effective rules for the given manual language, from the stored settings.
 * The admin interface language is never an input.
 */
export async function resolveTypofix(language: string, storedSettings: unknown): Promise<TypofixContext> {
	const setting = languageSetting(storedSettings, language);
	const ctx: TypofixContext = {
		language, mode: setting.mode, status: 'unsupported', setting, variant: null, candidates: [],
		rules: [], disabled: [], incompatible: [],
	};
	let catalog: TypofixIdentity[];
	try { catalog = await loadCatalog(); } catch { return { ...ctx, status: 'unavailable' }; }
	ctx.candidates = candidatesFor(language, catalog);

	let code: string | null = null;
	if (setting.mode === 'manual') code = setting.variant;
	else if (setting.variant && ctx.candidates.some((c) => c.type === setting.variant)) code = setting.variant;
	// Several sets for one language (Czech: academic x-01, traditional x-02):
	// start with the first so checking works without setup; Typography can switch it.
	else if (ctx.candidates.length) code = [...ctx.candidates].sort((a, b) => a.type.localeCompare(b.type))[0].type;

	if (code) ctx.variant = catalog.find((c) => c.type === code) ?? null;
	if (setting.mode === 'off') return { ...ctx, status: 'off' };
	if (!code) return { ...ctx, status: ctx.candidates.length > 1 ? 'needs_variant' : 'unsupported' };

	const variant = await loadVariant(code);
	if (!variant) return { ...ctx, status: 'unavailable' };
	ctx.variant = variant.identity;
	const off = new Set(setting.disabledRules);
	for (const rule of variant.rules) {
		if (off.has(rule.id)) ctx.disabled.push(rule);
		else if (!rule.regex) ctx.incompatible.push(rule);
		else ctx.rules.push(rule);
	}
	return { ...ctx, status: 'active' };
}

/** Settings row → context for the manual language (brand_settings.defaultLanguage). */
export function loadTypofixContext(settings: { defaultLanguage?: string | null; typofix?: unknown } | undefined | null) {
	return resolveTypofix(settings?.defaultLanguage || 'en', settings?.typofix ?? {});
}

// ── Suggestions ──────────────────────────────────────────────────────────────
type Range = { start: number; end: number };

const PROTECTED_PATTERNS = [
	/\b(?:https?:\/\/|ftp:\/\/|mailto:|www\.)[^\s<>"']+/gi, // URLs
	/[\p{L}\p{N}._%+-]+@[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)+/gu, // e-mail addresses
	/`[^`\n]*`/g, // inline code
];

/** Ranges never touched: URLs, e-mails, inline code and the brand exceptions. */
export function protectedRanges(text: string, exceptions: string[]): Range[] {
	const out: Range[] = [];
	for (const re of PROTECTED_PATTERNS) {
		for (const m of text.matchAll(re)) out.push({ start: m.index!, end: m.index! + m[0].length });
	}
	for (const ex of exceptions) {
		if (!ex) continue;
		for (let i = text.indexOf(ex); i !== -1; i = text.indexOf(ex, i + ex.length)) out.push({ start: i, end: i + ex.length });
	}
	return out;
}

function overlaps(a: Range, b: Range): boolean {
	if (a.start === a.end) return (a.start > b.start && a.start < b.end) || (b.start === b.end && a.start === b.start);
	if (b.start === b.end) return b.start > a.start && b.start < a.end;
	return a.start < b.end && a.end > b.start;
}

/** String.replace template expansion for a single match ($1, $<name>, $&, $$). */
export function expandReplacement(template: string, m: RegExpMatchArray, input: string): string {
	return template.replace(/\$(\$|&|`|'|\d{1,2}|<([^>]+)>)/g, (all, token: string, name?: string) => {
		if (token === '$') return '$';
		if (token === '&') return m[0];
		if (token === '`') return input.slice(0, m.index);
		if (token === "'") return input.slice(m.index! + m[0].length);
		if (name !== undefined) return m.groups?.[name] ?? '';
		const n = Number(token);
		if (n > 0 && n < m.length) return m[n] ?? '';
		if (token.length === 2 && Number(token[0]) > 0 && Number(token[0]) < m.length) return (m[Number(token[0])] ?? '') + token[1];
		return all;
	});
}

const MAX_SUGGESTIONS = 500;

/**
 * Suggestions for one plain-text string (no HTML). Earlier rules (Typofix
 * order) win when two rules touch the same characters. Nothing is changed.
 */
export function suggestForText(text: string, ctx: Pick<TypofixContext, 'status' | 'rules' | 'setting'>, part = 0): TypofixSuggestion[] {
	if (ctx.status !== 'active' || !text) return [];
	const blocked = protectedRanges(text, ctx.setting.exceptions);
	const taken: Range[] = [];
	const out: TypofixSuggestion[] = [];
	for (const rule of ctx.rules) {
		if (!rule.regex) continue;
		for (const m of text.matchAll(rule.regex)) {
			const range = { start: m.index!, end: m.index! + m[0].length };
			if (blocked.some((b) => overlaps(range, b)) || taken.some((t) => overlaps(range, t))) continue;
			const after = rule.alertOnly ? m[0] : expandReplacement(rule.replace, m, text);
			if (!rule.alertOnly && after === m[0]) continue;
			if (rule.alertOnly && range.start === range.end) continue;
			taken.push(range);
			out.push({
				id: `${part}:${range.start}:${range.end}:${rule.id}`,
				ruleId: rule.id, ruleName: rule.name, alertOnly: rule.alertOnly, part,
				start: range.start, end: range.end, before: m[0], after,
				contextBefore: text.slice(Math.max(0, range.start - 24), range.start),
				contextAfter: text.slice(range.end, range.end + 24),
			});
			if (out.length >= MAX_SUGGESTIONS) return out.sort((a, b) => a.start - b.start);
		}
	}
	return out.sort((a, b) => a.start - b.start);
}

/** Suggestions for editor HTML: only checkable text segments, never tags, attributes or code. */
export function suggestForHtml(html: string, ctx: Pick<TypofixContext, 'status' | 'rules' | 'setting'>): TypofixSuggestion[] {
	const out: TypofixSuggestion[] = [];
	splitHtml(html).forEach((part, index) => {
		if (part.kind !== 'text' || !part.checkable || out.length >= MAX_SUGGESTIONS) return;
		out.push(...suggestForText(part.text, ctx, index).slice(0, MAX_SUGGESTIONS - out.length));
	});
	return out;
}

// ── Reader view (typofix_rules block) ────────────────────────────────────────
const viewVariant = (i: TypofixIdentity): TypofixViewVariant => ({ type: i.type, title: i.title, localName: i.localName });
const ruleRef = (r: TypofixRule, ctx: TypofixContext) => ({ id: r.id, name: typofixRuleCopy(r, ctx.language, ctx.variant?.type).name });

/**
 * What a reader may see of the resolved rules. Plain data only: the compiled
 * expressions, replacement templates and runtime error text stay on the server.
 * Same context as the editor, MCP and Markdown export, so live, preview and
 * published views cannot disagree.
 */
export function typofixRulesView(ctx: TypofixContext): TypofixRulesView {
	return {
		language: ctx.language,
		status: ctx.status,
		mode: ctx.mode,
		variant: ctx.variant ? viewVariant(ctx.variant) : null,
		candidates: ctx.candidates.map(viewVariant),
		exceptions: ctx.status === 'active' ? [...ctx.setting.exceptions] : [],
		rules: ctx.rules.map((r) => ({
			id: r.id, ...typofixRuleCopy(r, ctx.language, ctx.variant?.type), category: [...r.category],
			application: r.alertOnly ? 'warning' : r.automatic ? 'automatic' : 'review',
			examples: r.examples.map(({ before, after }) => ({ before, after })),
		})),
		disabled: ctx.disabled.map((r) => ruleRef(r, ctx)),
		unavailable: ctx.incompatible.map((r) => ruleRef(r, ctx)),
		source: {
			name: TYPOFIX_SOURCE.name, version: TYPOFIX_SOURCE.version, url: TYPOFIX_SOURCE.url,
			license: TYPOFIX_SOURCE.license, licenseUrl: TYPOFIX_SOURCE.licenseUrl, dataModified: TYPOFIX_SOURCE.dataModified,
		},
	};
}

/** Block type that shows the rules to readers. */
export const TYPOFIX_BLOCK_TYPE = 'typofix_rules';

type SettingsRow = { defaultLanguage?: string | null; typofix?: unknown } | undefined | null;

/**
 * Contexts for the given languages, one per distinct code. Rule sets load lazily
 * and are cached per variant, so only languages somebody asked for are compiled.
 */
export async function resolveLanguages(languages: string[], settings: SettingsRow): Promise<Map<string, TypofixContext>> {
	const stored = settings?.typofix ?? {};
	const unique = [...new Set(languages)];
	const contexts = await Promise.all(unique.map((language) => resolveTypofix(language, stored)));
	return new Map(unique.map((language, index) => [language, contexts[index]]));
}

/**
 * Views per `typofix_rules` block id, or null when the page has no such block
 * (nothing is loaded then). A block without a language selection shows the
 * manual language; a block with one shows exactly the selected languages, each
 * with its own saved variant, status and exceptions. `settings` is the settings
 * row the page already read through the release-scoped connection, so a published
 * release shows its own frozen Typofix settings (the manual language is a live column).
 */
export async function typofixViewForBlocks(
	blocks: { id?: string; type: string; config?: unknown }[],
	settings: SettingsRow,
): Promise<TypofixBlockViews | null> {
	const placed = blocks.filter((b) => b.type === TYPOFIX_BLOCK_TYPE);
	if (!placed.length) return null;
	const manual = settings?.defaultLanguage || 'en';
	const wanted = placed.map((b) => {
		const languages = blockLanguages(b.config);
		return languages.length ? languages : [manual];
	});
	const contexts = await resolveLanguages(wanted.flat(), settings);
	const out: TypofixBlockViews = {};
	placed.forEach((block, index) => {
		out[block.id ?? String(index)] = wanted[index].map((language) => {
			const view = typofixRulesView(contexts.get(language)!);
			return { ...view, rules: readerRules(view) };
		});
	});
	return out;
}

// ── Markdown for AI agents (MCP + export) ────────────────────────────────────
const STATUS_TEXT: Record<TypofixStatus, string> = {
	active: 'active — the rules below are binding for text in this manual language',
	off: 'switched off by the brand — no Typofix rules are binding',
	needs_variant: 'not configured — several rule sets match this language and none was chosen; no Typofix rules are binding',
	unsupported: 'no Typofix rule set exists for this language — no Typofix rules are binding; leave typography as written',
	unavailable: 'rule data could not be loaded — no Typofix rules are binding',
};

function inlineCode(value: string): string {
	const shown = describeInvisibles(value).replace(/\n/g, ' ⏎ ');
	const fence = shown.includes('`') ? '``' : '`';
	return `${fence}${fence.length > 1 ? ' ' : ''}${shown}${fence.length > 1 ? ' ' : ''}${fence}`;
}

const label = (i: TypofixIdentity) => `${i.type} — ${i.title}${i.localName && i.localName !== i.title ? ` (${i.localName})` : ''}`;

/**
 * What a placed `typofix_rules` block adds to the export: its settings in a few
 * lines and a pointer to the single full "Typography rules" section (which is
 * always exported, block or not). The rules themselves are not repeated.
 */
export function typofixBlockMarkdown(ctx: TypofixContext, selected?: string[], resolved?: Record<string, TypofixContext>): string {
	if (selected?.length) return typofixSelectionMarkdown(ctx, selected, resolved ?? {});
	const active = ctx.status === 'active';
	return [
		`Typofix typesetting rules for manual language ${ctx.language}: ${ctx.variant ? label(ctx.variant) : 'no rule set'}; ${STATUS_TEXT[ctx.status]}.`,
		active ? `${ctx.rules.length} binding rules, ${ctx.disabled.length} switched off by the brand, ${ctx.setting.exceptions.length} brand exceptions${ctx.incompatible.length ? `, ${ctx.incompatible.length} unavailable in this installation` : ''}.` : '',
		`The full list is in the "Typography rules" section of the manual export and in the MCP tool get_typography.`,
		`Source: ${TYPOFIX_SOURCE.name} ${TYPOFIX_SOURCE.version} (${TYPOFIX_SOURCE.url}), licensed ${TYPOFIX_SOURCE.license} (${TYPOFIX_SOURCE.licenseUrl}). ${TYPOFIX_SOURCE.modifications} Typofix team. Project leads: ${TYPOFIX_PROJECT.leadResearchers} (${TYPOFIX_PROJECT.url}). Typofix apps for ${TYPOFIX_APPS.names}: ${TYPOFIX_APPS.url}.`,
	].filter(Boolean).join('\n\n');
}

/**
 * Block export with an explicit language selection. The single "Typography
 * rules" section and get_typography only ever describe the manual language, so
 * the other selected languages get a status line here and are said not to have
 * full rules in the export. Nothing is claimed that the export does not hold.
 */
function typofixSelectionMarkdown(manual: TypofixContext, selected: string[], resolved: Record<string, TypofixContext>): string {
	const lines = selected.map((language) => {
		const ctx = language === manual.language ? manual : resolved[language];
		if (!ctx) return `- ${language}: not resolved for this export; no Typofix rules are binding here.`;
		const counts = ctx.status === 'active'
			? `; ${ctx.rules.length} binding rules, ${ctx.disabled.length} switched off by the brand, ${ctx.setting.exceptions.length} brand exceptions`
			: '';
		return `- ${ctx.language}: ${ctx.variant ? label(ctx.variant) : 'no rule set'}; ${STATUS_TEXT[ctx.status]}${counts}.`;
	});
	const others = selected.filter((language) => language !== manual.language);
	return [
		`Typofix typesetting rules shown for the selected languages:\n${lines.join('\n')}`,
		selected.includes(manual.language)
			? `The full rule list for the manual language ${manual.language} is in the "Typography rules" section of the manual export and in the MCP tool get_typography.${others.length ? ` The full rules of ${others.join(', ')} are not part of this export.` : ''}`
			: `The full rules of the selected languages are not part of this export. The "Typography rules" section and the MCP tool get_typography describe only the manual language ${manual.language}.`,
		`Source: ${TYPOFIX_SOURCE.name} ${TYPOFIX_SOURCE.version} (${TYPOFIX_SOURCE.url}), licensed ${TYPOFIX_SOURCE.license} (${TYPOFIX_SOURCE.licenseUrl}). ${TYPOFIX_SOURCE.modifications} Typofix team. Project leads: ${TYPOFIX_PROJECT.leadResearchers} (${TYPOFIX_PROJECT.url}). Typofix apps for ${TYPOFIX_APPS.names}: ${TYPOFIX_APPS.url}.`,
	].join('\n\n');
}

/**
 * The "Typography rules" section, identical in get_typography,
 * get_full_manual and the Markdown export. Readable without running regular
 * expressions or fetching anything.
 */
export function typofixMarkdown(ctx: TypofixContext, headingLevel = 2): string {
	const h = '#'.repeat(headingLevel);
	const exceptions = ctx.setting.exceptions;
	const lines = [
		`${h} Typography rules (Typografická pravidla)`,
		[
			`- Manual language: ${ctx.language}`,
			`- Rule set: ${ctx.variant ? label(ctx.variant) : 'none'}${ctx.mode === 'auto' ? ' (chosen by manual language)' : ctx.mode === 'manual' ? ' (chosen manually)' : ''}`,
			`- Checking: ${STATUS_TEXT[ctx.status]}`,
			ctx.status === 'needs_variant' ? `- Available sets: ${ctx.candidates.map(label).join('; ')}` : '',
			`- Data: ${TYPOFIX_SOURCE.name} ${TYPOFIX_SOURCE.version}, ${TYPOFIX_SOURCE.url}, licence ${TYPOFIX_SOURCE.license} (${TYPOFIX_SOURCE.licenseUrl}). ${TYPOFIX_SOURCE.modifications} Typofix team. Project leads: ${TYPOFIX_PROJECT.leadResearchers} (${TYPOFIX_PROJECT.url}). Typofix apps for ${TYPOFIX_APPS.names}: ${TYPOFIX_APPS.url}.`,
		].filter(Boolean).join('\n'),
	];
	if (ctx.status !== 'active') return lines.join('\n\n');

	lines.push([
		'How to apply:',
		'- Apply these rules to running text only. Never change code, URLs, e-mail addresses, file names or the brand exceptions.',
		'- Brand exceptions take precedence over every rule: keep them exactly as written.',
		'- "Warning only" rules point out a problem; do not rewrite automatically.',
		'- Invisible characters are written as [U+XXXX NAME]; insert the actual Unicode character.',
	].join('\n'));
	lines.push(exceptions.length
		? `Brand exceptions (keep verbatim):\n${exceptions.map((e) => `- ${inlineCode(e)}`).join('\n')}`
		: 'Brand exceptions: none.');
	if (ctx.disabled.length) {
		lines.push(`Switched off by the brand (not binding):\n${ctx.disabled.map((r) => `- #${r.id} ${ruleRef(r, ctx).name}`).join('\n')}`);
	}
	if (ctx.incompatible.length) {
		lines.push(`Not available in this installation (not binding):\n${ctx.incompatible.map((r) => `- #${r.id} ${ruleRef(r, ctx).name}`).join('\n')}`);
	}
	for (const r of ctx.rules) {
		const ex = r.examples[0];
		const copy = typofixRuleCopy(r, ctx.language, ctx.variant?.type);
		lines.push([
			`${h}# Rule ${r.id} — ${copy.name}`,
			`- Instruction: ${copy.description || copy.name}`,
			r.category.length ? `- Scope: ${r.category.join(', ')}` : '',
			`- Application: ${r.alertOnly ? 'warning only' : r.automatic ? 'safe to apply' : 'apply after review'}`,
			`- Exceptions: code, URLs, e-mail addresses${exceptions.length ? ' and the brand exceptions above' : ''}`,
			ex ? `- Example: ${inlineCode(ex.before)} → ${inlineCode(ex.after)}` : '',
		].filter(Boolean).join('\n'));
	}
	return lines.join('\n\n');
}
