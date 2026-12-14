/**
 * Typofix — the reader-facing view of a manual's typesetting rules, used by the
 * `typofix_rules` block. Client-safe: it carries only what a reader needs
 * (names, instructions, examples, brand exceptions, source and licence) and
 * never the compiled expressions, replacement templates or runtime error text.
 * The server builds it from `TypofixContext` (see `$lib/server/typofix`).
 */
import { describeInvisibles, isLanguageCode, type TypofixMode } from './shared';

export const TYPOFIX_PROJECT = {
	leadResearchers: 'Filip Blažek · Radek Sidun',
	url: 'https://www.umprum.cz/en/web/about-umprum/science-and-research/research-projects/european-typographic-proofreader',
} as const;

export type TypofixViewStatus = 'active' | 'off' | 'needs_variant' | 'unsupported' | 'unavailable';

export type TypofixViewVariant = { type: string; title: string; localName: string };

export type TypofixViewRule = {
	id: number;
	name: string;
	description: string;
	category: string[];
	/** warning = points out a problem only; automatic = safe to apply; review = apply after review */
	application: 'warning' | 'automatic' | 'review';
	example: { before: string; after: string } | null;
};

export type TypofixRulesView = {
	/** Manual language the rules were resolved for (never the admin language) */
	language: string;
	status: TypofixViewStatus;
	mode: TypofixMode;
	variant: TypofixViewVariant | null;
	/** Sets matching the language; more than one and none chosen = needs_variant */
	candidates: TypofixViewVariant[];
	/** Brand exceptions, kept verbatim */
	exceptions: string[];
	/** Binding rules (status active only), in Typofix order */
	rules: TypofixViewRule[];
	/** Switched off by the brand: not binding */
	disabled: { id: number; name: string }[];
	/** Cannot run in this installation: not binding */
	unavailable: { id: number; name: string }[];
	source: {
		name: string;
		version: string;
		url: string;
		license: string;
		licenseUrl: string;
		/** Whether the shipped Typofix data files differ from the upstream release */
		dataModified: boolean;
	};
};

/** Views per placed block id: the manual language, or the languages the block selected. */
export type TypofixBlockViews = Record<string, TypofixRulesView[]>;

/** Languages selected by the block. With no selection, use the manual language. */
export function blockLanguages(config: unknown): string[] {
	const raw = config && typeof config === 'object' ? (config as Record<string, unknown>).languages : null;
	return Array.isArray(raw) ? [...new Set(raw.filter(isLanguageCode))] : [];
}

/** UI language of the block, from the manual language ("cs", "cs-CZ", "en-GB" …); English otherwise. */
export function viewLocale(language: string): 'en' | 'cs' {
	return language.toLowerCase().split('-')[0] === 'cs' ? 'cs' : 'en';
}

/** Makes invisible spaces and line breaks in an example visible (same notation as the Markdown export). */
export function exampleText(value: string): string {
	return describeInvisibles(value).replace(/\n/g, ' ⏎ ');
}

type ReaderExample = { before: string; after: string };
type ReaderCopy = { title: string; instruction: string; example: ReaderExample };
type ReaderRule = TypofixViewRule & { reader?: ReaderCopy };

/** Short examples for rule IDs whose wording and behaviour we reviewed in these sets. */
const READER_COPY: Record<'cs' | 'en', Record<number, ReaderCopy>> = {
	cs: {
		66: { title: 'Mezery a interpunkce', instruction: 'Tečku, čárku, dvojtečku, středník, otazník a vykřičník pište hned za předchozí slovo.', example: { before: 'Přijdeš ?', after: 'Přijdeš?' } },
		485: { title: 'Čísla a jednotky', instruction: 'Mezi číslo a značku jednotky vložte pevnou mezeru. Údaj pak zůstane pohromadě na jednom řádku.', example: { before: '50A', after: '50 A' } },
		21: { title: 'Tři tečky', instruction: 'Pro nedokončenou větu použijte znak trojtečky.', example: { before: 'Možná...', after: 'Možná…' } },
		65: { title: 'Závorky', instruction: 'Před zavírací závorkou nenechávejte mezeru.', example: { before: '(viz příklad )', after: '(viz příklad)' } },
		516: { title: 'Teploty', instruction: 'Číslo a značku °C spojte pevnou mezerou, aby zůstaly na jednom řádku.', example: { before: '20°C', after: '20 °C' } },
	},
	en: {
		66: { title: 'Spaces and punctuation', instruction: 'Put commas, full stops and question marks directly after the preceding word.', example: { before: 'Are you coming ?', after: 'Are you coming?' } },
		485: { title: 'Numbers and units', instruction: 'Use a non-breaking space between the number and the unit to keep them on the same line.', example: { before: '50A', after: '50 A' } },
		21: { title: 'Ellipses', instruction: 'Use the ellipsis character when a sentence trails off.', example: { before: 'Maybe...', after: 'Maybe…' } },
		65: { title: 'Parentheses', instruction: 'Keep the closing parenthesis next to the text inside it.', example: { before: '(see example )', after: '(see example)' } },
		260: { title: 'Multiplication', instruction: 'Use the × sign for multiplication, with a space on each side.', example: { before: '3x4', after: '3 × 4' } },
	},
};

const REVIEWED_SETS: Record<string, 'cs' | 'en'> = {
	'cs-CZ-x-01': 'cs', 'cs-CZ-x-02': 'cs', 'en-GB': 'en', 'en-US': 'en',
};

export function readerRules(view: Pick<TypofixRulesView, 'variant' | 'language' | 'rules'>) {
	const copyLocale = view.variant ? REVIEWED_SETS[view.variant.type] : undefined;
	const copy = copyLocale === viewLocale(view.language) ? READER_COPY[copyLocale] : {};
	const rules: ReaderRule[] = view.rules.map((rule) => ({ ...rule, reader: copy[rule.id] }));
	const authored = rules.filter((rule) => rule.reader);
	// Languages with no reviewed copy use existing examples from their own active rule set.
	const featured = (authored.length ? authored : rules.filter((rule) =>
		rule.application !== 'warning' && rule.example && rule.example.before !== rule.example.after)).slice(0, 6);
	const ids = new Set(featured.map((rule) => rule.id));
	return { featured, remaining: rules.filter((rule) => !ids.has(rule.id)) };
}
