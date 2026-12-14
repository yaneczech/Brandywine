import type { Job } from 'bullmq';
import { execFile } from 'child_process';
import { promisify } from 'util';
import sharp from 'sharp';
import { unlink, stat } from 'fs/promises';
import { safeJoin, derivedPath } from './pathGuard.js';

const execFileAsync = promisify(execFile);

export type Exec = (cmd: string, args: string[]) => Promise<{ stdout: string | Buffer }>;

/**
 * Seek position for a representative frame. Short clips (including exactly
 * 1.0 s, where `-ss 1` lands past the last frame) use a fraction of the
 * duration; unknown or invalid durations fall back to the first frame.
 */
export function pickSeekSeconds(duration: number | null | undefined): number {
	if (typeof duration !== 'number' || !Number.isFinite(duration) || duration <= 0) return 0;
	if (duration >= 4) return 1;
	return Math.round(duration * 0.25 * 1000) / 1000;
}

/** Parse ffprobe's duration output; null when absent or not a positive number */
export function parseDuration(stdout: string | Buffer): number | null {
	const value = Number.parseFloat(String(stdout).trim().split(/\s+/)[0] ?? '');
	return Number.isFinite(value) && value > 0 ? value : null;
}

async function probeDuration(source: string, run: Exec): Promise<number | null> {
	try {
		const { stdout } = await run('ffprobe', [
			'-v', 'error',
			'-show_entries', 'format=duration',
			'-of', 'default=noprint_wrappers=1:nokey=1',
			`file:${source}`,
		]);
		return parseDuration(stdout);
	} catch {
		return null;
	}
}

async function hasFile(path: string): Promise<boolean> {
	try {
		return (await stat(path)).size > 0;
	} catch {
		return false;
	}
}

export async function videoProcessor(
	job: Job<{ assetId: string; storagePath: string }>,
	run: Exec = execFileAsync as unknown as Exec,
) {
	const source = safeJoin(job.data.storagePath);
	// Extract raw frame via ffmpeg, then optimise to WebP via Sharp. Both paths
	// differ from the source even when the upload has no extension.
	const rawJpg  = derivedPath(source, '_thumb_raw.jpg');
	const webpOut = derivedPath(source, '_thumb.webp');

	try {
		const seek = pickSeekSeconds(await probeDuration(source, run));
		// Representative frame first, then the first frame. ffmpeg can exit 0
		// without writing anything when the seek is past the last frame.
		const seeks = seek > 0 ? [seek, 0] : [0];
		let extracted = false;
		for (const t of seeks) {
			await unlink(rawJpg).catch(() => {});
			try {
				await run('ffmpeg', [
					'-v', 'error',
					'-ss', String(t),
					'-i', `file:${source}`,
					'-frames:v', '1',
					'-q:v', '2',
					// Single literal file: '%' in a name is never a sequence pattern
					'-f', 'image2', '-update', '1',
					'-y', `file:${rawJpg}`,
				]);
			} catch {
				// try the next position
			}
			if (await hasFile(rawJpg)) { extracted = true; break; }
		}
		if (!extracted) throw new Error('No frame could be extracted from the video');

		await sharp(rawJpg)
			.resize(400, 400, { fit: 'inside', withoutEnlargement: true })
			.webp({ quality: 82, effort: 4 })
			.toFile(webpOut);
	} finally {
		await unlink(rawJpg).catch(() => {});
	}
	return { thumbPath: webpOut };
}
