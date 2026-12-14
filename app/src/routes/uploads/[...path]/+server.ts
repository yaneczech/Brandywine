/**
 * GET/HEAD /uploads/<path> — files from UPLOAD_DIR (assets, thumbnails, logos).
 *
 * Same access gate as the manual itself: when the manual is protected, its
 * uploads are too, and those responses must never be stored by shared or
 * browser caches. Public manuals keep long-lived immutable caching for
 * previews and other uploads.
 *
 * An asset's original file additionally needs a grant (original-downloads.ts):
 * maintainer role, folder download permission, or a published download.
 * Originals are never cached immutably, so unpublishing takes effect soon.
 */
import type { RequestHandler } from './$types';
import { error } from '@sveltejs/kit';
import { open, type FileHandle } from 'node:fs/promises';
import { Readable } from 'node:stream';
import { extname, join, resolve, sep } from 'node:path';
import { env } from '$env/dynamic/private';
import { resolveManualAccess } from '$server/manual-access';
import { findOriginalByPath, originalGrant } from '$server/original-downloads';

const UPLOAD_DIR = env.UPLOAD_DIR ?? './uploads';

const CONTENT_TYPES: Record<string, string> = {
	'.avif': 'image/avif',
	'.gif': 'image/gif',
	'.ico': 'image/x-icon',
	'.jpeg': 'image/jpeg',
	'.jpg': 'image/jpeg',
	'.png': 'image/png',
	'.svg': 'image/svg+xml',
	'.webp': 'image/webp',
	'.pdf': 'application/pdf',
	'.mp4': 'video/mp4',
	'.mov': 'video/quicktime',
	'.webm': 'video/webm',
	'.mp3': 'audio/mpeg',
	'.wav': 'audio/wav',
	'.otf': 'font/otf',
	'.ttf': 'font/ttf',
	'.woff': 'font/woff',
	'.woff2': 'font/woff2',
	'.zip': 'application/zip'
};

type Event = Parameters<RequestHandler>[0];

/**
 * Checks access and opens the file. The caller owns the returned handle.
 * Throws 400 for malformed/escaping paths, 403 without manual access and
 * 404 for anything that is not a readable regular file.
 */
async function openUpload({ params, locals, cookies }: Event): Promise<{ handle: FileHandle; headers: Headers }> {
	const relativePath = params.path;
	if (!relativePath || relativePath.includes('\0')) error(400, 'Invalid upload path');

	const access = await resolveManualAccess({ locals, cookies });
	if (!access.allowed) error(403, 'Manual access required');

	const root = resolve(UPLOAD_DIR);
	const fullPath = resolve(join(root, relativePath));
	if (!fullPath.startsWith(root + sep)) error(400, 'Invalid upload path');

	// Originals need their own grant; previews only need manual access
	const original = await findOriginalByPath(relativePath);
	const grant = original ? await originalGrant(locals.user, original, access.allowed) : null;
	if (original && !grant) error(403, 'Original file not published for download');
	const cacheControl = access.mode !== 'public' || grant === 'role' || grant === 'permission'
		? 'private, no-store'
		: original
			? 'public, max-age=300'
			: 'public, max-age=31536000, immutable';

	// Stat the opened descriptor, so the size and type belong to the bytes we send
	let handle: FileHandle;
	try {
		handle = await open(fullPath, 'r');
	} catch {
		error(404, 'File not found');
	}
	let size: number;
	try {
		const stat = await handle.stat();
		if (!stat.isFile()) throw new Error('not a regular file');
		size = stat.size;
	} catch {
		await handle.close();
		error(404, 'File not found');
	}

	const contentType = CONTENT_TYPES[extname(fullPath).toLowerCase()] ?? 'application/octet-stream';
	const headers = new Headers({
		'Content-Type': contentType,
		'Content-Length': String(size),
		'Cache-Control': cacheControl,
		'X-Content-Type-Options': 'nosniff'
	});
	if (contentType === 'image/svg+xml') {
		headers.set('Content-Security-Policy', "sandbox; default-src 'none'; style-src 'unsafe-inline'");
	}
	return { handle, headers };
}

export const GET: RequestHandler = async (event) => {
	const { handle, headers } = await openUpload(event);
	// The stream closes the handle when it ends, errors or the client disconnects
	const body = Readable.toWeb(handle.createReadStream()) as ReadableStream<Uint8Array>;
	return new Response(body, { headers });
};

export const HEAD: RequestHandler = async (event) => {
	const { handle, headers } = await openUpload(event);
	await handle.close();
	return new Response(null, { headers });
};
