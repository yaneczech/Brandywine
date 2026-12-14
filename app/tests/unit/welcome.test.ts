/**
 * Welcome wizard (audit A01): finishing is atomic. The fake database below
 * models commit/rollback — writes made inside db.transaction become visible
 * only when the callback resolves — so the tests check what an administrator
 * would actually find after a failed, repeated or skipped setup.
 * See welcome.db.test.ts for the same flows against real PostgreSQL.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { isRedirect } from '@sveltejs/kit';

type Write = { values: Record<string, unknown>; set: Record<string, unknown> };

const state = vi.hoisted(() => ({
	committed: [] as Write[],
	transactions: 0,
	steps: [] as string[],
	sampleError: null as Error | null,
}));

vi.mock('$env/dynamic/private', () => ({ env: {} }));
vi.mock('$lib/paraglide/runtime', () => ({ getLocale: () => 'en' }));
vi.mock('$server/auth', () => ({ hashPassword: async (plain: string) => `hashed:${plain}` }));
vi.mock('$server/lang-cache', () => ({ invalidateLangCache: vi.fn() }));
vi.mock('$server/sample-manual', () => ({
	lockWelcomeSetup: vi.fn(async () => { state.steps.push('lock'); }),
	createSampleManual: vi.fn(async () => {
		state.steps.push('sample');
		if (state.sampleError) throw state.sampleError;
	}),
}));
vi.mock('$db', () => {
	const executor = (sink: Write[]) => ({
		insert: () => ({
			values: (values: Record<string, unknown>) => ({
				onConflictDoUpdate: async ({ set }: { set: Record<string, unknown> }) => {
					state.steps.push('settings');
					sink.push({ values, set });
				},
			}),
		}),
	});
	return {
		db: {
			...executor(state.committed),
			transaction: async <T>(fn: (tx: unknown) => Promise<T>): Promise<T> => {
				state.transactions++;
				const pending: Write[] = [];
				const result = await fn(executor(pending)); // throws → pending is discarded (rollback)
				state.committed.push(...pending);
				return result;
			},
		},
	};
});

import { actions } from '../../src/routes/admin/welcome/+page.server';
import { createSampleManual, lockWelcomeSetup } from '$server/sample-manual';
import { invalidateLangCache } from '$server/lang-cache';

type Event = Parameters<typeof actions.finish>[0];

function event(fields: Record<string, string>, role = 'admin'): Event {
	const body = new FormData();
	for (const [k, v] of Object.entries(fields)) body.set(k, v);
	const request = new Request('http://localhost/admin/welcome?/finish', { method: 'POST', body });
	return { request, locals: { user: { role } } } as unknown as Event;
}

const valid = { name: 'Acme', primaryColor: '#AA3300', language: 'cs', accessMode: 'public', logoPath: '/uploads/logo.svg', sample: 'yes' };

beforeEach(() => {
	state.committed.length = 0;
	state.steps.length = 0;
	state.transactions = 0;
	state.sampleError = null;
	vi.clearAllMocks();
});

describe('welcome finish', () => {
	it('creates the sample and records onboarding in one transaction, settings last', async () => {
		expect(await actions.finish(event(valid))).toEqual({ done: true, sample: true });

		expect(state.transactions).toBe(1);
		expect(state.steps).toEqual(['lock', 'sample', 'settings']);
		const tx = vi.mocked(lockWelcomeSetup).mock.calls[0][0];
		expect(vi.mocked(createSampleManual)).toHaveBeenCalledWith(
			{ lang: 'cs', brandName: 'Acme', primary: '#AA3300', logoUrl: '/uploads/logo.svg' }, tx);
		expect(state.committed).toHaveLength(1);
		expect(state.committed[0].values).toMatchObject({ id: 1, name: 'Acme', primaryColor: '#aa3300', defaultLanguage: 'cs', logoPath: '/uploads/logo.svg' });
		expect(state.committed[0].set.onboardedAt).toBeInstanceOf(Date);
		expect(invalidateLangCache).toHaveBeenCalledOnce();
	});

	it('leaves onboarding unfinished when sample creation fails, and a retry completes it', async () => {
		state.sampleError = new Error('connection lost');
		await expect(actions.finish(event(valid))).rejects.toThrow('connection lost');

		expect(state.steps).toEqual(['lock', 'sample']);
		expect(state.committed).toEqual([]);
		expect(invalidateLangCache).not.toHaveBeenCalled();

		state.sampleError = null;
		expect(await actions.finish(event(valid))).toEqual({ done: true, sample: true });
		expect(state.committed).toHaveLength(1);
		expect(state.committed[0].set.onboardedAt).toBeInstanceOf(Date);
		expect(invalidateLangCache).toHaveBeenCalledOnce();
	});

	it('keeps the empty-manual choice: no sample, onboarding recorded', async () => {
		expect(await actions.finish(event({ ...valid, sample: 'no' }))).toEqual({ done: true, sample: false });

		expect(createSampleManual).not.toHaveBeenCalled();
		expect(state.steps).toEqual(['lock', 'settings']);
		expect(state.committed).toHaveLength(1);
		expect(state.committed[0].set.onboardedAt).toBeInstanceOf(Date);
	});

	it('stores only a hash for password access and omits an empty logo', async () => {
		await actions.finish(event({ ...valid, accessMode: 'password', password: 'correct horse', logoPath: '' }));
		const { values } = state.committed[0];
		expect(values.accessMode).toBe('password');
		expect(values.accessPassword).toBe('hashed:correct horse');
		expect(values).not.toHaveProperty('logoPath');
		expect(vi.mocked(createSampleManual).mock.calls[0][0].logoUrl).toBeNull();
	});

	it('rejects invalid input before touching the database', async () => {
		const result = await actions.finish(event({ ...valid, primaryColor: 'red' }));
		expect(result).toMatchObject({ status: 400, data: { step: 0, error: 'color' } });
		expect(state.transactions).toBe(0);
		expect(state.committed).toEqual([]);
	});

	it('forbids non-admins', async () => {
		await expect(actions.finish(event(valid, 'editor'))).rejects.toMatchObject({ status: 403 });
		expect(state.transactions).toBe(0);
	});
});

describe('welcome skip', () => {
	it('only records onboarding and redirects to the dashboard', async () => {
		const thrown = await Promise.resolve(actions.skip(event({}))).catch((e: unknown) => e);
		expect(isRedirect(thrown) && thrown.status === 303 && thrown.location === '/admin').toBe(true);

		expect(createSampleManual).not.toHaveBeenCalled();
		expect(state.committed).toHaveLength(1);
		expect(Object.keys(state.committed[0].set)).toEqual(['onboardedAt']);
	});
});
