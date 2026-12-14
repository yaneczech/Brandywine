import type { Job } from 'bullmq';
import { readFile } from 'fs/promises';
import sharp from 'sharp';
import { safeJoin } from './pathGuard.js';

const DANGEROUS_PATTERNS = [/<script/i, /on\w+\s*=/i, /<foreignObject/i, /javascript:/i];

/**
 * Validates an uploaded SVG. Read-only: the original is never rewritten, so the
 * stored file stays byte-for-byte identical to the upload.
 */
export async function svgProcessor(job: Job<{ assetId: string; storagePath: string }>) {
	const fullPath = safeJoin(job.data.storagePath);
	const bytes = await readFile(fullPath);
	const svg = bytes.toString('utf8');

	for (const pattern of DANGEROUS_PATTERNS) {
		if (pattern.test(svg)) {
			throw new Error(`SVG contains dangerous content matching ${pattern}`);
		}
	}

	// Parse through sharp (librsvg) to reject malformed or non-SVG content
	let format: string | undefined;
	try {
		({ format } = await sharp(bytes).metadata());
	} catch (err) {
		throw new Error(`SVG could not be parsed: ${err instanceof Error ? err.message : String(err)}`);
	}
	if (format !== 'svg') {
		throw new Error(`Expected SVG content, got ${format ?? 'unknown format'}`);
	}
}
