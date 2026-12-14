/**
 * Data model of the do/don't block, shared by renderer, editor and exports.
 * Stored items stay compatible with the original `{ type: 'do' | 'dont', text,
 * imageUrl?, imageBg? }` shape: every new field is optional.
 */

export type UsageState = 'do' | 'dont' | 'conditional';

export type UsageItem = {
	type: UsageState;
	/** The rule, short */
	text: string;
	/** Optional context, e.g. "On photographs" or the reason of the ban */
	context?: string;
	imageUrl?: string;
	/** Alt text. undefined = legacy item (falls back to the rule); '' = decorative */
	imageAlt?: string;
	/** Image background, a hex colour taken from the brand colours */
	imageBg?: string;
	/** Approved alternative: label and optional file/page link */
	alternativeLabel?: string;
	alternativeUrl?: string;
};

const HEX = /^#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;

/** Only plain hex colours reach a style attribute. */
export function safeBackground(value: unknown): string {
	return typeof value === 'string' && HEX.test(value.trim()) ? value.trim() : '';
}

function text(value: unknown): string {
	return typeof value === 'string' ? value.trim() : '';
}

/** Unknown or missing types behave like the original: anything but 'dont'/'conditional' is a do. */
export function usageState(type: unknown): UsageState {
	return type === 'dont' || type === 'conditional' ? type : 'do';
}

/** Normalise one stored item; tolerates old and hand-edited records. */
export function normalizeItem(raw: unknown): UsageItem {
	const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
	const item: UsageItem = { type: usageState(r.type), text: text(r.text) };
	if (text(r.context)) item.context = text(r.context);
	if (text(r.imageUrl)) {
		item.imageUrl = text(r.imageUrl);
		if (typeof r.imageAlt === 'string') item.imageAlt = r.imageAlt.trim();
		const bg = safeBackground(r.imageBg);
		if (bg) item.imageBg = bg;
	}
	if (text(r.alternativeLabel)) item.alternativeLabel = text(r.alternativeLabel);
	if (text(r.alternativeUrl)) item.alternativeUrl = text(r.alternativeUrl);
	return item;
}

export function normalizeItems(raw: unknown): UsageItem[] {
	return Array.isArray(raw) ? raw.map(normalizeItem) : [];
}

/** Alt text of the example image: explicit value, else the rule (legacy behaviour). */
export function imageAltText(item: UsageItem): string {
	return item.imageAlt !== undefined ? item.imageAlt : item.text;
}

/** Plain-language state labels for the exports (always English, like the other blocks' Markdown). */
export const STATE_MARKDOWN: Record<UsageState, string> = {
	do: '✅ Do',
	dont: "❌ Don't",
	conditional: '⚠️ Only under this condition',
};

export type MarkdownHelpers = { abs: (url: string) => string };

/**
 * One list entry per item: state, rule, context, image and approved alternative.
 * The example image is an inline image, never a download link, so a forbidden
 * example is not presented as an approved original.
 */
export function itemMarkdown(item: UsageItem, { abs }: MarkdownHelpers): string {
	const head = `- ${STATE_MARKDOWN[item.type]}: ${item.text}`.trimEnd();
	const lines = [head];
	if (item.context) lines.push(`  - Context: ${item.context}`);
	if (item.imageUrl) lines.push(`  - Example image: ![${imageAltText(item)}](${abs(item.imageUrl)})`);
	if (item.alternativeLabel || item.alternativeUrl) {
		const label = item.alternativeLabel || item.alternativeUrl!;
		lines.push(`  - Approved alternative: ${item.alternativeUrl ? `[${label}](${abs(item.alternativeUrl)})` : label}`);
	}
	return lines.join('\n');
}

export function itemsMarkdown(raw: unknown, helpers: MarkdownHelpers): string {
	return normalizeItems(raw).map((i) => itemMarkdown(i, helpers)).join('\n');
}
