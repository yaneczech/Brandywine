/**
 * Readable stand-in for blocks nothing can render: a block whose plugin is
 * disabled or removed (its type is no longer registered), or a runtime block
 * whose plugin failed to produce markup. The published page keeps its text
 * instead of showing an internal type name. Client-safe.
 */

/** Rendered by the block shell (heading, intro, callout), not repeated here */
const SHELL_KEYS = new Set(['heading', 'intro', 'calloutText', 'anchor']);
const MAX_PIECES = 20;
const MAX_CHARS = 2000;

const HEX = /^#?[0-9a-f]{3,8}$/i;
const URL_LIKE = /^(https?:|mailto:|data:|\/)\S*$/i;
const ID_LIKE = /^[a-z0-9_-]{16,}$/i;

function plain(value: string): string {
	return value
		.replace(/<br\s*\/?>/gi, '\n')
		.replace(/<\/(p|div|li|h\d|blockquote)>/gi, '\n')
		.replace(/<[^>]+>/g, '')
		.replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&amp;/g, '&')
		.replace(/[ \t]+/g, ' ')
		.replace(/\n{3,}/g, '\n\n')
		.trim();
}

/** Human text in a config value; colours, links, ids and flags are left out. */
function readable(value: string): string {
	const text = plain(value);
	if (!text || !/\p{L}/u.test(text) || HEX.test(text) || URL_LIKE.test(text) || ID_LIKE.test(text)) return '';
	return text.length > MAX_CHARS ? `${text.slice(0, MAX_CHARS).trimEnd()}…` : text;
}

/**
 * The text a block's config carries, in config order: top-level strings and
 * strings one level down in lists (e.g. `[{ html }]` rich content).
 */
export function fallbackBlockText(config: Record<string, unknown> | null | undefined): string[] {
	const out: string[] = [];
	const add = (value: unknown) => {
		if (out.length >= MAX_PIECES || typeof value !== 'string') return;
		const text = readable(value);
		if (text && !out.includes(text)) out.push(text);
	};
	for (const [key, value] of Object.entries(config ?? {})) {
		if (SHELL_KEYS.has(key)) continue;
		if (typeof value === 'string') add(value);
		else if (Array.isArray(value)) {
			for (const item of value) {
				if (typeof item === 'string') add(item);
				else if (item && typeof item === 'object') for (const nested of Object.values(item)) add(nested);
			}
		}
	}
	return out;
}

/** Inline UI strings of the fallback (the manual language is en or cs). */
export const FALLBACK_STRINGS = {
	en: {
		inactive: 'Part of this section comes from an extension that is not active, so it is shown in simplified form.',
		unavailable: 'This part of the section could not be displayed.',
	},
	cs: {
		inactive: 'Část této sekce pochází z rozšíření, které není aktivní, proto se zobrazuje zjednodušeně.',
		unavailable: 'Tuto část sekce se nepodařilo zobrazit.',
	},
} as const;

export type FallbackLanguage = keyof typeof FALLBACK_STRINGS;

/** Note appended to the Markdown/MCP view of a block whose type is not registered */
export const FALLBACK_MARKDOWN_NOTE = '_Note: this section comes from an extension that is not active; only its text is included._';

/** Markdown body for a block whose type is not registered */
export function fallbackBlockMarkdown(config: Record<string, unknown> | null | undefined): string {
	return [...fallbackBlockText(config), FALLBACK_MARKDOWN_NOTE].join('\n\n');
}
