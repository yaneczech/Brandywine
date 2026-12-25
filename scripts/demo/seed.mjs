/**
 * The demo brand of the README: a throwaway Brandywine installation with the
 * brand manual of Glyfontix (https://github.com/yaneczech/Glyfontix).
 *
 *   node scripts/demo/seed.mjs [path to the Glyfontix checkout] [--build] [--shots]
 *
 * --build  builds the app and worker images from this checkout first
 * --shots  takes the README screenshots (macOS, needs Xcode command line
 *          tools) and removes the installation again
 *
 * Without --shots the installation keeps running; its address, a login and
 * the command that removes it are printed at the end. The logo, pictures and
 * fonts are read from the Glyfontix checkout and are not copied to this
 * repository.
 */
import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { REPO, buildImages, client, createStack, until } from '../../tests/stack/lib.mjs';

const args = process.argv.slice(2);
const source = resolve(args.find((a) => !a.startsWith('--')) ?? join(REPO, '../Glyfontix'));
if (!existsSync(join(source, 'Design/glyfontix-symbol.svg'))) {
	console.error(`No Glyfontix checkout in ${source}. Clone https://github.com/yaneczech/Glyfontix and pass its path.`);
	process.exit(2);
}
const file = (path) => readFileSync(join(source, path));
const shots = args.includes('--shots');
if (args.includes('--build')) await buildImages();

// Glyfontix/LibraryTheme.swift and site/style.css
const C = {
	carbon: '#242423', graphite: '#333533', linen: '#E8EDDF', card: '#F4F6EF', alabaster: '#CFDBD5',
	coral: '#FF7247', deepCoral: '#C2461F', sun: '#F5CB5C', deepSun: '#9A7209',
};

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
	const folders = { logo: await folder('Logo', C.sun), app: await folder('Screenshots', C.deepCoral), icons: await folder('Icons', C.deepSun) };
	const symbol = file('Design/glyfontix-symbol.svg').toString();
	const upload = async (name, data, folderId, tags) => {
		const asset = await admin.upload(name, data, { folderId, tags });
		return { id: asset.id, url: `/uploads/${asset.storagePath}` };
	};
	const logo = {
		carbon: await upload('glyfontix-symbol-carbon.svg', symbol, folders.logo, ['logo']),
		linen: await upload('glyfontix-symbol-linen.svg', symbol.replaceAll(/fill="#242423"/g, `fill="${C.linen}"`), folders.logo, ['logo']),
		icon: await upload('glyfontix-app-icon.svg', file('site/favicon.svg'), folders.logo, ['logo', 'app icon']),
		png: await upload('glyfontix-app-icon-1024.png', file('Design/glyfontix-icon-1024.png'), folders.logo, ['logo', 'app icon']),
	};
	const app = {};
	for (const name of ['library', 'similar', 'pairing', 'compare', 'glyphs']) {
		app[name] = await upload(`glyfontix-${name}.png`, file(`Design/readme/screenshots/${name}.png`), folders.app, ['screenshot']);
	}
	for (const name of ['compass', 'folder-kanban', 'folder-sync', 'globe', 'handshake', 'landmark', 'microscope', 'palette', 'scan-search', 'zap']) {
		await upload(`${name}.svg`, file(`Design/readme/icons/${name}.svg`), folders.icons, ['icon']);
	}

	// ── Colours and type ───────────────────────────────────────────────────────
	const palette = async (name, swatches) => {
		const { id } = await post('/api/colors/palettes', { name });
		for (const [label, hex] of swatches) await post('/api/colors', { name: label, hex, paletteId: id });
	};
	await palette('Paper and ink', [['Carbon', C.carbon], ['Graphite', C.graphite], ['Alabaster Grey', C.alabaster], ['Soft Linen', C.linen], ['Card', C.card]]);
	await palette('Accents', [['Coral Glow', C.coral], ['Deep Coral', C.deepCoral], ['Tuscan Sun', C.sun], ['Deep Sun', C.deepSun]]);

	const font = async (name, path, role, foundry, axis, styles) => {
		const weights = [400, 500, 600, 700];
		const { id } = await post('/api/typography/fonts', {
			name, role, foundry, license: 'SIL Open Font License 1.1', weights, isVariable: true,
			variableAxes: [{ tag: 'wght', label: 'Weight', min: axis[0], max: axis[1], default: 400 }],
		});
		const form = new FormData();
		form.set('file', new File([file(path)], path.split('/').pop()));
		await admin.json(`/api/typography/fonts/${id}/files`, { method: 'POST', body: form });
		for (const [label, tag, size, lineHeight, weight] of styles) {
			await post(`/api/typography/fonts/${id}/styles`, { name: label, tag, size, lineHeight, weight, tracking: 0 });
		}
		return id;
	};
	const garamond = await font('EB Garamond', 'site/fonts/ebgaramond.woff2', 'display', 'Georg Duffner, Octavio Pardo', [400, 800],
		[['Display', 'h1', 72, 1.02, 500], ['Heading', 'h2', 48, 1.02, 500]]);
	const inter = await font('Inter', 'site/fonts/inter.woff2', 'body', 'Rasmus Andersson', [100, 900],
		[['Subheading', 'h3', 19, 1.3, 600], ['Lead', 'p', 20, 1.5, 400], ['Text', 'p', 16, 1.5, 400], ['Small', 'small', 14, 1.5, 400]]);

	// ── Brand ──────────────────────────────────────────────────────────────────
	expectOk('welcome', await admin.action('/admin/welcome?/finish', {
		name: 'Glyfontix', primaryColor: C.deepCoral, language: 'en', accessMode: 'public', logoPath: logo.carbon.url,
	}));
	await admin.json('/api/settings', { method: 'PATCH', body: {
		systemName: 'Glyfontix', logoPath: logo.carbon.url, logoDarkPath: logo.linen.url, faviconPath: logo.icon.url,
		manualThemeMode: 'toggle', manualNumbering: true, manualBorderRadius: 14,
		manualBackgroundColor: C.linen, manualSurfaceColor: C.card, manualTextColor: C.carbon, manualMutedColor: '#565952', manualAccentColor: C.deepCoral,
		manualBackgroundColorDark: C.carbon, manualSurfaceColorDark: C.graphite, manualTextColorDark: C.linen, manualMutedColorDark: '#B4B9AD', manualAccentColorDark: C.coral,
		manualHeadingFontId: garamond, manualBodyFontId: inter,
	} });

	// ── Pages ──────────────────────────────────────────────────────────────────
	const html = (text) => ({ content: [{ type: 'text', html: text }] });
	const addBlocks = async (pageId, blocks) => {
		for (const [type, config] of blocks) await post(`/api/manual/pages/${pageId}/blocks`, { type, config });
	};
	const pages = {};
	const page = async (title, slug, description, blocks, extra) => {
		const { id } = await post('/api/manual/pages', { title, slug, description });
		if (extra) await admin.json(`/api/manual/pages/${id}`, { method: 'PATCH', body: extra });
		await addBlocks(id, blocks);
		pages[slug] = id;
	};
	const landing = (await admin.json('/api/manual/pages')).find((p) => p.isLanding);
	await admin.json(`/api/manual/pages/${landing.id}`, { method: 'PATCH', body: { title: 'Glyfontix', description: 'The font manager you deserve and desire. This is how it looks, reads and behaves.' } });
	await addBlocks(landing.id, [['rich_text', html('<p>Glyfontix is a free, open font manager for macOS. Its brand does what the app does: it puts <strong>the type itself</strong> first and keeps everything else quiet.</p>')]]);

	await page('Logo', 'logo', 'One symbol, one colour, plenty of air.', [
		['logo_spec', { logoUrl: logo.carbon.url, logoDarkUrl: logo.linen.url, clearspace: 1, minSizePx: 20, minSizeMm: 6, description: 'The symbol is the G of Glyfontix. Set it in Carbon on light grounds and in Soft Linen on dark ones. Never outline, tilt or recolour it.' }],
		['logo_download', { heading: 'Download', minSizePx: 20, minSizeMm: 6, variants: [
			{ label: 'App icon', url: logo.icon.url, background: C.linen, files: [{ label: 'PNG 1024', url: logo.png.url }] },
			{ label: 'Carbon', url: logo.carbon.url, background: C.linen },
			{ label: 'Soft Linen', url: logo.linen.url, background: C.carbon },
		] }],
	], { cardImage: logo.icon.url });
	await page('Colours', 'colours', 'Paper, ink and two warm accents.', [
		['colors', { source: 'all' }],
		['contrast_checker', { heading: 'Check a combination', foreground: C.deepCoral, background: C.card }],
	]);
	await page('Typography', 'typography', 'A bookish serif to speak, a plain sans to explain.', [
		['typography', { heading: 'Typefaces' }],
		['text_styles', { heading: 'Text styles' }],
	]);
	await page('Voice & tone', 'voice-tone', 'How Glyfontix talks to designers.', [
		['rich_text', html('<p>We write as one designer to another: plainly, precisely and without selling. The type does the showing off.</p>')],
		['do_dont', { items: [
			{ type: 'do', text: 'Name the thing: “Switch on only the Bold.”', context: 'Say what happens and to what.' },
			{ type: 'dont', text: 'Promise a feeling: “Unleash your typography.”', alternativeLabel: 'Find the right typeface in seconds.' },
			{ type: 'do', text: 'Give the reason: “Matching x-height, italics available.”', context: 'A suggestion without a reason is only an opinion.' },
			{ type: 'dont', text: 'Call a finding an error when it may be intended.', alternativeLabel: 'A place worth a look.' },
		] }],
	]);
	await page('Product images', 'product-images', 'The app, always with real type.', [
		['image', { url: app.library.url, alt: 'The Glyfontix library: every card is a live specimen of the font', caption: 'The library in light mode is the lead picture.' }],
		['cards', { heading: 'Supporting pictures', cards: [
			{ title: 'Pairing', description: 'Suggestions with their reasons.', imageUrl: app.pairing.url },
			{ title: 'Similar', description: 'The closest families you already own.', imageUrl: app.similar.url },
			{ title: 'Glyphs', description: 'Every glyph, up close.', imageUrl: app.glyphs.url },
		] }],
	], { cardImage: app.library.url });
	await page('Downloads', 'downloads', 'Logos, screenshots and icons for press and partners.', [
		['download', { heading: 'Logo files', tags: 'logo' }],
		['download', { heading: 'Screenshots', tags: 'screenshot' }],
	]);

	await until('previews', async () => (await stack.sql(`SELECT count(*) FROM asset_jobs WHERE status <> 'ready'`))[0][0] === '0', 60_000);
	expectOk('publish', await admin.action('/admin/releases?/publish', { note: 'First edition', expected: '' }));

	// A small change after the release, so that Releases has something to show
	const voice = (await admin.json(`/api/manual/pages/${pages['voice-tone']}/blocks`))[0];
	await admin.json(`/api/manual/blocks/${voice.id}`, { method: 'PATCH', body: { config: html('<p>We write as one designer to another: plainly, precisely and without selling. The type does the showing off; the words help you choose.</p>'), version: voice.version } });

	if (shots) await screenshots(admin, pages);
	else {
		console.log(`\nGlyfontix demo: ${stack.url}\nAdmin: ${stack.url}/admin  ${account.email}  ${account.password}`);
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
