/** K1–K8 on a running installation (see run.mjs). */
import { randomBytes } from 'node:crypto';
import { readdirSync, readFileSync, writeFileSync, cpSync } from 'node:fs';
import { join } from 'node:path';
import { client, createStack, mp4, pdf, png, reporter, setupAdmin, sha256, svg, until } from './lib.mjs';

const richText = (html) => ({ content: [{ type: 'text', html }] });

export default async function acceptance() {
	const t = reporter('acceptance');
	const stack = await createStack('acceptance');
	try {
		await stack.up();
		const { admin, account } = await setupAdmin(stack);
		const jobs = (id) => stack.sql(`SELECT kind, status, attempts FROM asset_jobs WHERE asset_id = '${id}' ORDER BY kind`);
		const processed = (id, timeout) => until(`the outputs of ${id}`, async () => {
			const rows = await jobs(id);
			if (rows.some(([, status]) => status === 'failed')) throw new Error(JSON.stringify(rows));
			return rows.length > 0 && rows.every(([, status]) => status === 'ready') && admin.json(`/api/assets/${id}`);
		}, timeout);

		await t.scenario('K1 First start', async () => {
			const first = await admin.json('/api/colors/palettes', { method: 'POST', body: { name: 'First' } });
			t.check('the first palette can be created while there is none', first.order === 0, JSON.stringify(first));
			await admin.json(`/api/colors/palettes/${first.id}`, { method: 'DELETE' });
			const wizard = () => admin.action('/admin/welcome?/finish', {
				name: 'Stack Brand', primaryColor: '#92234A', language: 'en', accessMode: 'public', sample: 'yes',
			});
			const results = await Promise.all([wizard(), wizard()]);
			const counts = () => stack.sql('SELECT (SELECT count(*) FROM manual_pages), (SELECT count(*) FROM manual_blocks), (SELECT count(*) FROM color_palettes)');
			const once = await counts();
			results.push(await wizard());
			t.check('the wizard finishes, also when repeated', results.every((r) => r.type === 'success'), JSON.stringify(results));
			t.check('repeating it creates no second example manual', String(await counts()) === String(once) && Number(once[0][0]) > 0, `${once} → ${await counts()}`);
			t.check('setup is closed after the first account', await client(stack.url).status('/admin/setup') === 403);
			t.check('the manual opens for a visitor', await client(stack.url).status('/') === 200);
		});

		const files = {};
		await t.scenario('K3 Upload, preview, download', async () => {
			const samples = {
				'mark.png': png(640, 360, [146, 35, 74]),
				'logo.svg': svg('#92234A'),
				'guide.pdf': pdf('Brandywine'),
				'intro.mp4': mp4(stack),
			};
			await Promise.all(Object.entries(samples).map(async ([name, data]) => {
				const uploaded = await admin.upload(name, data, { tags: ['stack'] });
				const asset = await processed(uploaded.id);
				files[name] = { ...asset, sha: sha256(data) };
				const preview = asset.thumbnailPath ? await admin.request(`/uploads/${asset.thumbnailPath}`) : null;
				const size = preview ? (await preview.arrayBuffer()).byteLength : 0;
				t.check(`${name}: the worker made a preview`, preview?.status === 200 && preview.headers.get('content-type')?.startsWith('image/') && size > 0, `${asset.thumbnailPath} → ${preview?.status}`);
				t.check(`${name}: the download is the original, byte for byte`, sha256(await admin.bytes(`/api/assets/${asset.id}/download`)) === sha256(data));
			}));
			const mark = files['mark.png'];
			await admin.json(`/api/assets/${mark.id}/convert`, { method: 'POST', body: { format: 'webp' } });
			const converted = await until('the WebP conversion', async () => (await admin.json(`/api/assets/${mark.id}`)).convertedPaths?.webp);
			t.check('a conversion on request arrives', await admin.status(`/uploads/${converted}`) === 200, converted);
			t.check('the same file is refused as a duplicate', await admin.upload('copy.png', samples['mark.png']).then(() => false, (e) => e.message.includes('409')));
		});

		await t.scenario('K3 Brand fonts', async () => {
			const form = new FormData();
			form.set('file', new File([randomBytes(64)], 'brand.woff2'));
			const font = await admin.json('/api/typography/fonts', { method: 'POST', body: { name: 'Stack Sans' } });
			const file = await admin.json(`/api/typography/fonts/${font.id}/files`, { method: 'POST', body: form });
			const seen = () => client(stack.url).status(`/uploads/${file.storagePath}`);
			const heading = (id) => admin.json('/api/settings', { method: 'PATCH', body: { manualHeadingFontId: id } });
			t.check('a font the manual does not use stays private', await seen() === 403);
			await heading(font.id);
			t.check('readers get the font the manual is set in', await seen() === 200);
			await heading(null);
			t.check('… and no longer when it is not used', await seen() === 403);
		});

		await t.scenario('K3 Worker and queue outages', async () => {
			await stack.compose('stop', '--timeout', '5', 'worker');
			const waiting = await admin.upload('waiting.png', png(200, 200, [1, 2, 3]));
			const health = await admin.json('/api/diagnostics/media');
			t.check('diagnostics say the worker stopped', JSON.stringify(health).includes('worker_stopped') || health.worker?.running === false, JSON.stringify(health));
			t.check('the original is available while the worker is down', await admin.status(`/api/assets/${waiting.id}/download`) === 200);

			await stack.compose('stop', '--timeout', '5', 'redis');
			const started = Date.now();
			const lost = await admin.upload('no-redis.png', png(200, 200, [4, 5, 6]), { timeout: 15_000 }).catch((e) => e);
			t.check('an upload succeeds while Redis is down', !(lost instanceof Error), lost.message);
			t.check('… and does not keep the editor waiting', Date.now() - started < 8_000, `${Date.now() - started} ms`);

			await stack.compose('up', '-d', '--no-build', '--no-deps', 'redis', 'worker');
			t.check('the waiting upload is processed after the restart', Boolean((await processed(waiting.id)).thumbnailPath));
			const [row] = await stack.sql(`SELECT id FROM assets WHERE filename = 'no-redis.png'`);
			t.check('the upload made without Redis is processed too', Boolean(row && (await processed(row[0])).thumbnailPath));
			t.check('each output has one job', (await stack.sql('SELECT asset_id FROM asset_jobs GROUP BY asset_id, kind HAVING count(*) > 1')).length === 0);
			await stack.ready();
		});

		let page; let block; let colour;
		const state = async (reader = client(stack.url)) => {
			const [html, markdown, tokens, mcp, download] = await Promise.all([
				reader.text('/release-test'), reader.text('/api/manual/export.md'), reader.text('/api/brand/tokens.json'),
				reader.mcp('get_colors'), reader.status(`/api/assets/${files['guide.pdf'].id}/download`),
			]);
			return { html, markdown, tokens, mcp: mcp.text, download };
		};
		const shows = (s, text, hex) => s.html.includes(text) && s.markdown.includes(text) && s.tokens.toLowerCase().includes(hex) && s.mcp.toLowerCase().includes(hex);
		const releaseIds = async () => (await stack.sql('SELECT id FROM releases ORDER BY id')).map(([id]) => id);
		const publish = async () => admin.action('/admin/releases?/publish', { note: 'stack', expected: (await releaseIds()).at(-1) ?? '' });
		const save = async (changes) => { block = await admin.json(`/api/manual/blocks/${block.id}`, { method: 'PATCH', body: { version: block.version, ...changes } }); };

		await t.scenario('K7 Publish A, publish B, return to A', async () => {
			const palette = await admin.json('/api/colors/palettes', { method: 'POST', body: { name: 'Release' } });
			colour = await admin.json('/api/colors', { method: 'POST', body: { name: 'Signal', hex: '#0a1b2c', paletteId: palette.id } });
			page = await admin.json('/api/manual/pages', { method: 'POST', body: { title: 'Release test', slug: 'release-test' } });
			block = await admin.json(`/api/manual/pages/${page.id}/blocks`, { method: 'POST', body: { type: 'rich_text', config: richText('<p>Edition alpha</p>') } });
			const downloads = await admin.json(`/api/manual/pages/${page.id}/blocks`, { method: 'POST', body: { type: 'download', config: { tags: 'stack' } } });

			const a = await publish();
			t.check('release A is published', a.type === 'success', JSON.stringify(a));
			const seenA = await state();
			t.check('page, Markdown, tokens and MCP show A', shows(seenA, 'Edition alpha', '#0a1b2c'), JSON.stringify({ ...seenA, html: seenA.html.includes('Edition alpha'), markdown: seenA.markdown.includes('Edition alpha') }));
			t.check('the published file can be downloaded', seenA.download === 200, seenA.download);

			await save({ config: richText('<p>Edition beta</p>') });
			await admin.json(`/api/colors/${colour.id}`, { method: 'PATCH', body: { name: 'Signal', hex: '#d0e1f2' } });
			await admin.json(`/api/manual/blocks/${downloads.id}`, { method: 'PATCH', body: { version: downloads.version, enabled: false } });
			t.check('draft changes stay invisible to readers', JSON.stringify(await state()) === JSON.stringify(seenA) || shows(await state(), 'Edition alpha', '#0a1b2c'));

			const b = await publish();
			const seenB = await state();
			t.check('release B is published everywhere at once', b.type === 'success' && shows(seenB, 'Edition beta', '#d0e1f2') && !seenB.html.includes('Edition alpha'), JSON.stringify(b));
			t.check('the file B no longer offers is refused', [401, 403].includes(seenB.download), seenB.download);

			const [first, second] = await releaseIds();
			const back = await admin.action('/admin/releases?/rollback', { target: first, expected: second, note: '' });
			const seenAgain = await state();
			t.check('returning to A restores all outputs', back.type === 'success' && shows(seenAgain, 'Edition alpha', '#0a1b2c') && seenAgain.download === 200, JSON.stringify(back));
			t.check('the draft keeps the newer work', (await admin.json(`/api/manual/pages/${page.id}/blocks`)).some((x) => JSON.stringify(x.config).includes('Edition beta')));
		});

		await t.scenario('K5 Two tabs edit one block', async () => {
			const stale = block.version;
			await save({ config: richText('<p>First tab</p>') });
			const second = await admin.request(`/api/manual/blocks/${block.id}`, { method: 'PATCH', body: { version: stale, config: richText('<p>Second tab</p>') } });
			const conflict = await second.json();
			t.check('the second tab gets a conflict with the stored version', second.status === 409 && JSON.stringify(conflict.current?.config).includes('First tab'), JSON.stringify(conflict));
		});

		await t.scenario('K6 Colour names that collide', async () => {
			const palette = await admin.json('/api/colors/palettes', { method: 'POST', body: { name: 'Blues' } });
			for (const [name, hex] of [['Dark Blue', '#00112a'], ['dark-blue', '#00112b']]) {
				await admin.json('/api/colors', { method: 'POST', body: { name, hex, paletteId: palette.id } });
			}
			const tokens = (await admin.text('/api/brand/tokens.json')).toLowerCase();
			t.check('tokens keep both colours', tokens.includes('#00112a') && tokens.includes('#00112b'));
		});

		await t.scenario('K2 Who sees what', async () => {
			const people = { visitor: client(stack.url), admin };
			for (const role of ['editor', 'member']) {
				const login = { email: `${role}@stack.test`, password: randomBytes(12).toString('hex') };
				await admin.json('/api/users', { method: 'POST', body: { ...login, name: role, role } });
				people[role] = client(stack.url);
				await people[role].login(login.email, login.password);
			}
			const preview = `/uploads/${files['guide.pdf'].thumbnailPath}`;
			const original = `/api/assets/${files['guide.pdf'].id}/download`;
			const outputs = {
				page: (who) => who.status('/release-test'), preview: (who) => who.status(preview), original: (who) => who.status(original),
				markdown: (who) => who.status('/api/manual/export.md'), 'llms.txt': (who) => who.status('/llms.txt'), tokens: (who) => who.status('/api/brand/tokens.json'),
				MCP: async (who) => { const r = await who.mcp('list_pages'); return r.status === 200 && r.text.includes('release-test') ? 200 : 403; },
			};
			const expectAccess = async (mode, allowed) => {
				for (const [name, who] of Object.entries(people)) {
					const seen = Object.fromEntries(await Promise.all(Object.entries(outputs).map(async ([k, f]) => [k, await f(who)])));
					const expected = allowed.includes(name);
					t.check(`${mode}: ${name} ${expected ? 'reads everything' : 'reads nothing'}`, Object.values(seen).every((s) => (s === 200) === expected), JSON.stringify(seen));
				}
			};
			const setMode = (body) => admin.json('/api/settings', { method: 'PATCH', body });
			await expectAccess('public', ['visitor', 'member', 'editor', 'admin']);

			await setMode({ accessMode: 'password', accessPassword: 'stack-manual-password' });
			await expectAccess('password', ['editor', 'admin']);
			await people.visitor.action('/access', { password: 'stack-manual-password', returnTo: '/' });
			await expectAccess('password entered by the visitor', ['visitor', 'editor', 'admin']);

			await setMode({ accessMode: 'email_whitelist', emailWhitelist: ['member@stack.test'] });
			await expectAccess('allowlist', ['member', 'editor', 'admin']);

			await setMode({ accessMode: 'token' });
			await expectAccess('share link not opened', ['editor', 'admin']);
			const link = await admin.json('/api/share-links', { method: 'POST', body: { days: 1 } });
			await people.visitor.request(link.path);
			await expectAccess('share link', ['visitor', 'editor', 'admin']);

			const ids = await releaseIds();
			await admin.action('/admin/releases?/rollback', { target: ids[1], expected: ids.at(-1), note: '' });
			await admin.json(`/api/share-links/${link.id}`, { method: 'DELETE' });
			await expectAccess('share link revoked, after returning to another release', ['editor', 'admin']);
			t.check('a member cannot publish', (await people.member.action('/admin/releases?/publish', { expected: '' })).type !== 'success');
			t.check('an editor cannot publish', (await people.editor.action('/admin/releases?/publish', { expected: '' })).type !== 'success');
			await setMode({ accessMode: 'public' });
		});

		await t.scenario('K4 Backup while working, restore', async () => {
			const fingerprint = async () => ({
				rows: String(await stack.sql('SELECT (SELECT count(*) FROM assets), (SELECT count(*) FROM manual_pages), (SELECT count(*) FROM manual_blocks), (SELECT count(*) FROM users), (SELECT count(*) FROM releases)')),
				draft: sha256(JSON.stringify(await admin.json(`/api/manual/pages/${page.id}/blocks`))),
				reader: sha256(JSON.stringify(await client(stack.url).text('/api/manual/export.md'))),
			});
			// Uploads keep arriving during the backup
			let busy = true; let n = 0;
			const uploading = (async () => { while (busy) { n += 1; await admin.upload(`busy-${n}.png`, png(64, 64, [n % 256, 90, 90])); } })();
			const { stdout } = await stack.cli(['backup', 'backups/working']);
			busy = false;
			await uploading;
			t.check('a backup finishes while files are uploaded', stdout.includes('Backup created'), stdout);
			const manifest = readFileSync(join(stack.dir, 'backups/working/manifest.txt'), 'utf8');
			t.check('the manifest names both images and the schema', /^app_image=sha256:/m.test(manifest) && /^worker_image=sha256:/m.test(manifest) && /^migration_count=[1-9]/m.test(manifest), manifest);

			await stack.cli(['backup', 'backups/quiet']);
			const before = await fingerprint();
			// Newer work, including a release the backup knows nothing about
			await save({ config: richText('<p>After the backup</p>') });
			await admin.upload('after.png', png(80, 80, [9, 9, 200]));
			t.check('a release is published after the backup', (await publish()).type === 'success');

			cpSync(join(stack.dir, 'backups/quiet'), join(stack.dir, 'backups/damaged'), { recursive: true });
			const archive = join(stack.dir, 'backups/damaged/uploads.tar.gz');
			writeFileSync(archive, readFileSync(archive).subarray(0, 2000));
			const newer = await fingerprint();
			const refused = await stack.cli(['restore', 'backups/damaged', '--yes'], { allowFailure: true });
			t.check('a damaged backup is refused before anything changes', refused.code !== 0 && String(Object.values(await fingerprint())) === String(Object.values(newer)), refused.out);

			const started = Date.now();
			const restored = await stack.cli(['restore', 'backups/quiet', '--yes'], { allowFailure: true });
			if (!t.check('the backup is restored', restored.code === 0, restored.out.slice(-1500))) return;
			console.log(`    # restored in ${((Date.now() - started) / 1000).toFixed(1)} s`);
			await stack.ready();
			await admin.login(account.email, account.password);
			const after = await fingerprint();
			t.check('pages, files, users and releases are as they were', JSON.stringify(after) === JSON.stringify(before), `${JSON.stringify(before)}\n${JSON.stringify(after)}`);
			t.check('files are intact', sha256(await admin.bytes(`/api/assets/${files['guide.pdf'].id}/download`)) === files['guide.pdf'].sha);
			const schemas = await stack.sql(`SELECT nspname FROM pg_namespace WHERE nspname LIKE 'brandywine_release_%' AND nspname NOT IN (SELECT schema_name FROM releases)`);
			t.check('no release from after the backup is left over', schemas.length === 0, String(schemas));
			const again = await publish();
			t.check('publishing works after the restore', again.type === 'success', JSON.stringify(again));

			await stack.cli(['restore', 'backups/working', '--yes']);
			const missing = [];
			await admin.login(account.email, account.password);
			for (const [id] of await stack.sql('SELECT id FROM assets')) if (await admin.status(`/api/assets/${id}/download`) !== 200) missing.push(id);
			t.check('the backup made while uploading has every file it lists', missing.length === 0, String(missing));
			t.check('safety backups are kept', readdirSync(join(stack.dir, 'backups')).filter((d) => d.startsWith('pre-restore-')).length === 2);
		});

		await t.scenario('K8 Unreachable webhook', async () => {
			await admin.json('/api/webhooks', { method: 'POST', body: { url: 'https://nowhere.invalid/hook', events: ['page.saved'] } });
			const at = Date.now();
			const pageB = await admin.json('/api/manual/pages', { method: 'POST', body: { title: 'Release test', slug: 'release-test-2' } });
			t.check('an unreachable webhook does not slow the editor down', Boolean(pageB.id) && Date.now() - at < 3_000, `${Date.now() - at} ms`);
			t.check('the failure is recorded', await until('the failed delivery', async () => (await stack.sql('SELECT last_status FROM webhooks'))[0]?.[0] === '0', 30_000).catch(() => false));
			const pages = await admin.mcp('get_page', { title: 'Release test' });
			t.check('MCP lists candidates for an ambiguous title', pages.text.includes(page.id) && pages.text.includes(pageB.id), pages.text);
		});

		const ok = t.finish();
		if (!ok) console.log(await stack.logs('app', 'worker'));
		return ok;
	} catch (e) {
		t.check('the installation starts', false, e.stack);
		console.log(await stack.logs());
		return t.finish();
	} finally {
		await stack.destroy();
	}
}
