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

/** UI language of the block, from the manual language ("cs", "cs-CZ", "en-GB" …); English otherwise. */
export function viewLocale(language: string): 'en' | 'cs' {
	return language.toLowerCase().split('-')[0] === 'cs' ? 'cs' : 'en';
}

/** Preferred Typofix rule IDs by topic, in reading order. IDs alone carry no wording. */
const EVERYDAY_TOPICS: readonly (readonly number[])[] = [
	[6, 17, 32, 33, 34, 35, 80, 435, 77, 87], // Quotation marks and apostrophes
	[66, 64, 65, 205, 204], // Spacing around punctuation
	[8, 485, 484, 425], // Keeping words and numbers together
	[30, 98, 274, 67, 516, 260], // Percentages, degrees and other symbols
	[282, 296, 251, 286, 21], // Ranges and larger numbers
];

/** Pick one everyday rule per topic from the active set. Keep the upstream data and order of all other rules. */
export function readerRules(view: Pick<TypofixRulesView, 'rules'>) {
	const eligible = new Map(
		view.rules.filter((rule) =>
			rule.application !== 'warning' && rule.examples.some(({ before, after }) => before !== after)
		).map((rule) => [rule.id, rule]),
	);
	const featured = EVERYDAY_TOPICS.flatMap((topic) => {
		const rule = topic.map((id) => eligible.get(id)).find((candidate) => candidate !== undefined);
		return rule ? [rule] : [];
	});
	const ids = new Set(featured.map((rule) => rule.id));
	return { featured, remaining: view.rules.filter((rule) => !ids.has(rule.id)) };
}
