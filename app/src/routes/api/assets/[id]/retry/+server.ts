import { canEdit } from '$server/permissions';
import type { RequestHandler } from './$types';
import { json, error } from '@sveltejs/kit';
import { db } from '$db';
import { assets, assetJobs } from '$db/schema';
import { eq } from 'drizzle-orm';
import { isMediaKind, mediaKindApplies, retryMediaJobs, type MediaKind } from '$lib/server/queue';

/**
 * Retries processing of one asset's outputs. Body: `{ kind?: MediaKind }`.
 * Without `kind` every failed output is retried. With `kind` that output is
 * (re)requested even when no record exists yet. Repeating the call while a
 * retry is queued does not create a second job. The original is never touched.
 */
export const POST: RequestHandler = async ({ params, locals, request }) => {
	if (!locals.user) error(401, 'Unauthorized');
	if (!canEdit(locals.user.role)) error(403, 'Forbidden');

	const body = (await request.json().catch(() => ({}))) as { kind?: unknown };
	if (body.kind !== undefined && !isMediaKind(body.kind)) error(400, 'Unknown output kind');

	const [asset] = await db
		.select({ id: assets.id, storagePath: assets.storagePath, mime: assets.mime })
		.from(assets).where(eq(assets.id, params.id)).limit(1);
	if (!asset) error(404, 'Asset not found');

	let kinds: MediaKind[];
	if (body.kind !== undefined) {
		const kind = body.kind as MediaKind;
		if (!mediaKindApplies(kind, asset.mime)) error(422, 'This output does not apply to the file type');
		kinds = [kind];
	} else {
		const rows = await db.select({ kind: assetJobs.kind, status: assetJobs.status })
			.from(assetJobs).where(eq(assetJobs.assetId, asset.id));
		kinds = rows.filter((r) => r.status === 'failed' && isMediaKind(r.kind)).map((r) => r.kind as MediaKind);
	}

	const rows = await retryMediaJobs(asset, kinds);
	return json(
		{ jobs: rows.map((r) => ({ id: r.id, kind: r.kind, status: r.status, attempts: r.attempts, error: r.error })) },
		{ status: rows.length ? 202 : 200 },
	);
};
