import { AsyncLocalStorage } from 'node:async_hooks';
import { drizzle } from 'drizzle-orm/postgres-js';
import { sql } from 'drizzle-orm';
import postgres from 'postgres';
import * as schema from './schema';
import { env } from '$env/dynamic/private';

// SvelteKit imports server modules during post-build analysis, where deployment
// secrets are intentionally unavailable. The entrypoint validates DATABASE_URL
// before starting the production server; the no-argument client is never queried
// during the analysis pass.
//
// The client is kept on globalThis so dev hot reloads reuse one pool instead of
// opening a new one per reload (which exhausts Postgres' connection limit), and
// idle connections close after a minute.
const globalForDb = globalThis as typeof globalThis & { __brandywineSql?: ReturnType<typeof postgres> };
const options = { idle_timeout: 60 };
const client = globalForDb.__brandywineSql
	?? (globalForDb.__brandywineSql = env.DATABASE_URL ? postgres(env.DATABASE_URL, options) : postgres(options));

/** The unscoped database: always reads and writes `public` (the draft). */
export const baseDb = drizzle(client, { schema });

type Database = typeof baseDb;
export type DbTransaction = Parameters<Parameters<Database['transaction']>[0]>[0];

type ContentScope = { tx: DbTransaction; schema: string };
const scopes = new AsyncLocalStorage<ContentScope>();

/** Release schema names created by $server/releases; nothing else is ever interpolated. */
export const RELEASE_SCHEMA_RE = /^brandywine_release_[0-9]+$/;

/**
 * Application database handle. Outside a content scope it is `baseDb`. Inside
 * `withContentSchema()` every call goes through that request's transaction,
 * whose search_path puts the published release schema in front of `public`:
 * content tables resolve to the frozen copies, everything else (users,
 * sessions, teams, permissions, analytics) to the live tables.
 */
export const db: Database = new Proxy(baseDb, {
	get(target, prop) {
		const scope = scopes.getStore();
		const source: object = scope && prop in scope.tx ? scope.tx : target;
		const value = Reflect.get(source, prop, source);
		return typeof value === 'function' ? value.bind(source) : value;
	}
});

/** Release schema the current async context reads from, or null for the draft. */
export function activeContentSchema(): string | null {
	return scopes.getStore()?.schema ?? null;
}

/**
 * Runs `fn` with every `db` call reading from `schemaName` first. The switch is
 * one transaction, so a response never mixes two releases; SET LOCAL keeps the
 * search_path from leaking to the pooled connection afterwards. Nested calls
 * reuse the outer scope.
 */
export async function withContentSchema<T>(schemaName: string, fn: () => Promise<T>): Promise<T> {
	if (!RELEASE_SCHEMA_RE.test(schemaName)) throw new Error(`Invalid release schema: ${schemaName}`);
	if (scopes.getStore()) return fn();
	return baseDb.transaction(async (tx) => {
		await tx.execute(sql`select set_config('search_path', ${`"${schemaName}", public`}, true)`);
		return scopes.run({ tx, schema: schemaName }, fn);
	});
}
