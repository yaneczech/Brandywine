/** K4: from the previous release to this checkout, and back from its backup. */
import { readFileSync } from 'node:fs';
import { client, createStack, png, reporter, setupAdmin, sha256, until, APP_IMAGE, WORKER_IMAGE, CURRENT } from './lib.mjs';

const PREVIOUS = process.env.STACK_PREVIOUS_VERSION ?? '0.3.0';
/** Every migration in this checkout; a release may bring none. */
const MIGRATIONS = JSON.parse(readFileSync(new URL('../../app/drizzle/migrations/meta/_journal.json', import.meta.url), 'utf8')).entries.length;

/** Lines that differ, for the failure message. */
function changes(before, after) {
	return Object.keys(before).flatMap((path) => {
		const [a, b] = [before[path].split('\n'), after[path].split('\n')];
		return [...a.filter((l) => !b.includes(l)).map((l) => `${path} - ${l}`), ...b.filter((l) => !a.includes(l)).map((l) => `${path} + ${l}`)];
	}).join('\n');
}

export default async function upgrade() {
	const t = reporter(`upgrade from ${PREVIOUS}`);
	const stack = await createStack('upgrade', {
		version: PREVIOUS, appImage: 'ghcr.io/yaneczech/brandywine', workerImage: 'ghcr.io/yaneczech/brandywine-worker',
	});
	try {
		await stack.up();
		const { admin, account } = await setupAdmin(stack);
		await admin.action('/admin/welcome?/finish', { name: 'Upgrade Brand', primaryColor: '#335577', language: 'cs', accessMode: 'public', sample: 'yes' });
		const data = png(300, 200, [10, 120, 60]);
		const asset = await admin.upload('before.png', data);
		await until('the preview', async () => (await admin.json(`/api/assets/${asset.id}`)).thumbnailPath);
		const published = await admin.action('/admin/releases?/publish', { note: PREVIOUS, expected: '' });
		t.check(`${PREVIOUS} is set up and published`, published.type === 'success', JSON.stringify(published));

		const outputs = async () => {
			const reader = client(stack.url);
			const [markdown, tokens] = await Promise.all(['/api/manual/export.md', '/api/brand/tokens.json'].map((path) => reader.text(path)));
			// The brand's own content. Typofix rules close the export and may change
			// between versions on purpose; such a change belongs in the changelog.
			const rules = markdown.indexOf('- Rule set:');
			return { markdown: rules === -1 ? markdown : markdown.slice(0, markdown.lastIndexOf('\n## ', rules)), tokens };
		};
		const migrations = async () => Number((await stack.sql('SELECT count(*) FROM drizzle.__drizzle_migrations'))[0][0]);
		const before = await outputs();
		await stack.cli(['backup', 'backups/previous']);

		await t.scenario('Update', async () => {
			await stack.switchTo({ BRANDYWINE_IMAGE: APP_IMAGE, BRANDYWINE_WORKER_IMAGE: WORKER_IMAGE, BRANDYWINE_VERSION: CURRENT });
			t.check('the session survives the update', await admin.status('/admin') === 200);
			t.check('migrations are complete after the update', await migrations() === MIGRATIONS, `${await migrations()} of ${MIGRATIONS}`);
			t.check('readers get the same content', JSON.stringify(await outputs()) === JSON.stringify(before), changes(before, await outputs()));
			t.check('the original is intact', sha256(await admin.bytes(`/api/assets/${asset.id}/download`)) === sha256(data));
			const next = await admin.upload('after.png', png(120, 120, [200, 10, 10]));
			t.check('the new worker makes previews', Boolean(await until('the preview', async () => (await admin.json(`/api/assets/${next.id}`)).thumbnailPath)));
			const [[current]] = await stack.sql('SELECT max(id) FROM releases');
			const release = await admin.action('/admin/releases?/publish', { note: 'after', expected: current });
			t.check('publishing works after the update', release.type === 'success', JSON.stringify(release));
		});

		await t.scenario('Restore the backup of the previous version', async () => {
			const restored = await stack.cli(['restore', 'backups/previous', '--yes'], { allowFailure: true });
			if (!t.check('the older backup is restored and migrated', restored.code === 0, restored.out.slice(-2500))) return;
			await admin.login(account.email, account.password);
			t.check('migrations are complete after the restore', await migrations() === MIGRATIONS, `${await migrations()} of ${MIGRATIONS}`);
			t.check('readers get the content of the backup', JSON.stringify(await outputs()) === JSON.stringify(before), changes(before, await outputs()));
			await admin.json('/api/manual/pages', { method: 'POST', body: { title: 'Restored', slug: 'restored' } });
			const release = await admin.action('/admin/releases?/publish', { note: 'restored', expected: (await stack.sql('SELECT max(id) FROM releases'))[0][0] });
			t.check('publishing works after the restore', release.type === 'success', JSON.stringify(release));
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
