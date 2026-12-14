/**
 * A small example manual for new installations, so the first visit shows
 * something real: an introduction, brand colours with a contrast checker,
 * the logo (when one was uploaded) and a voice & tone page. Everything is
 * ordinary content the admin can edit or delete.
 *
 * Creation is atomic and idempotent: everything runs in one transaction
 * (a savepoint when the caller already has one) behind a transaction-scoped
 * advisory lock, so a failure leaves nothing behind and a repeated or
 * concurrent run never duplicates a page, block, palette or colour. Existing
 * content is never overwritten.
 */
import { and, count, eq, isNull, sql } from 'drizzle-orm';
import { db } from '$db';
import { colorPalettes, colors, manualBlocks, manualPages } from '$db/schema';
import { createId } from '$lib/db/id';
import { hexToAllFormats } from '$lib/utils/colors';

type Lang = 'en' | 'cs';

const TEXT = {
	en: {
		intro: (brand: string) => `<p>This is the brand manual of <strong>${brand}</strong>: the rules, colours and files that keep everything we make recognisable.</p><p>It was created as an example. Edit any page in the admin, or delete it and start your own.</p>`,
		landingLead: 'Approved rules, assets and design principles.',
		colours: 'Colours', coloursLead: 'The brand palette and how to use it.',
		palette: 'Brand', primary: 'Primary', ink: 'Ink', paper: 'Paper',
		contrastHeading: 'Check a combination',
		logo: 'Logo', logoLead: 'The logo, its clear space and minimum size.',
		logoDescription: 'Keep clear space around the logo equal to the height of its lowercase letters. Never stretch, recolour or rotate it.',
		voice: 'Voice & tone', voiceLead: 'How we write.',
		voiceText: '<p>We write the way we talk to a colleague: clearly, briefly and kindly. One idea per sentence, active verbs, no jargon.</p>',
		dos: [
			{ type: 'do', text: 'Say what the reader gets first.' },
			{ type: 'dont', text: 'Hide the point at the end of a long paragraph.' },
			{ type: 'do', text: 'Use everyday words.' },
			{ type: 'dont', text: 'Use internal abbreviations readers do not know.' },
		],
	},
	cs: {
		intro: (brand: string) => `<p>Toto je brand manuál značky <strong>${brand}</strong>: pravidla, barvy a soubory, díky kterým je všechno, co tvoříme, rozpoznatelné.</p><p>Vznikl jako ukázka. Každou stránku můžete v administraci upravit, nebo ji smazat a začít po svém.</p>`,
		landingLead: 'Schválená pravidla, assety a designové principy.',
		colours: 'Barvy', coloursLead: 'Barevná paleta značky a jak ji používat.',
		palette: 'Značka', primary: 'Hlavní', ink: 'Inkoust', paper: 'Papír',
		contrastHeading: 'Vyzkoušejte kombinaci',
		logo: 'Logo', logoLead: 'Logo, jeho ochranná zóna a minimální velikost.',
		logoDescription: 'Kolem loga ponechte ochrannou zónu o výšce jeho malých písmen. Logo nedeformujte, nepřebarvujte ani neotáčejte.',
		voice: 'Tón komunikace', voiceLead: 'Jak píšeme.',
		voiceText: '<p>Píšeme tak, jak bychom mluvili s kolegou: jasně, stručně a vlídně. Jedna myšlenka na větu, činné sloveso, žádný žargon.</p>',
		dos: [
			{ type: 'do', text: 'Řekněte nejdřív, co čtenář získá.' },
			{ type: 'dont', text: 'Neschovávejte pointu na konec dlouhého odstavce.' },
			{ type: 'do', text: 'Používejte běžná slova.' },
			{ type: 'dont', text: 'Nepoužívejte interní zkratky, které čtenář nezná.' },
		],
	},
} as const;

function escapeHtml(s: string): string {
	return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function slugify(s: string): string {
	return s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

/** A drizzle transaction; also accepted wherever a savepoint can be opened */
export type DbTransaction = Parameters<Parameters<typeof db.transaction>[0]>[0];
/** The root db or an open transaction — both can start a (nested) transaction */
export type TransactionRunner = Pick<DbTransaction, 'transaction'>;

/** Title of the landing page as created by migration 0008 and ensureLanding */
const DEFAULT_LANDING_TITLE = 'Brand Manual';

/**
 * Serialises welcome setup across requests and app instances until the
 * surrounding transaction ends. Re-entrant within one transaction.
 */
export async function lockWelcomeSetup(tx: DbTransaction): Promise<void> {
	await tx.execute(sql`select pg_advisory_xact_lock(hashtext('brandywine:welcome-setup'))`);
}

async function ensureLanding(tx: DbTransaction): Promise<string> {
	const [landing] = await tx.select({ id: manualPages.id }).from(manualPages).where(eq(manualPages.isLanding, true)).limit(1);
	if (landing) return landing.id;
	const [row] = await tx.insert(manualPages).values({ title: DEFAULT_LANDING_TITLE, slug: '', isLanding: true, sortOrder: 0 }).returning({ id: manualPages.id });
	return row.id;
}

/** Brand colours for the example: the chosen primary, plus ink and paper — only if there are none yet */
async function ensureColours(tx: DbTransaction, lang: Lang, primary: string) {
	const [{ value }] = await tx.select({ value: count() }).from(colors);
	if (value > 0) return;
	const t = TEXT[lang];
	const [palette] = await tx.insert(colorPalettes).values({ name: t.palette, order: 0 }).returning({ id: colorPalettes.id });
	const swatches: [string, string][] = [[t.primary, primary], [t.ink, '#1a1a1a'], [t.paper, '#f7f5f0']];
	await tx.insert(colors).values(swatches.map(([name, hex], order) => {
		const f = hexToAllFormats(hex);
		return { id: createId(), name, hex: hex.toLowerCase(), rgb: f.rgb, hsl: f.hsl, cmyk: f.cmyk, paletteId: palette.id, order };
	}));
}

type SamplePageKind = 'logo' | 'colours' | 'voice';

/** Top-level slugs a sample page of this kind gets in any language; one of them present means "already there" */
function sampleSlugs(kind: SamplePageKind): string[] {
	return (Object.keys(TEXT) as Lang[]).map((l) => slugify(TEXT[l][kind]));
}

export async function createSampleManual({ lang, brandName, primary, logoUrl }: {
	lang: Lang; brandName: string; primary: string; logoUrl: string | null;
}, runner: TransactionRunner = db): Promise<void> {
	const t = TEXT[lang];
	await runner.transaction(async (tx) => {
		await lockWelcomeSetup(tx);
		const landingId = await ensureLanding(tx);
		await ensureColours(tx, lang, primary);

		// Name the landing page only while it is still the untouched default
		await tx.update(manualPages)
			.set({ title: brandName, description: t.landingLead, updatedAt: new Date() })
			.where(and(eq(manualPages.id, landingId), eq(manualPages.title, DEFAULT_LANDING_TITLE), isNull(manualPages.description)));

		const [hasBlocks] = await tx.select({ id: manualBlocks.id }).from(manualBlocks)
			.where(eq(manualBlocks.pageId, landingId)).limit(1);
		if (!hasBlocks) {
			await tx.insert(manualBlocks).values({
				pageId: landingId, type: 'rich_text', sortOrder: 10,
				config: { content: [{ type: 'text', html: t.intro(escapeHtml(brandName)) }] },
			});
		}

		const pages: { kind: SamplePageKind; lead: string; blocks: { type: string; config: Record<string, unknown> }[] }[] = [];
		if (logoUrl) {
			pages.push({ kind: 'logo', lead: t.logoLead, blocks: [
				{ type: 'logo_spec', config: { logoUrl, clearspace: 1, minSizePx: 32, minSizeMm: 10, description: t.logoDescription } },
			] });
		}
		pages.push({ kind: 'colours', lead: t.coloursLead, blocks: [
			{ type: 'colors', config: { source: 'all' } },
			{ type: 'contrast_checker', config: { heading: t.contrastHeading, foreground: '#1a1a1a', background: '#f7f5f0' } },
		] });
		pages.push({ kind: 'voice', lead: t.voiceLead, blocks: [
			{ type: 'rich_text', config: { content: [{ type: 'text', html: t.voiceText }] } },
			{ type: 'do_dont', config: { items: t.dos.map((d) => ({ ...d })) } },
		] });

		// Slugs are unique among siblings, so only top-level pages can collide
		const taken = new Set((await tx.select({ slug: manualPages.slug }).from(manualPages)
			.where(isNull(manualPages.parentId))).map((p) => p.slug));
		for (const [i, page] of pages.entries()) {
			// An existing page (from an earlier run or the admin) is kept as is, never duplicated
			if (sampleSlugs(page.kind).some((s) => taken.has(s))) continue;
			const title = t[page.kind];
			const slug = slugify(title);
			taken.add(slug);
			const [row] = await tx.insert(manualPages)
				.values({ title, slug, description: page.lead, sortOrder: (i + 1) * 10 })
				.returning({ id: manualPages.id });
			await tx.insert(manualBlocks).values(page.blocks.map((b, j) => ({ pageId: row.id, type: b.type, config: b.config, sortOrder: (j + 1) * 10 })));
		}
	});
}
