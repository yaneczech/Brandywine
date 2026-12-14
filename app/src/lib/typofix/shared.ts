/**
 * Typofix — client-safe parts: settings shape, normalisation, and the HTML
 * text-segment model used to show and apply suggestions. The rule data and the
 * matching engine live in `$lib/server/typofix` and never reach the browser.
 */

/** auto = follow the manual language, manual = fixed variant, off = no checking. */
export type TypofixMode = 'auto' | 'manual' | 'off';

export type TypofixLanguageSetting = {
	mode: TypofixMode;
	/** Typofix variant code (e.g. "cs-CZ-x-01"); remembered even while mode is auto/off. */
	variant: string | null;
	/** Typofix rule IDs the brand switched off. */
	disabledRules: number[];
	/** Brand exceptions: text kept verbatim; wins over every rule. */
	exceptions: string[];
};

/** Stored in brand_settings.typofix, keyed by manual language code ("cs", "en", "en-GB"…). */
export type TypofixSettings = Record<string, TypofixLanguageSetting>;

export const DEFAULT_LANGUAGE_SETTING: TypofixLanguageSetting = { mode: 'auto', variant: null, disabledRules: [], exceptions: [] };

/** Accept language tags with script, region and private-use subtags. */
export function isLanguageCode(value: unknown): value is string {
	if (typeof value !== 'string' || value.length > 64 || !/^[a-z]{2,3}(?:-[a-zA-Z0-9]+)*$/.test(value)) return false;
	try {
		new Intl.Locale(value);
		return true;
	} catch {
		return false;
	}
}

/** Validates one language entry; returns null when the input is not usable. */
export function normalizeLanguageSetting(raw: unknown): TypofixLanguageSetting | null {
	if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
	const r = raw as Record<string, unknown>;
	const mode = r.mode === undefined ? 'auto' : r.mode;
	if (mode !== 'auto' && mode !== 'manual' && mode !== 'off') return null;
	const variant = isLanguageCode(r.variant) ? r.variant : null;
	if (mode === 'manual' && !variant) return null;
	const disabledRules = Array.isArray(r.disabledRules)
		? [...new Set(r.disabledRules.filter((n): n is number => Number.isInteger(n) && (n as number) > 0))].slice(0, 500)
		: [];
	const exceptions = Array.isArray(r.exceptions)
		? [...new Set(r.exceptions.filter((s): s is string => typeof s === 'string').map((s) => s.trim()).filter((s) => s && s.length <= 200))].slice(0, 200)
		: [];
	return { mode, variant, disabledRules, exceptions };
}

export function normalizeSettings(raw: unknown): TypofixSettings {
	const out: TypofixSettings = {};
	if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
	for (const [lang, value] of Object.entries(raw as Record<string, unknown>)) {
		if (!isLanguageCode(lang)) continue;
		const setting = normalizeLanguageSetting(value);
		if (setting) out[lang] = setting;
	}
	return out;
}

export function languageSetting(settings: unknown, lang: string): TypofixLanguageSetting {
	return normalizeSettings(settings)[lang] ?? { ...DEFAULT_LANGUAGE_SETTING, disabledRules: [], exceptions: [] };
}

// ── HTML segments ────────────────────────────────────────────────────────────
/**
 * HTML split into tags and text. Only text outside <code>/<pre> is checked.
 * Unchanged segments are written back byte for byte, so formatting, links and
 * attributes (including URLs in href) are never touched.
 */
export type HtmlPart = { kind: 'tag' | 'text'; raw: string; text: string; checkable: boolean };

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: '\u00a0', '#39': "'", '#039': "'" };

export function decodeEntities(raw: string): string {
	return raw.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+\d*);/gi, (all, name: string) => {
		const lower = name.toLowerCase();
		if (lower in ENTITIES) return ENTITIES[lower];
		if (lower.startsWith('#x')) return safeFromCodePoint(parseInt(lower.slice(2), 16), all);
		if (lower.startsWith('#')) return safeFromCodePoint(parseInt(lower.slice(1), 10), all);
		return all;
	});
}

function safeFromCodePoint(cp: number, fallback: string) {
	try { return Number.isFinite(cp) ? String.fromCodePoint(cp) : fallback; } catch { return fallback; }
}

/** Minimal escaping; invisible characters (NBSP, thin spaces) stay literal. */
export function encodeText(text: string): string {
	return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

export function splitHtml(html: string): HtmlPart[] {
	const parts: HtmlPart[] = [];
	let skipDepth = 0;
	const re = /<[^>]*>/g;
	let last = 0;
	for (const m of html.matchAll(re)) {
		const idx = m.index ?? 0;
		if (idx > last) {
			const raw = html.slice(last, idx);
			parts.push({ kind: 'text', raw, text: decodeEntities(raw), checkable: skipDepth === 0 });
		}
		const tag = m[0];
		const name = /^<\/?\s*([a-z0-9]+)/i.exec(tag)?.[1]?.toLowerCase();
		if (name === 'code' || name === 'pre' || name === 'kbd' || name === 'samp') {
			if (tag.startsWith('</')) skipDepth = Math.max(0, skipDepth - 1);
			else if (!tag.endsWith('/>')) skipDepth++;
		}
		parts.push({ kind: 'tag', raw: tag, text: '', checkable: false });
		last = idx + tag.length;
	}
	if (last < html.length) {
		const raw = html.slice(last);
		parts.push({ kind: 'text', raw, text: decodeEntities(raw), checkable: skipDepth === 0 });
	}
	return parts;
}

/** One proposed change inside one text segment. Offsets are in decoded text. */
export type TypofixSuggestion = {
	id: string;
	ruleId: number;
	ruleName: string;
	/** alertOnly rules point at a problem but offer no replacement. */
	alertOnly: boolean;
	part: number;
	start: number;
	end: number;
	before: string;
	after: string;
	/** Short surrounding text for the diff view. */
	contextBefore: string;
	contextAfter: string;
};

/**
 * Applies only the accepted suggestions. Untouched segments keep their exact
 * original HTML. Overlapping or stale suggestions are skipped.
 */
export function applySuggestions(html: string, accepted: TypofixSuggestion[]): string {
	const parts = splitHtml(html);
	const byPart = new Map<number, TypofixSuggestion[]>();
	for (const s of accepted) {
		if (s.alertOnly) continue;
		const part = parts[s.part];
		if (!part || part.kind !== 'text' || !part.checkable) continue;
		if (part.text.slice(s.start, s.end) !== s.before) continue;
		byPart.set(s.part, [...(byPart.get(s.part) ?? []), s]);
	}
	return parts.map((part, index) => {
		const list = byPart.get(index);
		if (!list) return part.raw;
		let text = part.text;
		let floor = Infinity;
		for (const s of [...list].sort((a, b) => b.start - a.start || b.end - a.end)) {
			if (s.end > floor) continue; // overlaps a later accepted change
			text = text.slice(0, s.start) + s.after + text.slice(s.end);
			floor = s.start;
		}
		return encodeText(text);
	}).join('');
}

/** Invisible and look-alike characters, by code point. Written as escapes so the source holds no irregular whitespace. */
const INVISIBLE_NAMES: Record<string, string> = {
	'\u00a0': 'NO-BREAK SPACE',
	'\u202f': 'NARROW NO-BREAK SPACE',
	'\u2009': 'THIN SPACE',
	'\u200a': 'HAIR SPACE',
	'\u2007': 'FIGURE SPACE',
	'\u2060': 'WORD JOINER',
	'\u00ad': 'SOFT HYPHEN',
	'\u200b': 'ZERO WIDTH SPACE',
	'\u2011': 'NON-BREAKING HYPHEN',
	'\u2002': 'EN SPACE',
	'\u2003': 'EM SPACE',
	'\u2008': 'PUNCTUATION SPACE',
};
const INVISIBLE_RE = /[\u00a0\u00ad\u2000-\u200b\u2011\u202f\u205f\u2060]/g;

/** Describes invisible / look-alike characters by Unicode code point. */
export function describeInvisibles(text: string): string {
	return text.replace(INVISIBLE_RE, (ch) =>
		`[U+${ch.codePointAt(0)!.toString(16).toUpperCase().padStart(4, '0')}${INVISIBLE_NAMES[ch] ? ` ${INVISIBLE_NAMES[ch]}` : ''}]`);
}
