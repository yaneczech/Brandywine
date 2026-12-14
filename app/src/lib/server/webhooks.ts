/**
 * Outgoing webhooks: POST a JSON event to every enabled webhook subscribed
 * to it. Bodies are signed with the webhook's secret:
 *   X-Brandywine-Signature: sha256=<hex HMAC-SHA256 of the raw body>
 */
import { createHmac, randomBytes, randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { error } from '@sveltejs/kit';
import { db } from '$db';
import { webhooks } from '$db/schema';
import { hasRole } from '$lib/auth/roles';
import { EVENT_NAMES } from '$lib/events';

type Webhook = typeof webhooks.$inferSelect;

const TIMEOUT_MS = 5000;

/** Webhook management is admin-only */
export function requireAdmin(user: App.Locals['user']) {
	if (!user) error(401, 'Unauthorized');
	if (!hasRole(user.role, 'admin')) error(403, 'Forbidden');
}

/** Known event names only; empty means "every event" */
export function parseEvents(value: unknown): string[] {
	if (value === undefined || value === null) return [];
	if (!Array.isArray(value) || value.some((e) => !(EVENT_NAMES as readonly string[]).includes(e))) error(400, 'Unknown event');
	return [...new Set(value as string[])];
}

export function newWebhookSecret(): string {
	return randomBytes(24).toString('hex');
}

export function signBody(secret: string, body: string): string {
	return 'sha256=' + createHmac('sha256', secret).update(body).digest('hex');
}

/** Only absolute http(s) URLs are accepted */
export function isValidWebhookUrl(value: unknown): value is string {
	if (typeof value !== 'string' || value.length > 2000) return false;
	try {
		const url = new URL(value);
		return url.protocol === 'https:' || url.protocol === 'http:';
	} catch {
		return false;
	}
}

const MAX_ERROR_LENGTH = 300;

/**
 * Why a delivery failed, in words an admin can act on: the HTTP status, an
 * unfollowed redirect, a timeout, or the network error code (ECONNREFUSED,
 * ENOTFOUND…) that `fetch` hides behind "fetch failed".
 */
export function describeDeliveryFailure(outcome: { status: number } | { thrown: unknown }): string {
	if ('status' in outcome) {
		const { status } = outcome;
		return status >= 300 && status < 400 ? `HTTP ${status} (redirects are not followed)` : `HTTP ${status}`;
	}
	const e = outcome.thrown;
	const name = e && typeof e === 'object' ? (e as { name?: unknown }).name : undefined;
	if (name === 'TimeoutError' || name === 'AbortError') return `No response within ${TIMEOUT_MS / 1000} s`;
	const cause = e instanceof Error ? (e.cause as { code?: unknown; message?: unknown } | undefined) : undefined;
	const message = e instanceof Error ? e.message : String(e);
	const detail = typeof cause?.code === 'string' ? cause.code : typeof cause?.message === 'string' ? cause.message : '';
	const text = detail && !message.includes(detail) ? `${message} (${detail})` : message;
	return text.length > MAX_ERROR_LENGTH ? `${text.slice(0, MAX_ERROR_LENGTH - 1)}…` : text;
}

/** Host of the webhook URL for logs; the path may carry a token */
function logTarget(url: string): string {
	try {
		return new URL(url).host;
	} catch {
		return '(invalid URL)';
	}
}

/**
 * Send one event to one webhook and record the outcome on the webhook row.
 * A failure is stored with the event name (`page.saved: HTTP 503`) so the admin
 * sees which delivery failed, and logged on the server. Never throws.
 */
export async function deliver(hook: Webhook, event: string, data: unknown): Promise<{ status: number; error: string | null }> {
	const body = JSON.stringify({ id: randomUUID(), event, createdAt: new Date().toISOString(), data });
	let status = 0;
	let error: string | null = null;
	try {
		const res = await fetch(hook.url, {
			method: 'POST',
			headers: {
				'content-type': 'application/json',
				'user-agent': 'Brandywine-Webhook/1',
				'x-brandywine-event': event,
				'x-brandywine-signature': signBody(hook.secret, body),
			},
			body,
			redirect: 'manual', // never follow redirects to other hosts
			signal: AbortSignal.timeout(TIMEOUT_MS),
		});
		status = res.status;
		if (!res.ok) error = describeDeliveryFailure({ status: res.status });
		await res.body?.cancel().catch(() => {}); // the response body is not used; free the connection
	} catch (e) {
		error = describeDeliveryFailure({ thrown: e });
	}
	if (error) console.warn(`[webhooks] ${event} → webhook ${hook.id} (${logTarget(hook.url)}) failed: ${error}`);
	try {
		await db.update(webhooks)
			.set({ lastStatus: status, lastError: error ? `${event}: ${error}` : null, lastDeliveredAt: new Date() })
			.where(eq(webhooks.id, hook.id));
	} catch (e) {
		// The outcome is still returned and logged; only the stored status is stale
		console.error(`[webhooks] could not record the delivery result of webhook ${hook.id}:`, e);
	}
	return { status, error };
}

/** Deliver an event to every enabled webhook that subscribes to it. */
export async function deliverToWebhooks(event: string, data: unknown): Promise<void> {
	const hooks = await db.select().from(webhooks).where(eq(webhooks.enabled, true));
	const targets = hooks.filter((h) => !h.events.length || h.events.includes(event));
	await Promise.allSettled(targets.map((h) => deliver(h, event, data)));
}
