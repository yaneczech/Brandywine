import { fail, redirect } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { recordAudit, whoFrom } from '$server/audit';
import {
	currentRelease, draftBaseRelease, draftChanges, ensureReleaseAligned, listReleases,
	publishRelease, rollbackRelease, validateDraft, ReleaseError
} from '$server/releases';

/** Editors read the state; only administrators publish and roll back. */
function adminActor(locals: App.Locals) {
	const user = locals.user;
	if (!user) redirect(302, '/admin/login?redirect=%2Fadmin%2Freleases');
	if (user.role !== 'admin') return null;
	return { id: user.id, name: user.name ?? null, email: user.email };
}

/** `''` = nothing was published when the form loaded. */
function expectedId(value: FormDataEntryValue | null): number | null | undefined {
	if (value === null) return undefined;
	const text = String(value).trim();
	if (text === '') return null;
	const n = Number(text);
	return Number.isSafeInteger(n) && n > 0 ? n : undefined;
}

export const load: PageServerLoad = async ({ locals }) => {
	const current = await currentRelease();
	if (current) await ensureReleaseAligned(current.schemaName);
	const [issues, changes, releases, base] = await Promise.all([
		validateDraft(),
		draftChanges(current),
		listReleases(30),
		draftBaseRelease(current)
	]);
	return {
		canPublish: locals.user?.role === 'admin',
		current,
		/** The release the draft was last published as; differs from `current` after a rollback. */
		base,
		releases,
		issues,
		changes
	};
};

export const actions: Actions = {
	publish: async ({ request, locals }) => {
		const actor = adminActor(locals);
		if (!actor) return fail(403, { error: 'forbidden' as const });
		const form = await request.formData();
		const expected = expectedId(form.get('expected'));
		if (expected === undefined) return fail(400, { error: 'invalid' as const });
		try {
			const release = await publishRelease(actor, String(form.get('note') ?? ''), expected);
			await recordAudit(whoFrom(locals), { action: 'release.published', entityType: 'release', entityId: String(release.id), entityLabel: `#${release.id}`, meta: { note: String(form.get('note') ?? '').slice(0, 500) || null } });
			return { published: release.id };
		} catch (e) {
			if (e instanceof ReleaseError) return fail(e.code === 'blocked' ? 422 : 409, { error: e.code, issues: e.issues });
			throw e;
		}
	},

	rollback: async ({ request, locals }) => {
		const actor = adminActor(locals);
		if (!actor) return fail(403, { error: 'forbidden' as const });
		const form = await request.formData();
		const expected = expectedId(form.get('expected'));
		const target = Number(form.get('target'));
		if (expected === undefined || !Number.isSafeInteger(target) || target < 1) return fail(400, { error: 'invalid' as const });
		try {
			const release = await rollbackRelease(actor, target, String(form.get('note') ?? ''), expected);
			await recordAudit(whoFrom(locals), { action: 'release.rolled_back', entityType: 'release', entityId: String(release.id), entityLabel: `#${release.id}`, meta: { restored: target, note: String(form.get('note') ?? '').slice(0, 500) || null } });
			return { rolledBack: release.id };
		} catch (e) {
			if (e instanceof ReleaseError) return fail(e.code === 'not_found' ? 404 : 409, { error: e.code, issues: e.issues });
			throw e;
		}
	}
};
