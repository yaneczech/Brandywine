/**
 * Typofix — the reader-facing view of a manual's typesetting rules, used by the
 * `typofix_rules` block. Client-safe: it carries only what a reader needs
 * (names, instructions, examples, brand exceptions, source and licence) and
 * never the compiled expressions, replacement templates or runtime error text.
 * The server builds it from `TypofixContext` (see `$lib/server/typofix`).
 */
import { isLanguageCode, type TypofixMode } from './shared';

export const TYPOFIX_PROJECT = {
	leadResearchers: 'Filip Blažek · Radek Sidun',
	url: 'https://www.umprum.cz/en/web/about-umprum/science-and-research/research-projects/european-typographic-proofreader',
} as const;

/** Typofix's own apps (Word add-in, InDesign plugin, web app), mentioned next to the credit. */
export const TYPOFIX_APPS = {
	url: 'https://typofix.org/download/',
	names: 'Microsoft Word, Adobe InDesign, web app',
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
	examples: { before: string; after: string }[];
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

export type BrandRule = { category?: string; rule: string; correct?: string; wrong?: string };

/** The brand's own rules stored on a Typography rules block; rows without a rule are dropped. */
export function brandRules(config: unknown): BrandRule[] {
	const raw = config && typeof config === 'object' ? (config as Record<string, unknown>).brandRules : null;
	if (!Array.isArray(raw)) return [];
	const text = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
	return raw.flatMap((r) => {
		if (!r || typeof r !== 'object') return [];
		const o = r as Record<string, unknown>;
		const rule = text(o.rule);
		return rule ? [{ category: text(o.category) || undefined, rule, correct: text(o.correct) || undefined, wrong: text(o.wrong) || undefined }] : [];
	});
}

/** UI language of the block, from the manual language ("cs", "cs-CZ", "en-GB" …); English otherwise. */
export function viewLocale(language: string): 'en' | 'cs' {
	return language.toLowerCase().split('-')[0] === 'cs' ? 'cs' : 'en';
}

/** One everyday rule per topic, using the active set's own conventions. */
const EVERYDAY_TOPICS: readonly (readonly number[])[] = [
	[6, 17, 32, 33, 34, 35, 80, 435, 77, 87], // Quotation marks and apostrophes
	[66, 64, 65, 205, 204], // Spacing around punctuation
	[20, 282, 283, 296, 389], // Dashes in ranges
	[8, 247, 28], // Keeping short words and initials with the next word
	[514, 484, 485, 516, 425], // Numbers and units
	[98, 30, 31, 274, 67], // Percentages and degrees
	[284, 12, 2, 325, 326, 136], // Dates and decimal notation
	[153], // Minus sign for negative numbers
	[21, 363, 159, 370], // Ellipsis
];

type Example = TypofixViewRule['examples'][number];

/** Pick one compact, unchanged excerpt from the source examples. */
function shortExample(examples: Example[]): Example | undefined {
	const pairs = examples.flatMap((example) => {
		const before = example.before.split('\n');
		const after = example.after.split('\n');
		if (before.length !== after.length) return [example];
		return before.map((line, index) => ({ before: line, after: after[index] }));
	});
	return pairs
		.filter(({ before, after }) => before.trim() && after.trim() && before !== after)
		.sort((a, b) => a.before.length + a.after.length - b.before.length - b.after.length)[0];
}

/** Select the public guide. The checker and exports keep the full active rule set. */
export function readerRules(view: Pick<TypofixRulesView, 'rules'>): TypofixViewRule[] {
	const eligible = new Map<number, TypofixViewRule>();
	for (const rule of view.rules) {
		if (rule.application === 'warning') continue;
		const example = shortExample(rule.examples);
		if (example) eligible.set(rule.id, { ...rule, examples: [example] });
	}
	return EVERYDAY_TOPICS.flatMap((topic) => {
		const rule = topic.map((id) => eligible.get(id)).find((candidate) => candidate !== undefined);
		return rule ? [rule] : [];
	});
}
