import type { RequestHandler } from './$types';
import { error } from '@sveltejs/kit';
import { db } from '$db';
import { assets } from '$db/schema';
import { eq } from 'drizzle-orm';
import { createReadStream, statSync } from 'fs';
import { join, resolve } from 'path';
import { env } from '$env/dynamic/private';
import { isMaintainer, resolveManualAccess } from '$server/manual-access';
import { originalGrant } from '$server/original-downloads';

const UPLOAD_DIR = env.UPLOAD_DIR ?? './uploads';

/**
 * Original file as an attachment. Maintainers always; members with the
 * folder's download permission; anyone with manual access (including share
 * links) only when the manual publishes the file for download.
 */
export const GET: RequestHandler = async ({ params, locals, cookies }) => {
	const access = isMaintainer(locals.user)
		? { allowed: true }
		: await resolveManualAccess({ locals, cookies });
	if (!locals.user && !access.allowed) error(401, 'Unauthorized');

	const [asset] = await db.select().from(assets).where(eq(assets.id, params.id)).limit(1);
	if (!asset) error(404, 'Asset not found');

	const grant = await originalGrant(locals.user, {
		assetId: asset.id, storagePath: asset.storagePath, mime: asset.mime,
		folderId: asset.folderId, tags: asset.tags, current: true,
	}, access.allowed);
	if (!grant) error(403, 'Forbidden');

	// Make sure storagePath does not escape UPLOAD_DIR
	const resolvedUploadDir = resolve(UPLOAD_DIR);
	const resolvedPath = resolve(join(UPLOAD_DIR, asset.storagePath));
	if (!resolvedPath.startsWith(resolvedUploadDir + '/')) error(400, 'Invalid path');

	// Check the file exists before streaming — otherwise the browser gets a truncated download
	let stat: ReturnType<typeof statSync>;
	try { stat = statSync(resolvedPath); } catch {
		error(404, `File not found on disk. UPLOAD_DIR may have been cleared (${UPLOAD_DIR} is volatile). Re-upload the file.`);
	}
	if (!stat!.isFile()) error(400, 'Not a file');

	// Sanitize the filename for Content-Disposition — no \r\n or quotes
	const safeFilename = asset.filename.replace(/["\\]/g, '').replace(/[\r\n]/g, '');

	const stream = createReadStream(resolvedPath);
	return new Response(stream as unknown as ReadableStream, {
		headers: {
			'Content-Type':        asset.mime,
			'Content-Disposition': `attachment; filename="${safeFilename}"`,
			'Content-Length':      String(stat!.size),
			'Cache-Control':       'private, no-store',
			'X-Content-Type-Options': 'nosniff',
		}
	});
};
