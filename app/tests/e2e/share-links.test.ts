import { test, expect, type APIRequestContext } from '@playwright/test';

/**
 * Share links in the "Secret link" access mode, end to end. Needs an admin
 * account: set E2E_ADMIN_EMAIL and E2E_ADMIN_PASSWORD. The original access
 * mode is restored afterwards.
 */
const email = process.env.E2E_ADMIN_EMAIL;
const password = process.env.E2E_ADMIN_PASSWORD;

test.describe('manual share links', () => {
	test.skip(!email || !password, 'Set E2E_ADMIN_EMAIL and E2E_ADMIN_PASSWORD');

	let admin: APIRequestContext;
	let originalMode = 'public';

	test.beforeAll(async ({ playwright, baseURL }) => {
		admin = await playwright.request.newContext({ baseURL });
		const login = await admin.post('/api/auth/login', { data: { email, password } });
		expect(login.ok()).toBe(true);
		const settings = await (await admin.get('/api/settings')).json();
		originalMode = settings?.accessMode ?? 'public';
		const patch = await admin.patch('/api/settings', { data: { accessMode: 'token' } });
		expect(patch.ok()).toBe(true);
	});

	test.afterAll(async () => {
		await admin.patch('/api/settings', { data: { accessMode: originalMode } });
		await admin.dispose();
	});

	test('opens the manual with a link until it is revoked', async ({ page }) => {
		// Without a link, visitors land on the access page
		await page.goto('/');
		await expect(page).toHaveURL(/\/access\?return=/);

		const created = await admin.post('/api/share-links', { data: { label: 'E2E', expiry: '7d' } });
		expect(created.status()).toBe(201);
		const link = await created.json();
		expect(link.url).toMatch(/\/s\/[A-Za-z0-9_-]{43}$/);
		const sharePath = new URL(link.url).pathname;

		// The link opens the manual and leaves the address bar
		const response = await page.goto(sharePath);
		expect(response?.status()).toBe(200);
		await expect(page).toHaveURL(/\/$/);
		await expect(page.locator('h1')).toBeVisible();

		// Listed for the admin, without its token, and counted
		const list = await (await admin.get('/api/share-links')).json();
		const listed = list.find((item: { id: string }) => item.id === link.id);
		expect(listed).toMatchObject({ status: 'active', useCount: 1 });
		expect(JSON.stringify(list)).not.toContain(sharePath.slice(3));

		// Client-side navigation only reruns the page load; it must be gated too
		const pageOnly = '/__data.json?x-sveltekit-invalidated=001';
		expect((await (await page.request.get(pageOnly)).json()).type).toBe('data');

		// Revoking locks out the visitor who already opened it
		expect((await admin.delete(`/api/share-links/${link.id}`)).ok()).toBe(true);
		const revoked = await (await page.request.get(pageOnly)).json();
		expect(revoked).toMatchObject({ type: 'redirect' });
		expect(revoked.location).toMatch(/^\/access\?return=/);
		await page.goto('/');
		await expect(page).toHaveURL(/\/access\?return=/);

		await page.goto(sharePath);
		await expect(page).toHaveURL(/\/access\?link=expired/);
	});

	test('reports a link that does not exist', async ({ page }) => {
		await page.goto(`/s/${'x'.repeat(43)}`);
		await expect(page).toHaveURL(/\/access\?link=invalid/);
	});

	test('only admins manage links', async ({ playwright, baseURL }) => {
		const anonymous = await playwright.request.newContext({ baseURL });
		expect((await anonymous.get('/api/share-links')).status()).toBe(403);
		expect((await anonymous.post('/api/share-links', { data: { expiry: '7d' } })).status()).toBe(403);
		await anonymous.dispose();
	});
});
