/**
 * Brand fonts for the public manual: the heading and body typefaces picked in
 * Admin → Brand, resolved to @font-face rules (uploaded files) or an external
 * stylesheet (Google Fonts, Adobe…), plus the CSS font-family stacks.
 */
import { db } from '$lib/db';
import { typographyFonts, typographyFontFiles } from '$lib/db/schema';
import { inArray } from 'drizzle-orm';
import { cssQuoted, fontFaces } from '$lib/manual/font-faces';

type FontRow = typeof typographyFonts.$inferSelect;

export type ManualFonts = {
	/** @font-face rules for uploaded files; empty when nothing to declare */
	css: string;
	/** External stylesheets to link (fonts with a source URL) */
	stylesheets: string[];
	/** font-family stacks; null keeps the manual's default typeface */
	heading: string | null;
	body: string | null;
};

const EMPTY: ManualFonts = { css: '', stylesheets: [], heading: null, body: null };

function stylesheetUrl(value: string | null): string | null {
	if (!value) return null;
	try {
		const url = new URL(value);
		return url.protocol === 'https:' ? url.href : null;
	} catch {
		return null;
	}
}

function stack(font: FontRow): string {
	const fallback = font.role === 'mono' ? 'ui-monospace, monospace' : 'var(--font-sans)';
	return `'${cssQuoted(font.name)}', ${fallback}`;
}

export async function loadManualFonts(headingId: string | null | undefined, bodyId: string | null | undefined): Promise<ManualFonts> {
	const ids = [...new Set([headingId, bodyId].filter((id): id is string => Boolean(id)))];
	if (!ids.length) return EMPTY;

	const [fonts, files] = await Promise.all([
		db.select().from(typographyFonts).where(inArray(typographyFonts.id, ids)),
		db.select().from(typographyFontFiles).where(inArray(typographyFontFiles.fontId, ids))
	]);
	const byId = new Map(fonts.map((f) => [f.id, f]));

	const css: string[] = [];
	const stylesheets: string[] = [];
	for (const font of fonts) {
		// An external stylesheet is the font's canonical source; uploaded files otherwise
		const href = stylesheetUrl(font.sourceUrl);
		if (href) stylesheets.push(href);
		else css.push(fontFaces(font, files.filter((f) => f.fontId === font.id)));
	}

	const heading = headingId ? byId.get(headingId) : undefined;
	const body = bodyId ? byId.get(bodyId) : undefined;
	return {
		css: css.filter(Boolean).join('\n'),
		stylesheets,
		heading: heading ? stack(heading) : null,
		body: body ? stack(body) : null
	};
}
