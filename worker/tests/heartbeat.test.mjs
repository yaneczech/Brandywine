// Runs against the compiled modules: `npm test` builds dist/ first.
import { test } from 'node:test';
import assert from 'node:assert/strict';

test('heartbeat payload names the time, the process start and the queues', async () => {
	const { heartbeatPayload, HEARTBEAT_KEY } = await import('../dist/heartbeat.js');
	const started = new Date('2026-12-16T08:00:00Z');
	const now = new Date('2026-12-16T08:05:00Z');
	assert.deepEqual(heartbeatPayload(['thumbnail', 'video'], started, now), {
		at: '2026-12-16T08:05:00.000Z',
		startedAt: '2026-12-16T08:00:00.000Z',
		queues: ['thumbnail', 'video'],
	});
	// The app reads the same key (app/src/lib/server/media-diagnostics.ts)
	assert.equal(HEARTBEAT_KEY, 'brandywine:worker:heartbeat');
});
