import type { Job } from 'bullmq';
import { UPLOAD_DIR } from './env.js';
import type { Tx } from './db.js';

/**
 * One background queue: the processor that does the work and an optional
 * `apply` that stores the result (usually on the asset row). `apply` runs
 * inside the job, in the transaction that marks the asset_jobs row ready, so
 * a failed write fails and retries the job. The app enqueues jobs by the same
 * `name` (app/src/lib/server/queue.ts).
 */
export type QueueDefinition<Data = any, Result = any> = {
	name: string;
	process: (job: Job<Data>) => Promise<Result>;
	apply?: (tx: Tx, data: Data, result: Result) => Promise<void>;
};

export function defineQueue<Data, Result>(definition: QueueDefinition<Data, Result>): QueueDefinition<Data, Result> {
	return definition;
}

/** Absolute path under UPLOAD_DIR → the relative storage path the app expects */
export function toRel(abs: string): string {
	return abs.startsWith(UPLOAD_DIR)
		? abs.slice(UPLOAD_DIR.length).replace(/^[\\/]/, '')
		: abs;
}
