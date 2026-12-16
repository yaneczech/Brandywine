/**
 * Activity log rules, independent of SvelteKit and the database so they can be
 * unit tested: what a change looks like (field → from/to), which values are
 * never stored, and how long values are cut. `$server/audit` writes entries.
 */

export type AuditVia = 'admin' | 'ai' | 'system' | 'public';

export type FieldChange = { from: unknown; to: unknown };
export type AuditChanges = Record<string, FieldChange>;

/** Never stored, only noted as changed. */
const SECRET_KEYS = /^(passwordHash|password|accessPassword|token|tokenHash|magicToken|secret|signingSecret|sessionId)$/i;
/** Bookkeeping that changes with every save and says nothing. */
const IGNORED_KEYS = new Set(['updatedAt', 'createdAt', 'version', 'lastUsedAt', 'magicTokenExpiresAt']);

export const REDACTED = '[hidden]';
export const MAX_VALUE_CHARS = 600;

function plain(v: unknown): v is Record<string, unknown> {
	return !!v && typeof v === 'object' && !Array.isArray(v) && !(v instanceof Date);
}

/** A value as it is stored in the log: dates as ISO, long values cut. */
export function compact(value: unknown): unknown {
	if (value instanceof Date) return value.toISOString();
	if (value === undefined) return null;
	if (typeof value === 'string') return value.length > MAX_VALUE_CHARS ? `${value.slice(0, MAX_VALUE_CHARS)}…` : value;
	if (value && typeof value === 'object') {
		const json = JSON.stringify(value);
		return json.length > MAX_VALUE_CHARS ? `${json.slice(0, MAX_VALUE_CHARS)}…` : value;
	}
	return value;
}

const same = (a: unknown, b: unknown) => JSON.stringify(compactDeep(a)) === JSON.stringify(compactDeep(b));
const compactDeep = (v: unknown): unknown => (v instanceof Date ? v.toISOString() : v === undefined ? null : v);

/**
 * Field-level difference of two rows. JSON objects (block config, settings)
 * are compared one level deeper (`config.items`). Secrets are noted as
 * changed without their values. A missing side means created or deleted.
 */
export function diffRows(before: Record<string, unknown> | null, after: Record<string, unknown> | null): AuditChanges {
	const changes: AuditChanges = {};
	const keys = new Set([...Object.keys(before ?? {}), ...Object.keys(after ?? {})]);
	for (const key of keys) {
		if (IGNORED_KEYS.has(key)) continue;
		const from = before?.[key];
		const to = after?.[key];
		if (same(from, to)) continue;
		if (SECRET_KEYS.test(key)) {
			changes[key] = { from: from == null ? null : REDACTED, to: to == null ? null : REDACTED };
			continue;
		}
		if (plain(from) || plain(to)) {
			const inner = diffRows(plain(from) ? from : {}, plain(to) ? to : {});
			const entries = Object.entries(inner);
			if (entries.length) {
				for (const [k, v] of entries) changes[`${key}.${k}`] = v;
				continue;
			}
		}
		changes[key] = { from: compact(from), to: compact(to) };
	}
	return changes;
}

/** The text a row is known by in the log: a name, title, e-mail or file name. */
export function rowLabel(row: Record<string, unknown> | null | undefined): string | null {
	if (!row) return null;
	for (const key of ['title', 'name', 'email', 'originalName', 'filename', 'label', 'slug']) {
		const v = row[key];
		if (typeof v === 'string' && v.trim()) return v.trim().slice(0, 200);
	}
	return null;
}

/** `colors.updated` from an entity type and the HTTP method. */
export function actionFor(entity: string, method: string, created: boolean): string {
	if (method === 'DELETE') return `${entity}.deleted`;
	if (method === 'POST' && created) return `${entity}.created`;
	return `${entity}.updated`;
}

/** Days to keep entries; 0 keeps them for ever. Default 365. */
export function retentionDays(raw: string | undefined): number {
	if (raw === undefined || raw.trim() === '') return 365;
	const n = Number(raw);
	return Number.isInteger(n) && n >= 0 ? n : 365;
}
