import { Queue, Worker } from 'bullmq';
import { queues } from './queues.js';
import { MEDIA_JOB_OPTIONS, reconcile, runTracked, type TrackedData } from './media.js';
import { trackingStore, reconcileCandidates, markEnqueued, markFailed } from './store.js';
import { startHeartbeat } from './heartbeat.js';

const connection = { url: process.env.REDIS_URL ?? 'redis://redis:6379' };
const RECONCILE_INTERVAL_MS = Number(process.env.MEDIA_RECONCILE_INTERVAL_MS ?? 60_000);
const RECONCILE_STALE_MS = Number(process.env.MEDIA_RECONCILE_STALE_MS ?? 5 * 60_000);

const workers = queues.map((queue) => {
	const worker = new Worker(
		queue.name,
		(job) => runTracked<any, TrackedData, unknown>(job, () => queue.process(job), queue.apply, trackingStore),
		{ connection },
	);
	worker.on('failed', (job, err) => {
		console.error(`[${queue.name}] job ${job?.id} failed (attempt ${job?.attemptsMade ?? '?'}):`, err.message);
	});
	return worker;
});

// ── Reconciliation: re-enqueue requests Redis lost ─────────────────────────

const producers = new Map<string, Queue>();
function producer(name: string): Queue {
	let queue = producers.get(name);
	if (!queue) producers.set(name, (queue = new Queue(name, { connection })));
	return queue;
}

let reconciling = false;
async function reconcilePass() {
	if (reconciling) return;
	reconciling = true;
	try {
		const report = await reconcile({
			candidates: reconcileCandidates,
			async inspect(queue, jobId) {
				const job = await producer(queue).getJob(jobId);
				if (!job) return null;
				return { state: await job.getState(), failedReason: job.failedReason };
			},
			async remove(queue, jobId) { await producer(queue).remove(jobId); },
			async add(queue, name, data, jobId) {
				await producer(queue).add(name, data, { ...MEDIA_JOB_OPTIONS, jobId });
			},
			markEnqueued,
			markFailed,
		}, { staleMs: RECONCILE_STALE_MS });
		if (report.requeued || report.failed || report.errors) {
			console.log(`[media] reconcile: ${report.checked} checked, ${report.requeued} re-enqueued, ${report.failed} marked failed, ${report.errors} errors`);
		}
	} catch (e) {
		// DB or Redis unavailable: the next pass tries again
		console.error('[media] reconcile pass failed:', (e as Error).message);
	} finally {
		reconciling = false;
	}
}

void reconcilePass();
const timer = setInterval(reconcilePass, RECONCILE_INTERVAL_MS);

// ── Heartbeat: lets the admin and `./brandywine doctor` see the worker is alive ─

const stopHeartbeat = startHeartbeat(connection.url, queues.map((q) => q.name));

// ── Shutdown: let running jobs finish; anything cut off is retried ────────

async function shutdown(signal: string) {
	console.log(`[worker] ${signal} received, closing`);
	clearInterval(timer);
	await Promise.allSettled([...workers.map((w) => w.close()), ...[...producers.values()].map((q) => q.close()), stopHeartbeat()]);
	process.exit(0);
}
process.once('SIGTERM', () => void shutdown('SIGTERM'));
process.once('SIGINT', () => void shutdown('SIGINT'));

console.log(`Brandywine worker started — queues: ${queues.map((q) => q.name).join(', ')}`);
