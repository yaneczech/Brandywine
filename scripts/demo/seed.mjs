/**
 * The demo manual of the README and the website: a throwaway Brandywine
 * installation with Brandywine's own brand manual.
 *
 *   node scripts/demo/seed.mjs [--build] [--shots]
 *
 * --build  builds the app and worker images from this checkout first
 * --shots  takes the screenshots (macOS, needs Xcode command line tools and
 *          `npm ci` in worker/) and removes the installation again
 *
 * Without --shots the installation keeps running; its address, a login and
 * the command that removes it are printed at the end. The logos, artwork and
 * fonts are in scripts/demo/brandywine; art.mjs makes them.
 */
import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { REPO, buildImages, client, createStack, until } from '../../tests/stack/lib.mjs';
import { COLORS as C } from './brandywine/colors.mjs';

const args = process.argv.slice(2);
const file = (path) => readFileSync(join(import.meta.dirname, 'brandywine', path));
const shots = args.includes('--shots');
if (args.includes('--build')) await buildImages();

const stack = await createStack('demo');
try {
	await stack.up();
	const account = { email: 'alex@example.com', password: randomBytes(12).toString('hex') };
	const admin = client(stack.url);
	const post = (path, body) => admin.json(path, { method: 'POST', body });
	const expectOk = (what, r) => { if (!['success', 'redirect'].includes(r.type)) throw new Error(`${what}: ${JSON.stringify(r)}`); };
	expectOk('setup', await admin.action('/admin/setup', { ...account, name: 'Alex Morgan' }));

	// ── Files ──────────────────────────────────────────────────────────────────
	const folder = async (name, color) => (await post('/api/folders', { name, color })).id;
	const folders = { logo: await folder('Logo', C.raspberry), use: await folder('In use', C.cellar), graphics: await folder('Graphics', C.rose), icons: await folder('Icons', C.stone) };
	const upload = async (name, data, folderId, tags) => {
		const asset = await admin.upload(name, data, { folderId, tags });
		return { id: asset.id, url: `/uploads/${asset.storagePath}` };
	};
	const add = (name, folderId, tags) => upload(name.split('/').pop(), file(name), folderId, tags);
	// Oldest first: the library opens with the newest, the applications
	const ICONS = ['menu_book', 'palette', 'text_fields', 'folder', 'image', 'search', 'download', 'publish', 'history', 'group', 'lock', 'contrast'];
	const materialIcon = (name) => readFileSync(join(REPO, `app/node_modules/@material-symbols/svg-400/outlined/${name}.svg`), 'utf8')
		.replace('<svg ', `<svg fill="${C.ink}" `);
	for (const name of ICONS) await upload(`${name.replaceAll('_', '-')}.svg`, materialIcon(name), folders.icons, ['icon']);
	const graphics = {};
	for (const name of ['cover', 'pattern', 'card-logo', 'card-graphics']) graphics[name] = await add(`files/${name}.svg`, folders.graphics, ['graphics']);
	const example = {};
	for (const name of ['pearl', 'cellar', 'stretched', 'recoloured', 'low-contrast', 'outlined', 'crop-large', 'crop-many']) {
		example[name] = (await add(`files/example-${name}.svg`, folders.graphics, ['example'])).url;
	}
	const logo = {};
	for (const name of ['bottle-ink', 'bottle-pearl', 'bottle-raspberry', 'logo-ink', 'logo-pearl', 'logo-raspberry', 'icon']) {
		logo[name] = await add(`files/brandywine-${name}.svg`, folders.logo, ['logo']);
	}
	const use = {};
	for (const name of ['screen', 'release', 'tote', 'cards', 'slide', 'poster']) use[name] = await add(`files/use-${name}.webp`, folders.use, ['application']);

	// ── Colours and type ───────────────────────────────────────────────────────
	const colour = {};
	const palette = async (name, swatches) => {
		const { id } = await post('/api/colors/palettes', { name });
		for (const [label, hex] of swatches) colour[label] = (await post('/api/colors', { name: label, hex, paletteId: id })).id;
	};
	await palette('Wine', [['Raspberry Wine', C.raspberry], ['Cellar', C.cellar], ['Rosé', C.rose], ['Blush', C.blush]]);
	await palette('Paper and ink', [['Pearl', C.pearl], ['Paper', C.paper], ['Stone', C.stone], ['Ink', C.ink]]);

	const font = async (name, path, role, weights, styles) => {
		const { id } = await post('/api/typography/fonts', {
			name, role, foundry: 'Vercel, Basement.studio', license: 'SIL Open Font License 1.1', weights, isVariable: true,
			variableAxes: [{ tag: 'wght', label: 'Weight', min: 100, max: 900, default: 400 }],
		});
		const form = new FormData();
		form.set('file', new File([file(path)], path.split('/').pop()));
		await admin.json(`/api/typography/fonts/${id}/files`, { method: 'POST', body: form });
		for (const [label, tag, size, lineHeight, weight] of styles) {
			await post(`/api/typography/fonts/${id}/styles`, { name: label, tag, size, lineHeight, weight, tracking: 0 });
		}
		return id;
	};
	const geist = await font('Geist', 'fonts/Geist.woff2', 'display', [400, 500],
		[['Display', 'h1', 72, 1.04, 500], ['Heading', 'h2', 40, 1.15, 500], ['Subheading', 'h3', 20, 1.35, 500], ['Text', 'p', 17, 1.6, 400], ['Small', 'small', 14, 1.5, 400]]);
	await font('Geist Mono', 'fonts/GeistMono.woff2', 'mono', [400, 500], [['Code', 'p', 15, 1.6, 400]]);

	// ── Brand ──────────────────────────────────────────────────────────────────
	expectOk('welcome', await admin.action('/admin/welcome?/finish', {
		name: 'Brandywine', primaryColor: C.raspberry, language: 'en', accessMode: 'public', logoPath: logo['bottle-raspberry'].url,
	}));
	await admin.json('/api/settings', { method: 'PATCH', body: {
		systemName: 'Brandywine', logoPath: logo['bottle-raspberry'].url, logoDarkPath: logo['bottle-pearl'].url, faviconPath: logo.icon.url,
		manualThemeMode: 'toggle', manualNumbering: true, manualBorderRadius: 6,
		manualBackgroundColor: C.pearl, manualSurfaceColor: '#F3EFE9', manualTextColor: C.ink, manualMutedColor: '#5C544E', manualAccentColor: C.raspberry,
		manualBackgroundColorDark: '#191514', manualSurfaceColorDark: '#26201E', manualTextColorDark: '#F3EEEA', manualMutedColorDark: '#B8AEA7', manualAccentColorDark: C.rose,
		manualHeadingFontId: geist, manualBodyFontId: geist,
	} });

	// ── Pages ──────────────────────────────────────────────────────────────────
	const html = (text) => ({ content: [{ type: 'text', html: text }] });
	const addBlocks = async (pageId, blocks) => {
		for (const [type, config] of blocks) await post(`/api/manual/pages/${pageId}/blocks`, { type, config });
	};
	const pages = {};
	const page = async (title, slug, description, extra, blocks) => {
		const { id } = await post('/api/manual/pages', { title, slug, description });
		if (extra) await admin.json(`/api/manual/pages/${id}`, { method: 'PATCH', body: extra });
		await addBlocks(id, blocks);
		pages[slug] = id;
	};
	const landing = (await admin.json('/api/manual/pages')).find((p) => p.isLanding);
	await admin.json(`/api/manual/pages/${landing.id}`, { method: 'PATCH', body: {
		title: 'Brandywine', description: 'A frame for someone else’s brand. This is how the frame itself looks, reads and behaves.',
		bgColor: C.cellar, textColor: C.pearl, featureImage: graphics.cover.url,
	} });
	await addBlocks(landing.id, [
		['rich_text', html('<p>Brandywine is a home for brand manuals. It does its job when the brand inside stands out, so our own identity speaks <strong>once, on the cover</strong>. Inside, everything is paper, ink and a single accent.</p>')],
	]);

	await page('Logo', 'logo', 'A bottle with a B on its label.', { cardImage: graphics['card-logo'].url }, [
		['logo_spec', { logoUrl: logo['logo-raspberry'].url, logoDarkUrl: logo['logo-pearl'].url, clearspace: 1, minSizePx: 24, minSizeMm: 8,
			description: 'Keep one x-height of the name free on every side. Below 24 px use the bottle without the name.' }],
		['do_dont', { heading: 'Right and wrong', items: [
			{ type: 'do', imageUrl: example.pearl, imageBg: C.pearl, text: 'Raspberry Wine on Pearl or Paper.' },
			{ type: 'do', imageUrl: example.cellar, imageBg: C.cellar, text: 'Pearl on Cellar or Raspberry Wine.' },
			{ type: 'dont', imageUrl: example.recoloured, imageBg: C.paper, text: 'Do not use a colour from outside the palette.' },
			{ type: 'dont', imageUrl: example['low-contrast'], imageBg: C.raspberry, text: 'Do not set wine on wine. The name has to be read.' },
			{ type: 'dont', imageUrl: example.stretched, imageBg: C.paper, text: 'Do not stretch or squeeze it.' },
			{ type: 'dont', imageUrl: example.outlined, imageBg: C.paper, text: 'Do not outline it.' },
		] }],
		['callout', { heading: 'In a customer’s manual', tone: 'info', title: 'The bottle steps aside', text: 'When a customer adds their own logo, the bottle disappears from the sign-in screen and the manual. Never place the two next to each other.' }],
		['logo_download', { heading: 'Download', minSizePx: 24, minSizeMm: 8, variants: [
			{ label: 'Raspberry Wine', url: logo['logo-raspberry'].url, background: C.pearl },
			{ label: 'Pearl', url: logo['logo-pearl'].url, background: C.cellar },
			{ label: 'Ink, for one-colour print', url: logo['logo-ink'].url, background: C.pearl },
			{ label: 'Bottle', url: logo['bottle-raspberry'].url, background: C.pearl },
			{ label: 'App icon', url: logo.icon.url, background: C.paper },
		] }],
	]);
	await page('Colours', 'colours', 'Wine for the cover, pearl for the page.', null, [
		['colors', { source: 'all' }],
		['color_ratio', { heading: 'How much of each', items: [
			{ colorId: colour.Pearl, percent: 60 }, { colorId: colour.Cellar, percent: 18 }, { colorId: colour.Ink, percent: 12 },
			{ colorId: colour['Raspberry Wine'], percent: 8 }, { colorId: colour['Rosé'], percent: 2 },
		] }],
		['table', { heading: 'What each is for', headers: ['Colour', 'Use it for', 'Not for'], rows: [
			['Raspberry Wine', 'The logo, main buttons, links and focus', 'Large areas behind text in the app'],
			['Cellar', 'Covers, posters and slides', 'Buttons'],
			['Rosé', 'The accent on dark grounds, a rare surprise in print', 'Text on Pearl: the contrast is too low'],
			['Blush', 'Secondary text on Cellar', 'Pages'],
			['Pearl and Paper', 'Pages and working areas', 'Covers'],
			['Stone', 'Hairlines and grounds in print', 'Text'],
			['Ink', 'Text', 'Covers'],
		] }],
		['contrast_checker', { heading: 'Check a combination', foreground: C.raspberry, background: C.pearl }],
	]);
	await page('Typography', 'typography', 'One family, two weights, no tricks.', null, [
		['typography', { heading: 'Typefaces' }],
		['text_styles', { heading: 'Text styles' }],
		['do_dont', { heading: 'Setting type', items: [
			{ type: 'do', text: 'Set headings in Medium and text in Regular.', context: 'Size and space make the hierarchy, not weight.' },
			{ type: 'do', text: 'Keep lines between 45 and 72 characters.' },
			{ type: 'dont', text: 'Do not tighten the letter spacing, not even in large headings.', context: 'The typeface already has the right one.' },
			{ type: 'dont', text: 'Do not set whole lines in capitals.' },
		] }],
	]);
	await page('Graphics', 'graphics', 'One big bottle, or a full cellar.', { cardImage: graphics['card-graphics'].url }, [
		['do_dont', { heading: 'The crop', items: [
			{ type: 'do', imageUrl: example['crop-large'], text: 'Use one bottle, much larger than the format.', context: 'Raspberry Wine on Cellar, cropped by at least one edge.' },
			{ type: 'dont', imageUrl: example['crop-many'], text: 'Do not line up a few bottles or pick one out.', context: 'That is a wine list.' },
		] }],
		['image', { heading: 'The pattern', url: graphics.pattern.url, alt: 'Rows of Raspberry Wine bottles on Cellar, every other one upside down', caption: 'Rows of bottles, every other one turned over. For wrapping, linings and the backs of things, never behind text.' }],
		['icons', { heading: 'Icons', folderId: folders.icons, description: 'Material Symbols, Outlined, weight 400. In Ink. An icon joins a word only when it adds something.' }],
	]);
	await page('Voice & tone', 'voice-tone', 'Say what happens. Then stop.', null, [
		['rich_text', html('<p>We write like a colleague who knows the way: calm, precise and brief. The wine is in the name and the picture; it stays out of the sentences.</p>')],
		['do_dont', { heading: 'In the app', items: [
			{ type: 'do', text: 'Say what happened and what to do: “The file is larger than 50 MB. Upload a smaller one.”' },
			{ type: 'dont', text: 'Apologise and leave them there: “Oops! Something went wrong.”', alternativeLabel: 'The page was not saved. Try again.' },
			{ type: 'do', text: 'Name the action on the button: “Publish”.', context: 'The message afterwards uses the same word: “Published”.' },
			{ type: 'dont', text: 'Pour on the wine puns: “Uncork your brand!”', alternativeLabel: 'Create your brand manual.' },
		] }],
		['table', { heading: 'Our words', headers: ['We write', 'We do not write'], rows: [
			['Brandywine', 'BrandyWine, Brandy Wine, BW'],
			['brand manual', 'brand hub, brand portal'],
			['release', 'version, snapshot'],
			['readers', 'end users, consumers'],
		] }],
	]);
	await page('In use', 'in-use', 'The cover, the card and the bag.', { cardImage: use.poster.url }, [
		['image', { url: use.poster.url, alt: 'Two posters: a cropped bottle on Cellar with the words Open the manual, and a cropped bottle on Pearl', caption: 'Posters. One bottle, one logo and at most one line.' }],
		['cards', { heading: 'Print and screen', cards: [
			{ title: 'Slides', description: 'The first slide is a cover. The rest are Pearl.', imageUrl: use.slide.url },
			{ title: 'Business cards', description: 'Facts on the front, the bottle on the back.', imageUrl: use.cards.url },
			{ title: 'Release picture', description: 'The number is the headline.', imageUrl: use.release.url },
			{ title: 'Bag', description: 'The bottle alone, no name.', imageUrl: use.tote.url },
		] }],
		['download', { heading: 'Pictures', tags: 'application' }],
	]);

	await until('previews', async () => (await stack.sql(`SELECT count(*) FROM asset_jobs WHERE status <> 'ready'`))[0][0] === '0', 60_000);
	expectOk('publish', await admin.action('/admin/releases?/publish', { note: 'First edition', expected: '' }));

	// A small change after the release, so that Releases has something to show
	const voice = (await admin.json(`/api/manual/pages/${pages['voice-tone']}/blocks`))[0];
	await admin.json(`/api/manual/blocks/${voice.id}`, { method: 'PATCH', body: { config: html('<p>We write like a colleague who knows the way: calm, precise and brief. The wine is in the name and the picture; it stays out of the sentences. If a sentence works without a word, the word goes.</p>'), version: voice.version } });

	if (shots) await screenshots(admin, pages);
	else {
		console.log(`\nBrandywine demo: ${stack.url}\nAdmin: ${stack.url}/admin  ${account.email}  ${account.password}`);
		console.log(`Remove it: (cd '${stack.dir}' && docker compose down --volumes) && rm -r '${stack.dir}'`);
	}
} catch (e) {
	console.error(e, '\n', await stack.logs('app'));
	process.exitCode = 1;
	await stack.destroy();
}
if (shots && !process.exitCode) await stack.destroy();

/** Screenshots at twice the size with WebKit, saved as WebP into docs/assets/screenshots. */
async function screenshots(admin, pages) {
	const out = mkdtempSync(join(tmpdir(), 'brandywine-shots-'));
	const cookies = [...admin.jar].map(([name, value]) => ({ name, value }));
	const desktop = { width: 1280, height: 800 };
	const list = [
		{ name: 'manual-landing', path: '/', ...desktop },
		{ name: 'manual-logo', path: '/logo', ...desktop },
		{ name: 'manual-colors', path: '/colours', ...desktop },
		{ name: 'manual-typography', path: '/typography', ...desktop },
		{ name: 'manual-use', path: '/in-use', ...desktop },
		{ name: 'manual-phone', path: '/', width: 390, height: 844 },
		{ name: 'admin-editor', path: `/admin/manual/${pages['voice-tone']}`, ...desktop, admin: true,
			script: `[...document.querySelectorAll('button,[role=button]')].find((b) => /Do \\/ Don/.test(b.textContent) && !b.querySelector('button'))?.click()` },
		{ name: 'admin-assets', path: '/admin/assets', ...desktop, admin: true },
		{ name: 'admin-releases', path: '/admin/releases', ...desktop, admin: true },
	];
	writeFileSync(join(out, 'shots.json'), JSON.stringify({ base: stack.url, out, cookies, shots: list.map((s) => ({ admin: false, script: '', ...s })) }), { mode: 0o600 });
	try {
		execFileSync('swiftc', ['-O', join(REPO, 'scripts/demo/shoot.swift'), '-o', join(out, 'shoot')], { stdio: 'inherit' });
		execFileSync(join(out, 'shoot'), [join(out, 'shots.json')], { stdio: 'inherit' });
		const sharp = createRequire(join(REPO, 'worker/package.json'))('sharp');
		for (const { name, width } of list) {
			await sharp(join(out, `${name}.png`)).resize({ width: width === 390 ? 780 : 2000 }).webp({ quality: 86 })
				.toFile(join(REPO, `docs/assets/screenshots/${name}.webp`));
		}
	} finally {
		rmSync(out, { recursive: true, force: true });
	}
}
