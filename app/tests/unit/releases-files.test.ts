/**
 * K7: an original file that a release still references is not deleted from
 * disk, and a failing release check keeps every file.
 */
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { existsSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const ctx = vi.hoisted(() => ({
	dir: `${(process.env.TMPDIR ?? '/tmp').replace(/\/$/, '')}/bw-releases-${Date.now()}-${Math.random().toString(36).slice(2)}`,
	held: new Set<string>(),
	fail: false
}));

vi.mock('$env/dynamic/private', () => ({ env: { UPLOAD_DIR: ctx.dir } }));
vi.mock('../../src/lib/server/releases/files', () => ({
	pathsHeldByReleases: async (paths: string[]) => {
		if (ctx.fail) throw new Error('database down');
		return new Set(paths.filter((p) => ctx.held.has(p)));
	}
}));

import { deleteFile, deleteFiles } from '../../src/lib/server/storage';

const files = ['2026-01-01/original.svg', '2026-01-01/thumb.webp', '2026-01-01/other.png'];

beforeEach(async () => {
	ctx.held.clear();
	ctx.fail = false;
	await mkdir(join(ctx.dir, '2026-01-01'), { recursive: true });
	for (const f of files) await writeFile(join(ctx.dir, f), 'x');
});

afterAll(async () => {
	const { rm } = await import('node:fs/promises');
	await rm(ctx.dir, { recursive: true, force: true });
});

describe('deleting files that releases reference', () => {
	it('removes unreferenced files and keeps the original an earlier release uses', async () => {
		ctx.held.add('2026-01-01/original.svg');
		await deleteFiles(files);
		expect(existsSync(join(ctx.dir, '2026-01-01/original.svg'))).toBe(true);
		expect(existsSync(join(ctx.dir, '2026-01-01/thumb.webp'))).toBe(false);
		expect(existsSync(join(ctx.dir, '2026-01-01/other.png'))).toBe(false);
	});

	it('keeps a single held file when deleted one by one', async () => {
		ctx.held.add('2026-01-01/original.svg');
		await deleteFile('2026-01-01/original.svg');
		expect(existsSync(join(ctx.dir, '2026-01-01/original.svg'))).toBe(true);
		await deleteFile('2026-01-01/other.png');
		expect(existsSync(join(ctx.dir, '2026-01-01/other.png'))).toBe(false);
	});

	it('keeps every file when the release check fails', async () => {
		ctx.fail = true;
		await deleteFiles(files);
		for (const f of files) expect(existsSync(join(ctx.dir, f)), f).toBe(true);
		await expect(deleteFile(files[0])).rejects.toThrow('database down');
		expect(existsSync(join(ctx.dir, files[0]))).toBe(true);
	});

	it('still refuses paths outside the upload directory', async () => {
		await expect(deleteFile('../escape.txt')).rejects.toThrow('Invalid upload path');
	});
});
