/**
 * Media processing health, independent of SvelteKit, the database and Redis so
 * it can be unit tested. `$server/media-diagnostics` gathers the inputs.
 *
 * Problems, most serious first:
 * - worker_stopped: no heartbeat from the worker for longer than STALE_HEARTBEAT_MS
 * - backlog: a preview or conversion has waited longer than BACKLOG_MS
 * - failures: jobs failed for good within the last FAILURE_WINDOW_MS
 */

/** Must match worker/src/heartbeat.ts. */
export const HEARTBEAT_KEY = 'brandywine:worker:heartbeat';
/** The worker beats every 30 s; four missed beats mean it is not running. */
export const STALE_HEARTBEAT_MS = 2 * 60_000;
export const BACKLOG_MS = 15 * 60_000;
export const FAILURE_WINDOW_MS = 24 * 60 * 60_000;

export type MediaProblem = 'worker_stopped' | 'backlog' | 'failures';

export type MediaInputs = {
	/** Last heartbeat written by the worker, or null when the key is missing */
	heartbeatAt: Date | null;
	/** Redis could not be read, so the heartbeat is unknown */
	heartbeatUnknown?: boolean;
	pending: number;
	processing: number;
	/** Oldest change of a job that is still pending */
	oldestPendingAt: Date | null;
	failedRecently: number;
	/** Last job that finished successfully */
	lastReadyAt: Date | null;
};

export type MediaDiagnostics = {
	status: 'ok' | 'warning' | 'error';
	problems: MediaProblem[];
	worker: { lastSeenAt: string | null; secondsAgo: number | null; running: boolean | null };
	jobs: {
		pending: number;
		processing: number;
		oldestPendingMinutes: number | null;
		failedLast24h: number;
		lastReadyAt: string | null;
	};
};

export function assessMedia(input: MediaInputs, now = new Date()): MediaDiagnostics {
	const age = (d: Date | null) => (d ? Math.max(0, now.getTime() - d.getTime()) : null);
	const heartbeatAge = age(input.heartbeatAt);
	const running = input.heartbeatUnknown ? null : heartbeatAge !== null && heartbeatAge <= STALE_HEARTBEAT_MS;
	const pendingAge = age(input.oldestPendingAt);

	const problems: MediaProblem[] = [];
	if (running === false) problems.push('worker_stopped');
	if (pendingAge !== null && pendingAge > BACKLOG_MS) problems.push('backlog');
	if (input.failedRecently > 0) problems.push('failures');

	return {
		status: problems.includes('worker_stopped') ? 'error' : problems.length ? 'warning' : 'ok',
		problems,
		worker: {
			lastSeenAt: input.heartbeatAt?.toISOString() ?? null,
			secondsAgo: heartbeatAge === null ? null : Math.round(heartbeatAge / 1000),
			running,
		},
		jobs: {
			pending: input.pending,
			processing: input.processing,
			oldestPendingMinutes: pendingAge === null ? null : Math.floor(pendingAge / 60_000),
			failedLast24h: input.failedRecently,
			lastReadyAt: input.lastReadyAt?.toISOString() ?? null,
		},
	};
}

/** The heartbeat value is JSON `{ at, startedAt, queues }`; anything else counts as missing. */
export function parseHeartbeat(raw: string | null): Date | null {
	if (!raw) return null;
	try {
		const at = new Date((JSON.parse(raw) as { at?: unknown }).at as string);
		return Number.isNaN(at.getTime()) ? null : at;
	} catch {
		return null;
	}
}
