/**
 * K10: response sizes and times with 100 pages, 1,000 blocks and 10,000 files.
 * Prints the median and 95th percentile of 30 requests after a warm-up. Times
 * depend on the computer, so only sizes — which show a query that loads the
 * whole library — and a very generous ceiling can fail the run.
 */
import { client, createStack, reporter, setupAdmin } from './lib.mjs';

const RUNS = 30;
const CEILING_MS = 3_000;

const SEED = `
INSERT INTO folders (id, name, path) VALUES ('perf-folder', 'Gallery', '/gallery');
INSERT INTO assets (id, filename, mime, size, storage_path, folder_id, tags)
	SELECT 'perf-a-' || n, 'file-' || n || '.png', 'image/png', 1000, 'assets/perf/file-' || n || '.png',
		CASE WHEN n <= 20 THEN 'perf-folder' END, '[]' FROM generate_series(1, 10000) n;
INSERT INTO manual_pages (id, title, slug, sort_order)
	SELECT 'perf-p-' || n, 'Page ' || n, 'perf-' || n, n * 10 FROM generate_series(1, 100) n;
INSERT INTO manual_blocks (id, page_id, type, sort_order, config)
	SELECT 'perf-b-' || p || '-' || b, 'perf-p-' || p, 'rich_text', b * 10,
		jsonb_build_object('content', jsonb_build_array(jsonb_build_object('type', 'text', 'html', '<p>' || repeat('Use the logo with care. ', 20) || '</p>')))
	FROM generate_series(1, 100) p, generate_series(1, 10) b WHERE NOT (p = 1 AND b = 10);
INSERT INTO manual_blocks (id, page_id, type, sort_order, config)
	VALUES ('perf-gallery', 'perf-p-1', 'image_gallery', 100, '{"folderId":"perf-folder"}');
ANALYZE;`;

export default async function performance() {
	const t = reporter('performance');
	const stack = await createStack('performance');
	try {
		await stack.up();
		const { admin } = await setupAdmin(stack);
		await admin.action('/admin/welcome?/finish', { name: 'Large Brand', primaryColor: '#92234A', language: 'en', accessMode: 'public', sample: 'no' });
		const reader = client(stack.url);
		/** Length of a page that must load; an error page would look very fast. */
		const load = async (who, path) => {
			const res = await who.request(path);
			const text = await res.text();
			if (res.status !== 200) throw new Error(`${path} → ${res.status}: ${text.replace(/<[^>]+>|\s+/g, ' ').slice(-300)}`);
			return text.length;
		};
		const colours = () => reader.mcp('get_colors').then((r) => r.text.length);
		const coloursBefore = await colours();
		await stack.sql(SEED);
		const release = await admin.action('/admin/releases?/publish', { note: 'large', expected: '', confirm: 'yes' });
		console.log(`    # publishing: ${release.type}`);

		const requests = {
			'page with a gallery of 20': () => load(reader, '/perf-1'),
			'page with text': () => load(reader, '/perf-50'),
			'MCP get_colors': colours,
			'MCP get_page': () => reader.mcp('get_page', { path: '/perf-50' }).then((r) => r.text.length),
			'MCP search': () => reader.mcp('search', { query: 'logo' }).then((r) => r.text.length),
			'whole manual as Markdown': () => load(reader, '/api/manual/export.md'),
			'library search in the file picker': () => load(admin, '/api/assets?q=file-77&limit=60'),
			'admin library page': () => load(admin, '/admin/assets'),
		};
		const size = {};
		for (const [name, run] of Object.entries(requests)) {
			for (let i = 0; i < 3; i++) size[name] = await run();
			const times = [];
			for (let i = 0; i < RUNS; i++) { const at = globalThis.performance.now(); await run(); times.push(globalThis.performance.now() - at); }
			times.sort((a, b) => a - b);
			const [median, p95] = [times[Math.floor(RUNS / 2)], times[Math.ceil(RUNS * 0.95) - 1]];
			t.check(`${name}: median ${median.toFixed(0)} ms, p95 ${p95.toFixed(0)} ms, ${(size[name] / 1024).toFixed(1)} KB`, p95 < CEILING_MS);
		}
		t.check('get_colors does not grow with the library', await colours() === coloursBefore, `${coloursBefore} → ${await colours()}`);
		const gallery = await reader.text('/perf-1');
		t.check('the gallery page carries its 20 files and no others', gallery.includes('file-20.png') && !gallery.includes('file-21.png'));

		// The library reaches every file, not only the newest ones
		await stack.sql(`UPDATE assets SET created_at = now() - interval '2 years' WHERE id = 'perf-a-1' OR folder_id IS NOT NULL;
			UPDATE assets SET filename = 'Žlutý štítek 100%.jpg', mime = 'image/jpeg', tags = '["léto"]' WHERE id = 'perf-a-1'`);
		const find = async (query) => admin.json(`/api/assets?${new URLSearchParams(query)}`);
		for (const q of ['žlutý', '100%', 'JPG', 'LÉTO']) {
			const found = await find({ q });
			t.check(`search "${q}" finds the oldest file`, found.total === 1 && found.data[0].id === 'perf-a-1', JSON.stringify(found).slice(0, 300));
		}
		t.check('a folder lists its old files', (await find({ folder: 'perf-folder' })).total === 20);
		t.check('a tag lists its files', (await find({ tag: 'léto' })).total === 1);
		t.check('types count the whole library', (await find({ type: 'image' })).total === 10_000 && (await find({ type: 'video' })).total === 0);
		const pages = await Promise.all([1, 2, 100].map((page) => find({ sort: 'name', limit: 100, page })));
		t.check('pages do not repeat files', new Set(pages.flatMap((p) => p.data.map((a) => a.id))).size === 300);
		const view = await admin.text('/admin/assets?folder=perf-folder');
		t.check('the library page opens an old folder', view.includes('file-20.png') && !view.includes('file-9999.png'));
		const long = await admin.text('/admin/assets?show=400');
		t.check('"Load more" adds files', (long.match(/filename:"/g) ?? []).length === 400, (long.match(/filename:"/g) ?? []).length);
		const full = await admin.text('/admin/assets?show=5200');
		t.check('at its limit the library asks to narrow the list instead of offering more', full.includes('Only the first 5000 files') && !/Load \d+ more/.test(full));

		const ok = t.finish();
		if (!ok) console.log(await stack.logs('app'));
		return ok;
	} catch (e) {
		t.check('the suite ran to the end', false, e.stack);
		console.log(await stack.logs('app'));
		return t.finish();
	} finally {
		await stack.destroy();
	}
}
