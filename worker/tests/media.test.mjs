// Runs against the compiled modules: `npm test` builds dist/ first.
// Covers K3: durable tracking, idempotent re-delivery, result write inside the
// job, reconciliation after Redis/worker loss, and originals never overwritten.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

let uploadDir;
let media;
let derivedPath;

before(async () => {
	uploadDir = await mkdtemp(join(tmpdir(), 'bw-media-'));
	process.env.UPLOAD_DIR = uploadDir;
	media = await import('../dist/media.js');
	({ derivedPath } = await import('../dist/processors/pathGuard.js'));
});

after(async () => {
	await rm(uploadDir, { recursive: true, force: true });
});

/** In-memory asset_jobs + assets with the same guards as store.ts */
function memoryStore({ rows = {}, assets = {} } = {}) {
	const writes = [];
	const store = {
		rows, assets, writes,
		async claim(id, generation) {
			const r = rows[id];
			if (!r || r.generation !== generation || !['pending', 'processing'].includes(r.status)) return false;
			r.status = 'processing';
			r.attempts++;
			return true;
		},
		async finish(id, generation, assetId, sourcePath, write) {
			if (assets[assetId] !== sourcePath) return false;
			const r = rows[id];
			if (!r || r.generation !== generation || r.status !== 'processing') return false;
			const tx = { writes: [] };
			await write(tx); // throws → nothing committed
			r.status = 'ready';
			r.error = null;
			writes.push(...tx.writes);
			return true;
		},
		async write(write) {
			const tx = { writes: [] };
			await write(tx);
			writes.push(...tx.writes);
		},
		async fail(id, generation, message, final) {
			const r = rows[id];
			if (!r || r.generation !== generation || !['pending', 'processing'].includes(r.status)) return;
			r.status = final ? 'failed' : 'pending';
			r.error = message;
		},
	};
	return store;
}

const row = (over = {}) => ({ status: 'pending', generation: 1, attempts: 0, error: null, ...over });
const job = (data, attemptsMade = 0, attempts = 3) => ({ data, attemptsMade, opts: { attempts } });
const apply = async (tx, data, result) => { tx.writes.push({ assetId: data.assetId, result }); };

test('job ids and payloads match the app contract', () => {
	assert.equal(media.bullJobId('abc_-1', 2), 'media-abc_-1-g2');
	assert.ok(!media.bullJobId('a', 1).includes(':'), 'BullMQ rejects ":" in custom ids');
	assert.deepEqual(
		media.mediaJobSpec({ id: 'j1', assetId: 'a1', kind: 'thumbnail', sourcePath: 'assets/x.png', status: 'pending', generation: 3, mime: 'image/png' }),
		{ queue: 'thumbnail', name: 'generate', data: { assetId: 'a1', storagePath: 'assets/x.png', mediaJobId: 'j1', generation: 3, mime: 'image/png' } },
	);
	assert.deepEqual(
		media.mediaJobSpec({ id: 'j2', assetId: 'a1', kind: 'convert-avif', sourcePath: 'p', status: 'pending', generation: 1, mime: '' }).data.format,
		'avif',
	);
	assert.equal(media.mediaJobSpec({ id: 'x', kind: 'nope' }), null);
	assert.equal(media.MEDIA_JOB_OPTIONS.attempts, 3);
});

test('a tracked run writes the result and marks the row ready in one step', async () => {
	const store = memoryStore({ rows: { j1: row() }, assets: { a1: 'assets/a.png' } });
	const result = await media.runTracked(
		job({ assetId: 'a1', storagePath: 'assets/a.png', mediaJobId: 'j1', generation: 1 }),
		async () => ({ thumbPath: 't.webp' }), apply, store,
	);
	assert.deepEqual(result, { thumbPath: 't.webp' });
	assert.equal(store.rows.j1.status, 'ready');
	assert.equal(store.rows.j1.attempts, 1);
	assert.equal(store.writes.length, 1);
});

test('a redelivered or duplicate job does no work and writes nothing twice', async () => {
	const store = memoryStore({ rows: { j1: row() }, assets: { a1: 'p' } });
	let runs = 0;
	const data = { assetId: 'a1', storagePath: 'p', mediaJobId: 'j1', generation: 1 };
	const work = async () => { runs++; return 'ok'; };
	await media.runTracked(job(data), work, apply, store);
	assert.deepEqual(await media.runTracked(job(data), work, apply, store), { skipped: 'superseded' });
	assert.equal(runs, 1);
	assert.equal(store.writes.length, 1);
});

test('an older generation cannot overwrite a newer request', async () => {
	const store = memoryStore({ rows: { j1: row({ generation: 2 }) }, assets: { a1: 'p' } });
	const out = await media.runTracked(job({ assetId: 'a1', storagePath: 'p', mediaJobId: 'j1', generation: 1 }), async () => 'old', apply, store);
	assert.deepEqual(out, { skipped: 'superseded' });
	assert.equal(store.writes.length, 0);
	assert.equal(store.rows.j1.status, 'pending');
});

test('a result for a replaced original is discarded', async () => {
	const store = memoryStore({ rows: { j1: row() }, assets: { a1: 'assets/new.png' } });
	const out = await media.runTracked(job({ assetId: 'a1', storagePath: 'assets/old.png', mediaJobId: 'j1', generation: 1 }), async () => 'r', apply, store);
	assert.deepEqual(out, { skipped: 'stale-result' });
	assert.equal(store.writes.length, 0);
});

test('a failed result write fails the job; the row returns to pending for retry', async () => {
	const store = memoryStore({ rows: { j1: row() }, assets: { a1: 'p' } });
	const failingWrite = async () => { throw new Error('connection terminated'); };
	await assert.rejects(
		media.runTracked(job({ assetId: 'a1', storagePath: 'p', mediaJobId: 'j1', generation: 1 }, 0), async () => 'r', failingWrite, store),
		/connection terminated/,
	);
	assert.equal(store.rows.j1.status, 'pending');
	assert.equal(store.rows.j1.error, 'connection terminated');
	assert.equal(store.writes.length, 0);

	// BullMQ retries; this time the write succeeds
	await media.runTracked(job({ assetId: 'a1', storagePath: 'p', mediaJobId: 'j1', generation: 1 }, 1), async () => 'r', apply, store);
	assert.equal(store.rows.j1.status, 'ready');
	assert.equal(store.rows.j1.error, null);
});

test('the last failed attempt marks the row failed with the reason', async () => {
	const store = memoryStore({ rows: { j1: row() }, assets: { a1: 'p' } });
	await assert.rejects(
		media.runTracked(job({ assetId: 'a1', storagePath: 'p', mediaJobId: 'j1', generation: 1 }, 2, 3), async () => { throw new Error('gs crashed'); }, apply, store),
	);
	assert.equal(store.rows.j1.status, 'failed');
	assert.equal(store.rows.j1.error, 'gs crashed');
});

test('a failure that cannot be recorded still fails the job', async () => {
	const store = memoryStore({ rows: { j1: row() }, assets: { a1: 'p' } });
	store.fail = async () => { throw new Error('db down'); };
	await assert.rejects(
		media.runTracked(job({ assetId: 'a1', storagePath: 'p', mediaJobId: 'j1', generation: 1 }), async () => { throw new Error('boom'); }, apply, store),
		/boom/,
	);
});

test('legacy jobs without a tracking row still store their result', async () => {
	const store = memoryStore();
	await media.runTracked(job({ assetId: 'a1', storagePath: 'p' }), async () => 'r', apply, store);
	assert.equal(store.writes.length, 1);
});

test('error messages are capped', () => {
	assert.equal(media.errorMessage(new Error('x'.repeat(2000))).length, 500);
	assert.equal(media.errorMessage('plain'), 'plain');
});

// ── Reconciliation ─────────────────────────────────────────────────────────

function redis(jobs = {}) {
	const calls = { add: [], remove: [], enqueued: [], failed: [] };
	return {
		calls, jobs,
		deps: (rows) => ({
			candidates: async () => rows,
			inspect: async (q, id) => jobs[`${q}/${id}`] ?? null,
			remove: async (q, id) => { calls.remove.push(`${q}/${id}`); delete jobs[`${q}/${id}`]; },
			add: async (q, name, data, id) => {
				calls.add.push({ q, name, data, id });
				jobs[`${q}/${id}`] ??= { state: 'waiting' }; // same id → no duplicate
			},
			markEnqueued: async (id) => { calls.enqueued.push(id); },
			markFailed: async (id, _g, msg) => { calls.failed.push({ id, msg }); },
		}),
	};
}

const candidate = (over = {}) => ({ id: 'j1', assetId: 'a1', kind: 'thumbnail', sourcePath: 'p.png', status: 'pending', generation: 1, mime: 'image/png', ...over });

test('reconcile re-enqueues requests Redis lost, with the deterministic id', async () => {
	const r = redis();
	const report = await media.reconcile(r.deps([candidate(), candidate({ id: 'j2', kind: 'video', mime: 'video/mp4' })]));
	assert.deepEqual(report, { checked: 2, requeued: 2, failed: 0, errors: 0 });
	assert.deepEqual(r.calls.add.map((c) => `${c.q}/${c.id}`), ['thumbnail/media-j1-g1', 'video/media-j2-g1']);
	assert.equal(r.calls.add[0].data.mediaJobId, 'j1');
	assert.deepEqual(r.calls.enqueued, ['j1', 'j2']);
});

test('reconcile leaves queued, delayed and running jobs alone', async () => {
	const r = redis({
		'thumbnail/media-j1-g1': { state: 'waiting' },
		'thumbnail/media-j2-g1': { state: 'delayed' },
		'thumbnail/media-j3-g1': { state: 'active' },
	});
	const report = await media.reconcile(r.deps([candidate(), candidate({ id: 'j2' }), candidate({ id: 'j3', status: 'processing' })]));
	assert.equal(report.requeued, 0);
	assert.equal(r.calls.add.length, 0);
});

test('reconcile records an exhausted failure the worker could not write', async () => {
	const r = redis({ 'thumbnail/media-j1-g1': { state: 'failed', failedReason: 'gs crashed' } });
	const report = await media.reconcile(r.deps([candidate({ status: 'processing' })]));
	assert.equal(report.failed, 1);
	assert.deepEqual(r.calls.failed, [{ id: 'j1', msg: 'gs crashed' }]);
	assert.equal(r.calls.add.length, 0);
});

test('reconcile replaces a completed job whose row never finished', async () => {
	const r = redis({ 'thumbnail/media-j1-g1': { state: 'completed' } });
	await media.reconcile(r.deps([candidate({ status: 'processing' })]));
	assert.deepEqual(r.calls.remove, ['thumbnail/media-j1-g1']);
	assert.equal(r.calls.add.length, 1);
});

test('two reconcile passes do not duplicate a job', async () => {
	const r = redis();
	const rows = [candidate()];
	await media.reconcile(r.deps(rows));
	await media.reconcile(r.deps(rows));
	assert.equal(Object.keys(r.jobs).length, 1);
	assert.equal(r.calls.add.length, 1, 'second pass sees the waiting job');
});

test('one broken row does not stop the pass; unknown kinds are marked failed', async () => {
	const r = redis();
	const deps = r.deps([candidate({ id: 'bad', kind: 'mystery' }), candidate({ id: 'j9' })]);
	const realAdd = deps.add;
	deps.add = async (q, name, data, id) => { if (data.mediaJobId === 'j9') throw new Error('redis gone'); return realAdd(q, name, data, id); };
	const report = await media.reconcile(deps);
	assert.deepEqual(report, { checked: 2, requeued: 0, failed: 1, errors: 1 });
});

test('reconcile passes the stale cutoff to the candidate query', async () => {
	let seen;
	const r = redis();
	const deps = r.deps([]);
	deps.candidates = async (before) => { seen = before; return []; };
	await media.reconcile(deps, { now: new Date('2026-12-14T12:00:00Z'), staleMs: 60_000 });
	assert.equal(seen.toISOString(), '2026-12-14T11:59:00.000Z');
});

test('a delayed BullMQ retry is not re-enqueued, and its redelivery is processed once', async () => {
	const store = memoryStore({ rows: { j1: row() }, assets: { a1: 'p' } });
	const data = { assetId: 'a1', storagePath: 'p', mediaJobId: 'j1', generation: 1 };

	// Attempt 1 fails; BullMQ parks the job as delayed, the row goes back to pending
	await assert.rejects(media.runTracked(job(data, 0), async () => { throw new Error('transient'); }, apply, store));
	assert.equal(store.rows.j1.status, 'pending');

	// Reconciler runs during the backoff: must not add a second job
	const r = redis({ 'thumbnail/media-j1-g1': { state: 'delayed' } });
	const report = await media.reconcile(r.deps([candidate()]));
	assert.equal(report.requeued, 0);
	assert.equal(r.calls.add.length, 0);

	// The delayed retry runs and succeeds; a duplicate delivery afterwards is a no-op
	await media.runTracked(job(data, 1), async () => 'ok', apply, store);
	assert.deepEqual(await media.runTracked(job(data, 1), async () => 'again', apply, store), { skipped: 'superseded' });
	assert.equal(store.rows.j1.status, 'ready');
	assert.equal(store.writes.length, 1);
});

test('a failed row is never reported as ready by a late duplicate delivery', async () => {
	const store = memoryStore({ rows: { j1: row() }, assets: { a1: 'p' } });
	const data = { assetId: 'a1', storagePath: 'p', mediaJobId: 'j1', generation: 1 };
	await assert.rejects(media.runTracked(job(data, 2, 3), async () => { throw new Error('gs crashed'); }, apply, store));
	assert.equal(store.rows.j1.status, 'failed');
	assert.deepEqual(await media.runTracked(job(data, 0), async () => 'ok', apply, store), { skipped: 'superseded' });
	assert.equal(store.rows.j1.status, 'failed');
	assert.equal(store.rows.j1.error, 'gs crashed');
});

// ── Queue definitions: an empty result must fail, not look successful ──────

test('queue definitions reject results that produced no output', async () => {
	const { queues } = await import('../dist/queues.js');
	const byName = Object.fromEntries(queues.map((q) => [q.name, q]));
	const tx = { update() { throw new Error('must not write'); } };

	await assert.rejects(byName.thumbnail.apply(tx, { assetId: 'a1' }, { thumbPath: null, pageCount: 1, pageThumbs: [] }), /No preview/);
	await assert.rejects(byName.video.apply(tx, { assetId: 'a1' }, { thumbPath: null }), /No frame/);
	await assert.rejects(byName.convert.apply(tx, { assetId: 'a1', format: 'webp' }, { convertedPath: null }), /no file/);
	assert.equal(byName['svg-process'].apply, undefined, 'validation only: success means ready, failure throws in the processor');
	assert.equal(new Set(queues.map((q) => q.name)).size, queues.length);
});

// ── Video thumbnail frame selection ────────────────────────────────────────

test('video seek position suits short clips and falls back to the first frame', async () => {
	const { pickSeekSeconds, parseDuration } = await import('../dist/processors/video.js');
	assert.equal(pickSeekSeconds(1.0), 0.25, 'exactly 1.0 s must not seek to 1 s');
	assert.equal(pickSeekSeconds(0.5), 0.125);
	assert.equal(pickSeekSeconds(10), 1);
	for (const bad of [null, undefined, NaN, 0, -3, Infinity]) assert.equal(pickSeekSeconds(bad), 0);
	assert.equal(parseDuration('1.000000\n'), 1);
	assert.equal(parseDuration('N/A\n'), null);
	assert.equal(parseDuration(''), null);
});

test('video processor retries from the first frame, never touches the source, cleans up', async () => {
	const { videoProcessor } = await import('../dist/processors/video.js');
	const { writeFile, readFile, access, mkdir } = await import('node:fs/promises');
	const sharp = (await import('sharp')).default;
	await mkdir(join(uploadDir, 'v'), { recursive: true });
	const rel = 'v/100%d clip'; // no extension, pattern-like character
	const source = join(uploadDir, rel);
	await writeFile(source, 'original-bytes');
	const png = await sharp({ create: { width: 8, height: 8, channels: 3, background: '#f00' } }).jpeg().toBuffer();

	const calls = [];
	const run = async (cmd, args) => {
		calls.push([cmd, args]);
		if (cmd === 'ffprobe') return { stdout: '1.000000\n' };
		const ss = args[args.indexOf('-ss') + 1];
		const out = args.at(-1).replace(/^file:/, '');
		if (ss !== '0') return { stdout: '' }; // exit 0 but no frame written
		await writeFile(out, png);
		return { stdout: '' };
	};
	const res = await videoProcessor({ data: { assetId: 'a', storagePath: rel } }, run);
	assert.equal(res.thumbPath, `${source}_thumb.webp`);
	await access(res.thumbPath);
	assert.equal(await readFile(source, 'utf8'), 'original-bytes');
	await assert.rejects(access(`${source}_thumb_raw.jpg`), 'raw frame removed');
	const ffmpeg = calls.filter(([c]) => c === 'ffmpeg');
	assert.deepEqual(ffmpeg.map(([, a]) => a[a.indexOf('-ss') + 1]), ['0.25', '0']);
	assert.ok(ffmpeg[0][1].includes('-update') && ffmpeg[0][1].includes('image2'));

	// No frame at all: the job fails (never ready without a preview), cleanup still holds
	const none = async (cmd) => (cmd === 'ffprobe' ? { stdout: 'N/A' } : { stdout: '' });
	await assert.rejects(videoProcessor({ data: { assetId: 'a', storagePath: rel } }, none), /No frame/);
	assert.equal(await readFile(source, 'utf8'), 'original-bytes');
	await assert.rejects(access(`${source}_thumb_raw.jpg`));
});

// ── Originals ──────────────────────────────────────────────────────────────

test('derived outputs never point at the original', () => {
	assert.equal(derivedPath('/u/a/logo.svg', '_export_png'), '/u/a/logo_export_png');
	assert.equal(derivedPath('/u/a/clip.mp4', '_thumb_raw.jpg'), '/u/a/clip_thumb_raw.jpg');
	// Upload without an extension: previously the video frame overwrote and then deleted it
	assert.equal(derivedPath('/u/a/clip', '_thumb_raw.jpg'), '/u/a/clip_thumb_raw.jpg');
	assert.equal(derivedPath('/u/a.dir/clip', '_thumb.webp'), '/u/a.dir/clip_thumb.webp');
	assert.throws(() => derivedPath('/u/a/x.png', ''), /suffix/);
});
