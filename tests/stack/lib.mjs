/**
 * Helpers for the stack tests: a throwaway Brandywine installation in real
 * containers, an HTTP client that behaves like a browser session, sample
 * files and a small check reporter. Node 22+, no dependencies.
 */
import { execFile, execFileSync, spawn } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync, crc32 } from 'node:zlib';

export const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
export const APP_IMAGE = process.env.STACK_APP_IMAGE ?? 'brandywine-stack-test/app';
export const WORKER_IMAGE = process.env.STACK_WORKER_IMAGE ?? 'brandywine-stack-test/worker';
export const CURRENT = process.env.STACK_VERSION ?? 'current';

export const sha256 = (data) => createHash('sha256').update(data).digest('hex');
export const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

/** Polls until `fn` returns something truthy; throws with `what` after `timeout`. */
export async function until(what, fn, timeout = 45_000, every = 400) {
	const end = Date.now() + timeout;
	let last;
	while (Date.now() < end) {
		try {
			const value = await fn();
			if (value) return value;
		} catch (e) { last = e; }
		await sleep(every);
	}
	throw new Error(`Timed out after ${timeout / 1000} s: ${what}${last ? ` (${last.message})` : ''}`);
}

// ── Reporting ────────────────────────────────────────────────────────────────

export function reporter(name) {
	const started = Date.now();
	let passed = 0;
	const failures = [];
	return {
		check(label, ok, detail = '') {
			if (ok) passed += 1;
			else failures.push(label);
			console.log(`${ok ? 'ok' : 'NOT OK'} - ${label}${!ok && detail !== '' ? `\n    # ${String(detail).slice(0, 1500)}` : ''}`);
			return Boolean(ok);
		},
		/** Runs one scenario; an exception fails it without hiding the others. */
		async scenario(label, fn) {
			console.log(`\n# ${label} (${((Date.now() - started) / 1000).toFixed(0)} s)`);
			try { await fn(); } catch (e) { this.check(`${label} ran to the end`, false, e.stack ?? e); }
		},
		finish() {
			console.log(`\n${name}: ${passed} passed, ${failures.length} failed in ${((Date.now() - started) / 1000).toFixed(0)} s`);
			for (const f of failures) console.log(`  failed: ${f}`);
			return failures.length === 0;
		},
	};
}

// ── The installation ─────────────────────────────────────────────────────────

function freePort() {
	return new Promise((done, fail) => {
		const server = createServer();
		server.once('error', fail);
		server.listen(0, '127.0.0.1', () => {
			const { port } = server.address();
			server.close(() => done(port));
		});
	});
}

/** A copy of this checkout with its own .env, Compose project, volumes and ports. */
export async function createStack(name, { version = CURRENT, appImage = APP_IMAGE, workerImage = WORKER_IMAGE } = {}) {
	const dir = mkdtempSync(join(tmpdir(), `brandywine-stack-${name}-`));
	const project = `brandywine-stack-${name}-${randomBytes(3).toString('hex')}`;
	const http = await freePort();
	const https = await freePort();
	const url = `http://localhost:${http}`;
	for (const file of ['brandywine', 'docker-compose.yml', 'Caddyfile.local', 'scripts', 'plugins']) {
		cpSync(join(REPO, file), join(dir, file), { recursive: true });
	}
	mkdirSync(join(dir, 'app'));
	mkdirSync(join(dir, 'worker'));

	const settings = {
		COMPOSE_PROJECT_NAME: project,
		POSTGRES_PASSWORD: randomBytes(16).toString('hex'),
		SESSION_SECRET: randomBytes(32).toString('hex'),
		APP_DOMAIN: 'localhost', APP_URL: url, HTTP_PORT: http, HTTPS_PORT: https,
		CADDYFILE: './Caddyfile.local', RATE_LIMIT: 'off',
		BRANDYWINE_IMAGE: appImage, BRANDYWINE_WORKER_IMAGE: workerImage, BRANDYWINE_VERSION: version,
	};
	const saveEnv = () => writeFileSync(join(dir, '.env'), Object.entries(settings).map(([k, v]) => `${k}=${v}\n`).join(''), { mode: 0o600 });
	saveEnv();
	// Lost jobs are looked for every minute; the tests do not wait that long
	writeFileSync(join(dir, 'docker-compose.override.yml'),
		'services:\n  worker:\n    environment:\n      MEDIA_RECONCILE_INTERVAL_MS: "2000"\n      MEDIA_RECONCILE_STALE_MS: "4000"\n');

	// Only this installation's settings, never those of the calling shell
	const env = { PATH: process.env.PATH, HOME: process.env.HOME, NO_COLOR: '1' };
	if (process.env.DOCKER_HOST) env.DOCKER_HOST = process.env.DOCKER_HOST;
	const run = (command, args, { allowFailure = false } = {}) => new Promise((done, fail) => {
		execFile(command, args, { cwd: dir, env, maxBuffer: 64 * 1024 * 1024 }, (error, stdout, stderr) => {
			const result = { code: error ? (error.code ?? 1) : 0, stdout, stderr, out: stdout + stderr };
			if (error && !allowFailure) fail(new Error(`${command} ${args.join(' ')} failed (${result.code})\n${result.out.slice(-3000)}`));
			else done(result);
		});
	});

	const stack = {
		dir, url, project, settings, run,
		compose: (...args) => run('docker', ['compose', ...args]),
		cli: (args, options) => run('sh', ['./brandywine', ...args], options),
		/** One SQL query; rows are arrays of text columns. */
		async sql(query) {
			const { stdout } = await run('docker', ['compose', 'exec', '-T', 'db', 'psql', '-U', 'brandywine', '-d', 'brandywine', '-XAt', '-F', '\t', '-v', 'ON_ERROR_STOP=1', '-c', query]);
			return stdout.trim() ? stdout.trim().split('\n').map((line) => line.split('\t')) : [];
		},
		async up() {
			await stack.compose('up', '-d', '--no-build');
			await stack.ready();
		},
		ready: () => until('the app answers /api/health', async () => (await fetch(`${url}/api/health`)).ok, 90_000),
		/** Switches to other images and starts them, as an update does. */
		async switchTo(images) {
			Object.assign(settings, images);
			saveEnv();
			await stack.up();
		},
		async destroy() {
			if (process.env.STACK_KEEP) return console.log(`Kept: ${dir} (${project}) at ${url}`);
			await run('docker', ['compose', 'down', '--volumes', '--remove-orphans', '--timeout', '3'], { allowFailure: true });
			rmSync(dir, { recursive: true, force: true });
		},
		logs: async (...services) => (await run('docker', ['compose', 'logs', '--no-color', '--tail=80', ...services], { allowFailure: true })).out,
	};
	return stack;
}

/** Builds both images from this checkout, at the same time. */
export async function buildImages() {
	const build = (args) => new Promise((done, fail) => {
		const child = spawn('docker', ['build', '--quiet', ...args], { cwd: REPO, stdio: ['ignore', 'inherit', 'inherit'] });
		child.once('exit', (code) => code === 0 ? done() : fail(new Error(`docker build ${args.at(-1)} failed`)));
	});
	await Promise.all([
		build(['-t', `${APP_IMAGE}:${CURRENT}`, '--build-context', 'plugins=./plugins', 'app']),
		build(['-t', `${WORKER_IMAGE}:${CURRENT}`, 'worker']),
	]);
}

export function dockerAvailable() {
	try { execFileSync('docker', ['info'], { stdio: 'ignore' }); return true; } catch { return false; }
}

// ── HTTP client ──────────────────────────────────────────────────────────────

/** A browser-like session: keeps cookies, sends Origin, never follows redirects. */
export function client(base) {
	const jar = new Map();
	const session = {
		jar,
		async request(path, { method = 'GET', body, headers = {}, timeout = 30_000 } = {}) {
			const h = { Origin: base, ...headers };
			if (jar.size) h.Cookie = [...jar].map(([k, v]) => `${k}=${v}`).join('; ');
			if (body !== undefined && !(body instanceof FormData) && !(body instanceof URLSearchParams)) {
				h['Content-Type'] = 'application/json';
				body = JSON.stringify(body);
			}
			const res = await fetch(base + path, { method, body, headers: h, redirect: 'manual', signal: AbortSignal.timeout(timeout) });
			for (const line of res.headers.getSetCookie()) {
				const [pair, ...attributes] = line.split(';');
				const at = pair.indexOf('=');
				const expired = attributes.some((a) => /^\s*max-age=0\s*$/i.test(a) || (/^\s*expires=/i.test(a) && new Date(a.split('=')[1]) < new Date()));
				if (expired) jar.delete(pair.slice(0, at)); else jar.set(pair.slice(0, at), pair.slice(at + 1));
			}
			return res;
		},
		async json(path, options = {}) {
			const res = await session.request(path, options);
			const text = await res.text();
			if (!res.ok) throw new Error(`${options.method ?? 'GET'} ${path} → ${res.status}: ${text.slice(0, 400)}`);
			return text ? JSON.parse(text) : null;
		},
		text: async (path) => (await session.request(path)).text(),
		bytes: async (path) => Buffer.from(await (await session.request(path)).arrayBuffer()),
		status: async (path, options) => {
			const res = await session.request(path, options);
			await res.arrayBuffer();
			return res.status;
		},
		/** Submits a SvelteKit form action; returns { type, status, … }. */
		async action(path, fields) {
			const res = await session.request(path, {
				method: 'POST', body: new URLSearchParams(fields),
				headers: { Accept: 'application/json', 'x-sveltekit-action': 'true' },
			});
			return res.json();
		},
		async upload(name, data, { folderId, tags, timeout } = {}) {
			const form = new FormData();
			form.set('file', new File([data], name));
			if (folderId) form.set('folderId', folderId);
			if (tags) form.set('tags', JSON.stringify(tags));
			return session.json('/api/assets', { method: 'POST', body: form, timeout });
		},
		async mcp(name, args = {}) {
			const res = await session.request('/api/mcp', {
				method: 'POST',
				headers: { Accept: 'application/json, text/event-stream' },
				body: { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } },
			});
			const text = await res.text();
			return { status: res.status, text };
		},
		login: (email, password) => session.json('/api/auth/login', { method: 'POST', body: { email, password } }),
	};
	return session;
}

/** First administrator on an empty installation. */
export async function setupAdmin(stack) {
	const account = { email: 'admin@stack.test', password: randomBytes(12).toString('hex') };
	const admin = client(stack.url);
	const result = await admin.action('/admin/setup', { ...account, name: 'Stack Admin' });
	if (result.type !== 'redirect') throw new Error(`Setup failed: ${JSON.stringify(result)}`);
	return { admin, account };
}

// ── Sample files ─────────────────────────────────────────────────────────────

export function png(width, height, [r, g, b]) {
	const chunk = (type, data) => {
		const body = Buffer.concat([Buffer.from(type), data]);
		const out = Buffer.alloc(body.length + 8);
		out.writeUInt32BE(data.length, 0);
		body.copy(out, 4);
		out.writeUInt32BE(crc32(body), body.length + 4);
		return out;
	};
	const header = Buffer.alloc(13);
	header.writeUInt32BE(width, 0);
	header.writeUInt32BE(height, 4);
	header.set([8, 2, 0, 0, 0], 8);
	const row = Buffer.concat([Buffer.from([0]), Buffer.alloc(width * 3, Buffer.from([r, g, b]))]);
	return Buffer.concat([
		Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
		chunk('IHDR', header), chunk('IDAT', deflateSync(Buffer.concat(Array(height).fill(row)))), chunk('IEND', Buffer.alloc(0)),
	]);
}

export const svg = (colour) => Buffer.from(
	`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 60"><rect width="120" height="60" rx="8" fill="${colour}"/></svg>`);

export function pdf(text) {
	const stream = `BT /F1 24 Tf 40 120 Td (${text}) Tj ET`;
	const objects = [
		'<< /Type /Catalog /Pages 2 0 R >>',
		'<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
		'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 200] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
		`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
		'<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
	];
	let out = '%PDF-1.4\n';
	const offsets = objects.map((body, i) => { const at = out.length; out += `${i + 1} 0 obj\n${body}\nendobj\n`; return at; });
	const xref = out.length;
	out += `xref\n0 6\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`;
	return Buffer.from(`${out}trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
}

/** One second of video, made with the worker image's own FFmpeg. */
export function mp4(stack) {
	return execFileSync('docker', ['compose', 'exec', '-T', 'worker', 'sh', '-c',
		'ffmpeg -v error -f lavfi -i testsrc=size=320x180:rate=10 -t 1 -pix_fmt yuv420p -y /tmp/sample.mp4 && cat /tmp/sample.mp4 && rm /tmp/sample.mp4'],
	{ cwd: stack.dir, maxBuffer: 16 * 1024 * 1024 });
}
