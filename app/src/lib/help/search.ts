import { HELP_ARTICLES, type HelpArticle, type HelpLocale } from './articles';

/** Lowercase and strip accents so Czech queries work with and without diacritics. */
export function fold(value: string): string {
	return value.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
}

/** Question filler that never narrows a search ("how do I back up", "jak se zálohuje"). Folded. */
const STOP_WORDS: Record<HelpLocale, ReadonlySet<string>> = {
	en: new Set(['how', 'do', 'does', 'i', 'to', 'a', 'an', 'the', 'my', 'can', 'what', 'where', 'is', 'are', 'for', 'of', 'in', 'on', 'with', 'and', 'or', 'we', 'you', 'it', 'me']),
	cs: new Set(['jak', 'se', 'si', 'na', 'do', 'v', 've', 'z', 'ze', 'a', 'o', 'pro', 'je', 'to', 'co', 'kde', 'lze', 'mam', 'muzu', 'chci', 'proc', 'kdy', 'by']),
};

/** Folded query words. Filler words are dropped unless nothing else is left. */
export function queryWords(query: string, locale: HelpLocale): string[] {
	const words = fold(query).split(/[^a-z0-9]+/).filter(Boolean);
	const content = words.filter((w) => !STOP_WORDS[locale].has(w));
	return content.length ? content : words;
}

/**
 * Czech inflects heavily ("zálohovat" / "záloha", "publikovat" / "publikace").
 * A long Czech word also matches by its stem, the word minus up to 3 letters (at least 4 kept).
 * Short words and English words match as typed.
 */
function stem(word: string, locale: HelpLocale): string {
	return locale === 'cs' && word.length >= 6 ? word.slice(0, Math.max(4, word.length - 3)) : word;
}

export type HelpResult = { article: HelpArticle; score: number };

/**
 * Searches titles, summaries, keywords and body text in one language.
 * Every query word must appear somewhere (prefix matches count; filler words
 * and Czech word endings are ignored). Title hits rank above keyword hits
 * above body hits. An empty query returns all articles in their original order.
 */
export function searchHelp(query: string, locale: HelpLocale, articles: readonly HelpArticle[] = HELP_ARTICLES): HelpResult[] {
	const words = queryWords(query, locale);
	if (!words.length) return articles.map((article) => ({ article, score: 0 }));

	const results: HelpResult[] = [];
	for (const article of articles) {
		const title = fold(article.title[locale]);
		const summary = fold(article.summary[locale]);
		const keywords = fold(article.keywords[locale].join(' '));
		const body = fold(article.sections[locale].map((s) => `${s.heading} ${s.body.join(' ')}`).join(' '));

		let score = 0;
		let matchedAll = true;
		for (const word of words) {
			const needle = stem(word, locale);
			const wordScore = (title.includes(needle) ? 10 : 0) + (keywords.includes(needle) ? 5 : 0) + (summary.includes(needle) ? 3 : 0) + (body.includes(needle) ? 1 : 0);
			if (!wordScore) { matchedAll = false; break; }
			score += wordScore;
		}
		if (matchedAll) results.push({ article, score });
	}
	return results.sort((a, b) => b.score - a.score);
}

/** Short text around the first body hit, for result lists. */
export function excerpt(article: HelpArticle, query: string, locale: HelpLocale, length = 140): string {
	const text = article.sections[locale].flatMap((s) => s.body).join(' ');
	const first = queryWords(query, locale)[0];
	// fold() keeps string length for the letters used here, so indexes line up
	const at = first ? fold(text).indexOf(stem(first, locale)) : -1;
	if (at < 0) return article.summary[locale];
	const start = Math.max(0, at - 40);
	return `${start ? '…' : ''}${text.slice(start, start + length).trim()}…`;
}
