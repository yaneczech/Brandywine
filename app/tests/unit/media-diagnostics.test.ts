import { describe, expect, it } from 'vitest';
import { assessMedia, parseHeartbeat, type MediaInputs } from '../../src/lib/server/media-diagnostics-core';

const now = new Date('2026-12-16T12:00:00Z');
const minutesAgo = (m: number) => new Date(now.getTime() - m * 60_000);
const base: MediaInputs = {
	heartbeatAt: minutesAgo(0.5),
	pending: 0,
	processing: 0,
	oldestPendingAt: null,
	failedRecently: 0,
	lastReadyAt: minutesAgo(30),
};

describe('media diagnostics', () => {
	it('is ok with a recent heartbeat and nothing waiting or failed', () => {
		const d = assessMedia(base, now);
		expect(d.status).toBe('ok');
		expect(d.problems).toEqual([]);
		expect(d.worker).toEqual({ lastSeenAt: base.heartbeatAt!.toISOString(), secondsAgo: 30, running: true });
		expect(d.jobs.lastReadyAt).toBe(base.lastReadyAt!.toISOString());
	});

	it('reports a stopped worker when the heartbeat is stale or missing', () => {
		for (const heartbeatAt of [minutesAgo(3), null]) {
			const d = assessMedia({ ...base, heartbeatAt }, now);
			expect(d.status).toBe('error');
			expect(d.problems).toContain('worker_stopped');
			expect(d.worker.running).toBe(false);
		}
	});

	it('does not claim the worker stopped when Redis cannot be read', () => {
		const d = assessMedia({ ...base, heartbeatAt: null, heartbeatUnknown: true }, now);
		expect(d.worker.running).toBeNull();
		expect(d.problems).not.toContain('worker_stopped');
	});

	it('warns about a backlog only once the oldest job waits longer than 15 minutes', () => {
		expect(assessMedia({ ...base, pending: 3, oldestPendingAt: minutesAgo(10) }, now).problems).toEqual([]);
		const d = assessMedia({ ...base, pending: 3, oldestPendingAt: minutesAgo(20) }, now);
		expect(d.status).toBe('warning');
		expect(d.problems).toEqual(['backlog']);
		expect(d.jobs).toMatchObject({ pending: 3, oldestPendingMinutes: 20 });
	});

	it('warns about recent failures and lists every problem, the stopped worker first', () => {
		const d = assessMedia({ ...base, heartbeatAt: null, pending: 1, oldestPendingAt: minutesAgo(60), failedRecently: 2 }, now);
		expect(d.status).toBe('error');
		expect(d.problems).toEqual(['worker_stopped', 'backlog', 'failures']);
		expect(d.jobs.failedLast24h).toBe(2);
	});

	it('reads the heartbeat the worker writes and ignores anything else', () => {
		const at = '2026-12-16T11:59:30.000Z';
		expect(parseHeartbeat(JSON.stringify({ at, startedAt: at, queues: ['thumbnail'] }))?.toISOString()).toBe(at);
		expect(parseHeartbeat(null)).toBeNull();
		expect(parseHeartbeat('not json')).toBeNull();
		expect(parseHeartbeat(JSON.stringify({ at: 'yesterday' }))).toBeNull();
	});
});
