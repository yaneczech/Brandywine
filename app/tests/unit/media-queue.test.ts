/**
 * K3 · durable media requests (app side). Pure planning helpers, the job-id
 * contract shared with worker/src/media.ts, and dispatch that never loses a
 * request when Redis is down.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({
	failAdd: false,
	hangAdd: false,
	added: [] as { queue: string; name: string; data: Record<string, unknown>; opts: Record<string, unknown> }[],
	marked: 0,
}));

vi.mock('$env/dynamic/private', () => ({ env: {} }));
vi.mock('bullmq', () => ({
	Queue: class {
		constructor(public name: string) {}
		on() { return this; }
		async add(name: string, data: Record<string, unknown>, opts: Record<string, unknown>) {
			if (state.hangAdd) await new Promise(() => {});
			if (state.failAdd) throw new Error('connect ECONNREFUSED 127.0.0.1:6379');
			// BullMQ ignores an add whose jobId already exists
			if (!state.added.some((a) => a.queue === this.name && a.opts.jobId === opts.jobId)) {
				state.added.push({ queue: this.name, name, data, opts });
			}
		}
	},
}));
vi.mock('$db', () => {
	const chain = {
		set: () => chain,
		where: () => { state.marked++; return Promise.resolve(); },
	};
	return { db: { update: () => chain } };
});

import {
	bullJobId, dispatchMediaJobs, isMediaKind, mediaJobSpec, mediaKindApplies,
	plannedMediaKinds, MEDIA_JOB_OPTIONS,
} from '../../src/lib/server/queue';

type Row = Parameters<typeof dispatchMediaJobs>[0][number];
const row = (over: Partial<Row> = {}): Row => ({
	id: 'j1', assetId: 'a1', kind: 'thumbnail', sourcePath: 'assets/2026-12-14/x.png',
	status: 'pending', generation: 1, attempts: 0, error: null,
	enqueuedAt: null, startedAt: null, finishedAt: null,
	createdAt: new Date(), updatedAt: new Date(),
	...over,
});

beforeEach(() => {
	state.failAdd = false;
	state.hangAdd = false;
	state.added.length = 0;
	state.marked = 0;
});

describe('planned outputs per K3 upload type', () => {
	it.each([
		['image/png', ['thumbnail']],
		['image/svg+xml', ['thumbnail', 'svg-process']],
		['application/pdf', ['thumbnail']],
		['application/postscript', ['thumbnail']],
		['video/mp4', ['video']],
		['font/woff2', []],
		['application/zip', []],
	])('%s → %j', (mime, kinds) => {
		expect(plannedMediaKinds(mime)).toEqual(kinds);
	});

	it('conversions apply to raster images only', () => {
		expect(mediaKindApplies('convert-webp', 'image/png')).toBe(true);
		expect(mediaKindApplies('convert-avif', 'image/svg+xml')).toBe(false);
		expect(mediaKindApplies('convert-webp', 'application/pdf')).toBe(false);
		expect(mediaKindApplies('video', 'image/png')).toBe(false);
		expect(mediaKindApplies('svg-process', 'image/svg+xml')).toBe(true);
	});

	it('rejects unknown kinds', () => {
		expect(isMediaKind('thumbnail')).toBe(true);
		expect(isMediaKind('logo-export')).toBe(false);
		expect(isMediaKind(42)).toBe(false);
	});
});

describe('contract with worker/src/media.ts', () => {
	// Same literals as worker/tests/media.test.mjs
	it('job ids are deterministic and colon-free', () => {
		expect(bullJobId('abc_-1', 2)).toBe('media-abc_-1-g2');
		expect(bullJobId('a', 1)).not.toContain(':');
	});

	it('queue names and payloads match the worker', () => {
		const r = { assetId: 'a1', sourcePath: 'assets/x.png' };
		expect(mediaJobSpec('thumbnail', r, 'image/png')).toEqual({
			queue: 'thumbnail', name: 'generate', data: { assetId: 'a1', storagePath: 'assets/x.png', mime: 'image/png' },
		});
		expect(mediaJobSpec('svg-process', r, '').queue).toBe('svg-process');
		expect(mediaJobSpec('video', r, '').queue).toBe('video');
		expect(mediaJobSpec('convert-avif', r, '')).toMatchObject({ queue: 'convert', data: { format: 'avif' } });
		expect(MEDIA_JOB_OPTIONS.attempts).toBe(3);
	});
});

describe('dispatchMediaJobs', () => {
	it('pushes pending rows with the row id and generation', async () => {
		const ids = await dispatchMediaJobs([row(), row({ id: 'j2', kind: 'svg-process' })], 'image/svg+xml');
		expect(ids).toEqual(['j1', 'j2']);
		expect(state.added[0]).toMatchObject({
			queue: 'thumbnail',
			data: { assetId: 'a1', mediaJobId: 'j1', generation: 1, mime: 'image/svg+xml' },
			opts: { jobId: 'media-j1-g1', attempts: 3 },
		});
		expect(state.marked).toBe(1);
	});

	it('pushing the same request twice creates one job', async () => {
		await dispatchMediaJobs([row()], 'image/png');
		await dispatchMediaJobs([row()], 'image/png');
		expect(state.added).toHaveLength(1);
	});

	it('a retry (new generation) is a new job', async () => {
		await dispatchMediaJobs([row()], 'image/png');
		await dispatchMediaJobs([row({ generation: 2 })], 'image/png');
		expect(state.added.map((a) => a.opts.jobId)).toEqual(['media-j1-g1', 'media-j1-g2']);
	});

	it('skips rows that are not pending', async () => {
		const ids = await dispatchMediaJobs([row({ status: 'ready' }), row({ status: 'failed' }), row({ status: 'processing' })], 'image/png');
		expect(ids).toEqual([]);
		expect(state.added).toHaveLength(0);
	});

	it('Redis down: does not throw and leaves rows for the reconciler', async () => {
		state.failAdd = true;
		const err = vi.spyOn(console, 'error').mockImplementation(() => {});
		await expect(dispatchMediaJobs([row()], 'image/png')).resolves.toEqual([]);
		expect(state.marked).toBe(0); // enqueuedAt stays empty
		err.mockRestore();
	});

	it('Redis unreachable from the start: gives up after two seconds for all outputs together', async () => {
		vi.useFakeTimers();
		state.hangAdd = true;
		const err = vi.spyOn(console, 'error').mockImplementation(() => {});
		try {
			const done = dispatchMediaJobs([row(), row({ id: 'j2', kind: 'svg-process' })], 'image/svg+xml');
			await vi.advanceTimersByTimeAsync(2_000);
			await expect(done).resolves.toEqual([]);
			expect(state.marked).toBe(0);
		} finally {
			vi.useRealTimers();
			err.mockRestore();
		}
	});
});
