import type { RequestHandler } from './$types';
import { json } from '@sveltejs/kit';
import { deleteSession } from '$server/auth';
import { recordAudit, whoFrom } from '$server/audit';

export const POST: RequestHandler = async ({ cookies, locals }) => {
	const sessionId = cookies.get('session');
	if (sessionId) {
		if (locals.user) await recordAudit(whoFrom(locals), { action: 'auth.signed_out', entityType: 'user', entityId: locals.user.id, entityLabel: locals.user.email });
		await deleteSession(sessionId);
		cookies.delete('session', { path: '/' });
	}
	return json({ ok: true });
};
