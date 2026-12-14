/**
 * Every queue the worker serves. To add one: write a processor in
 * src/processors/, add a definition here, and enqueue jobs with the same
 * name from the app (app/src/lib/server/queue.ts).
 *
 * Writes are idempotent: outputs have fixed names next to the original, and
 * the row updates overwrite rather than append, so re-running a job after a
 * crash leaves one result.
 */
import { eq, sql } from 'drizzle-orm';
import { defineQueue, toRel, type QueueDefinition } from './queue.js';
import { thumbnailProcessor, type ThumbnailResult } from './processors/thumbnail.js';
import { svgProcessor } from './processors/svg.js';
import { logoExportProcessor } from './processors/logoExport.js';
import { videoProcessor } from './processors/video.js';
import { convertProcessor, type ConvertJobData } from './processors/convert.js';
import type { TrackedData } from './media.js';
import { assets } from './db.js';

// Payloads as the app enqueues them (see mediaJobSpec in media.ts). Stating them
// once keeps `process` and `apply` on the same type instead of letting
// inference reconcile two different shapes.
type ThumbnailJobData = TrackedData & { mime?: string };
type VideoJobData = TrackedData;

export const queues: QueueDefinition[] = [
	defineQueue<ThumbnailJobData, ThumbnailResult>({
		name: 'thumbnail',
		process: thumbnailProcessor,
		async apply(tx, data, result) {
			if (!data.assetId) return;
			// Fails the job so it is retried and finally shown as an error
			if (!result.thumbPath) throw new Error('No preview could be rendered from this file');
			const relThumb = toRel(result.thumbPath);
			const relPageThumbs = result.pageThumbs.map(toRel);
			await tx.update(assets).set({
				thumbnailPath: relThumb,
				// Merge pageCount + pageThumbs into the existing metadata (Postgres jsonb ||)
				metadata: sql`COALESCE(${assets.metadata}, '{}'::jsonb) || ${JSON.stringify({
					pageCount: result.pageCount,
					pageThumbs: relPageThumbs,
				})}::jsonb`,
				updatedAt: new Date(),
			}).where(eq(assets.id, data.assetId));
			console.log(`[thumbnail] ${data.assetId} → ${relThumb} (${result.pageCount} page${result.pageCount !== 1 ? 's' : ''})`);
		},
	}),

	defineQueue<VideoJobData, { thumbPath: string | null }>({
		name: 'video',
		process: videoProcessor,
		async apply(tx, data, result) {
			if (!data.assetId) return;
			if (!result?.thumbPath) throw new Error('No frame could be extracted from this video');
			const rel = toRel(result.thumbPath);
			await tx.update(assets)
				.set({ thumbnailPath: rel, updatedAt: new Date() })
				.where(eq(assets.id, data.assetId));
			console.log(`[video] ${data.assetId} → ${rel}`);
		},
	}),

	defineQueue<ConvertJobData & TrackedData, { convertedPath: string | null }>({
		name: 'convert',
		process: convertProcessor,
		async apply(tx, data, result) {
			if (!data.assetId) return;
			if (!result?.convertedPath) throw new Error('Conversion produced no file');
			// Atomic jsonb merge: concurrent WebP and AVIF results cannot drop each other
			await tx.update(assets)
				.set({
					convertedPaths: sql`COALESCE(${assets.convertedPaths}, '{}'::jsonb) || jsonb_build_object(${data.format}::text, ${result.convertedPath}::text)`,
					updatedAt: new Date(),
				})
				.where(eq(assets.id, data.assetId));
			console.log(`[convert] ${data.assetId} → ${data.format}: ${result.convertedPath}`);
		},
	}),

	// Validation only: success marks the output ready, nothing is written
	defineQueue({ name: 'svg-process', process: svgProcessor }),
	defineQueue({ name: 'logo-export', process: logoExportProcessor }),
];
