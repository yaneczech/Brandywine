/**
 * Asset upload body limits. adapter-node rejects request bodies above
 * BODY_SIZE_LIMIT (default 512K) by erroring the body stream with a 413; the
 * upload route must report that as 413, not as "Expected multipart/form-data".
 * Requests are built with the real @sveltejs/kit/node getRequest so the stream
 * behaves as in production. The Dockerfile limit is checked against the
 * 200 MiB per-file limit and the Caddy request_body cap.
 */
import { readFileSync } from 'node:fs';
import { Readable } from 'node:stream';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, vi } from 'vitest';
import { isHttpError } from '@sveltejs/kit';
import { getRequest } from '@sveltejs/kit/node';
import type { IncomingMessage } from 'node:http';

vi.mock('$env/dynamic/private', () => ({ env: {} }));
vi.mock('$server/permissions', () => ({ canEdit: () => true, accessibleResources: async () => [] }));
vi.mock('$lib/server/storage', () => ({ saveFile: vi.fn(), deleteFile: vi.fn() }));
vi.mock('$lib/server/queue', () => ({
	enqueueThumbnail: vi.fn(), enqueueSvgProcess: vi.fn(), enqueueVideo: vi.fn(),
}));
vi.mock('$server/events', () => ({ emit: vi.fn() }));
vi.mock('$db/schema', () => ({ assets: {}, folders: {} }));
vi.mock('$db', () => {
	// Every hash lookup finds a duplicate, so a parsed upload ends in 409
	// without touching storage.
	const query = {
		from: () => query, where: () => query,
		limit: async () => [{ id: 'dup', filename: 'existing.png', folderId: null }],
	};
	return { db: { select: () => query } };
});

import { POST } from '../../src/routes/api/assets/+server';

const MiB = 1024 * 1024;
const root = (path: string) => fileURLToPath(new URL(`../../../${path}`, import.meta.url));

/** adapter-node's parse_as_bytes (K/M/G are powers of 1024). */
function adapterBytes(value: string): number {
	const mult = ({ K: 1024, M: MiB, G: 1024 * MiB } as Record<string, number>)[value.at(-1)!.toUpperCase()] ?? 1;
	return Number(mult !== 1 ? value.slice(0, -1) : value) * mult;
}
/** Caddy size units: MB = 10^6, MiB = 2^20. */
function caddyBytes(value: string): number {
	const m = /^(\d+(?:\.\d+)?)\s*([KMG]i?B)$/i.exec(value);
	if (!m) throw new Error(`Unrecognised Caddy size ${value}`);
	const unit = m[2].toUpperCase();
	const base = unit.includes('I') ? 1024 : 1000;
	return Number(m[1]) * base ** ('KMG'.indexOf(unit[0]) + 1);
}

function png(size: number): Uint8Array {
	const bytes = new Uint8Array(size);
	bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
	return bytes;
}

async function multipart(size: number) {
	const bytes = png(size);
	// Copy into a plain ArrayBuffer so the part is a valid BlobPart
	const buffer = new ArrayBuffer(bytes.byteLength);
	new Uint8Array(buffer).set(bytes);
	const form = new FormData();
	form.append('file', new File([buffer], 'logo.png', { type: 'image/png' }));
	const encoded = new Request('http://localhost/', { method: 'POST', body: form });
	return {
		body: new Uint8Array(await encoded.arrayBuffer()),
		contentType: encoded.headers.get('content-type')!,
	};
}

/** Simulates adapter-node: a Node request stream passed through getRequest. */
function nodeRequest(
	body: Uint8Array,
	contentType: string,
	bodySizeLimit: number,
	{ chunked = false } = {},
): Promise<Request> {
	const chunks: Uint8Array[] = [];
	for (let i = 0; i < body.length; i += 64 * 1024) chunks.push(body.subarray(i, i + 64 * 1024));
	const req = Object.assign(Readable.from(chunks), {
		method: 'POST',
		url: '/api/assets',
		httpVersionMajor: 1,
		headers: chunked
			? { 'content-type': contentType, 'transfer-encoding': 'chunked' }
			: { 'content-type': contentType, 'content-length': String(body.length) },
	}) as unknown as IncomingMessage;
	return getRequest({ request: req, base: 'http://localhost', bodySizeLimit });
}

async function upload(request: Request): Promise<number> {
	const event = { request, locals: { user: { id: 'u1', role: 'admin' } } };
	try {
		const res = await POST(event as unknown as Parameters<typeof POST>[0]);
		return res.status;
	} catch (e) {
		if (isHttpError(e)) return e.status;
		throw e;
	}
}

describe('asset upload body limit', () => {
	it('reports 413 when content-length exceeds BODY_SIZE_LIMIT', async () => {
		const { body, contentType } = await multipart(1_082_586);
		expect(await upload(await nodeRequest(body, contentType, 512 * 1024))).toBe(413);
	});

	it('reports 413 when a chunked body grows past BODY_SIZE_LIMIT', async () => {
		const { body, contentType } = await multipart(1_082_586);
		expect(await upload(await nodeRequest(body, contentType, 512 * 1024, { chunked: true }))).toBe(413);
	});

	it('still reports 400 for malformed multipart within the limit', async () => {
		const body = new TextEncoder().encode('not a multipart body');
		const req = await nodeRequest(body, 'multipart/form-data; boundary=missing', 512 * 1024);
		expect(await upload(req)).toBe(400);
	});

	it('still reports 400 for a non-multipart body', async () => {
		const body = new TextEncoder().encode('{"file":"x"}');
		expect(await upload(await nodeRequest(body, 'application/json', 512 * 1024))).toBe(400);
	});

	it('production BODY_SIZE_LIMIT fits a 200 MiB file and every request Caddy accepts', async () => {
		const dockerfile = readFileSync(root('app/Dockerfile'), 'utf8');
		const setting = /^ENV\s+BODY_SIZE_LIMIT=(\S+)/m.exec(dockerfile)?.[1];
		expect(setting, 'app/Dockerfile sets BODY_SIZE_LIMIT').toBeDefined();
		const limit = adapterBytes(setting!);

		expect(limit).toBeGreaterThan(200 * MiB);
		const caddySizes = [...readFileSync(root('Caddyfile'), 'utf8').matchAll(/max_size\s+(\S+)/g)];
		expect(caddySizes.length).toBeGreaterThan(0);
		for (const [, size] of caddySizes) expect(limit).toBeGreaterThanOrEqual(caddyBytes(size));

		// The real-world 1 MB PNG that failed under the 512K default parses
		// and reaches the duplicate check (mocked to answer 409).
		const { body, contentType } = await multipart(1_082_586);
		expect(await upload(await nodeRequest(body, contentType, limit))).toBe(409);
	});
});
