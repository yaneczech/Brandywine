// Runs against the compiled processor: `npm test` builds dist/ first.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

let uploadDir;
let svgProcessor;

before(async () => {
	uploadDir = await mkdtemp(join(tmpdir(), 'bw-svg-'));
	// env.ts reads UPLOAD_DIR at import time
	process.env.UPLOAD_DIR = uploadDir;
	({ svgProcessor } = await import('../dist/processors/svg.js'));
});

after(async () => {
	await rm(uploadDir, { recursive: true, force: true });
});

async function upload(name, content) {
	await writeFile(join(uploadDir, name), content);
	return { data: { assetId: name, storagePath: name } };
}

// Deliberately "unoptimized": XML prolog, comment, metadata, CRLF line endings,
// redundant attributes and a trailing newline — all things an optimizer would change.
const ORIGINAL = Buffer.from(
	'<?xml version="1.0" encoding="UTF-8"?>\r\n' +
		'<!-- Brand mark v2 -->\r\n' +
		'<svg xmlns="http://www.w3.org/2000/svg" version="1.1" width="64" height="32" viewBox="0 0 64 32">\r\n' +
		'  <metadata>studio</metadata>\r\n' +
		'  <g fill="#123456" stroke="none">\r\n' +
		'    <rect x="0.000" y="0.000" width="64.000" height="32.000"/>\r\n' +
		'  </g>\r\n' +
		'</svg>\r\n',
	'utf8'
);

test('valid SVG passes and the original stays byte-for-byte identical', async () => {
	const job = await upload('logo.svg', ORIGINAL);
	const path = join(uploadDir, 'logo.svg');
	const mtimeBefore = (await stat(path)).mtimeMs;

	await svgProcessor(job);

	const after = await readFile(path);
	assert.ok(after.equals(ORIGINAL), 'stored SVG was modified');
	assert.equal((await stat(path)).mtimeMs, mtimeBefore, 'stored SVG was rewritten');
});

for (const [label, body] of [
	['script element', '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'],
	['event handler', '<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"></svg>'],
	['foreignObject', '<svg xmlns="http://www.w3.org/2000/svg"><foreignObject/></svg>'],
	['javascript: URL', '<svg xmlns="http://www.w3.org/2000/svg"><a href="javascript:x"/></svg>'],
]) {
	test(`rejects ${label} without touching the file`, async () => {
		const bytes = Buffer.from(body, 'utf8');
		const job = await upload(`bad-${label.replace(/\W/g, '')}.svg`, bytes);
		await assert.rejects(svgProcessor(job), /dangerous content/);
		assert.ok((await readFile(join(uploadDir, job.data.storagePath))).equals(bytes));
	});
}

test('rejects malformed SVG', async () => {
	const job = await upload('broken.svg', '<svg xmlns="http://www.w3.org/2000/svg"><rect');
	await assert.rejects(svgProcessor(job), /SVG could not be parsed|Expected SVG content/);
});

test('rejects non-SVG content uploaded as .svg', async () => {
	const job = await upload('not.svg', 'just some text, not markup');
	await assert.rejects(svgProcessor(job), /SVG could not be parsed|Expected SVG content/);
});

test('rejects path traversal before reading', async () => {
	await assert.rejects(
		svgProcessor({ data: { assetId: 'x', storagePath: '../outside.svg' } }),
		/Path traversal attempt/
	);
});
