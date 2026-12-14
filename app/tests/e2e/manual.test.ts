import { test, expect, type Page } from '@playwright/test';

const SETUP_PATH = '/admin/setup';

type MarkedWindow = Window & { __e2eDocument?: string };

/** Tags the current document so a later check can tell client-side navigation from a full page load. */
async function markDocument(page: Page): Promise<string> {
	const token = `doc-${Date.now()}-${Math.random().toString(36).slice(2)}`;
	await page.evaluate((value) => { (window as MarkedWindow).__e2eDocument = value; }, token);
	return token;
}

function documentMark(page: Page): Promise<string | undefined> {
	return page.evaluate(() => (window as MarkedWindow).__e2eDocument);
}

/**
 * Waits until the SvelteKit client router is live — it starts only after
 * hydration has finished — and lets it perform a client-side navigation to
 * `href`. A temporary link is clicked repeatedly; the router cancels the
 * click synchronously once it handles it. Until then, a window-level guard
 * cancels the browser's own navigation, so the page never leaves early.
 */
async function clientNavigate(page: Page, href: string) {
	await expect.poll(() => page.evaluate((target) => {
		const link = document.createElement('a');
		link.href = target;
		link.textContent = 'hydration probe';
		document.body.append(link);
		let intercepted = false;
		const guard = (event: MouseEvent) => {
			intercepted = event.defaultPrevented;
			event.preventDefault();
		};
		window.addEventListener('click', guard);
		try {
			link.click();
		} finally {
			window.removeEventListener('click', guard);
			link.remove();
		}
		return intercepted;
	}, href), {
		message: `SvelteKit router never took over a link to ${href} (page not hydrated)`,
		timeout: 15_000
	}).toBe(true);
}

test('manual home responds with visible content', async ({ page }) => {
	const response = await page.goto('/');
	expect(response?.status()).toBe(200);
	await expect(page.locator('h1')).toBeVisible();
});

test('admin requires authentication', async ({ page }) => {
	await page.goto('/admin');
	await expect(page).toHaveURL(/\/admin\/(login|setup)(?:\?|$)/);
	await expect(page.locator('input[type="email"]')).toBeVisible();
});

test('unknown manual page returns a real 404', async ({ request }) => {
	const response = await request.get('/__brandywine_missing_page__');
	expect(response.status()).toBe(404);
});

// Read-only: never submits the form, so no admin is created.
test('setup hydrates and stays interactive without page errors', async ({ page, request }) => {
	const probe = await request.get(SETUP_PATH, { maxRedirects: 0 });
	// Local runs against an instance that already has users cannot reach setup;
	// CI always starts from an empty database, so there it must be reachable.
	test.skip(probe.status() === 403 && !process.env.CI, 'Instance already set up; setup is only reachable on a fresh install');
	expect(probe.status(), 'setup must be reachable on a fresh database').toBe(200);

	const pageErrors: string[] = [];
	page.on('pageerror', (error) => pageErrors.push(error.stack ?? error.message));

	// Before a direct load: reach setup through the client router of a hydrated page
	expect((await page.goto('/'))?.status()).toBe(200);
	const homeDocument = await markDocument(page);
	await clientNavigate(page, SETUP_PATH);
	await expect(page).toHaveURL(/\/admin\/setup$/);
	await expect(page.locator('form input[name="email"]')).toBeVisible();
	expect(await documentMark(page), 'navigation to setup must stay client-side').toBe(homeDocument);
	expect(pageErrors, 'page errors before loading setup directly').toEqual([]);

	// After a direct load: setup itself must hydrate and hand over to the router
	expect((await page.goto(SETUP_PATH))?.status()).toBe(200);
	const setupDocument = await markDocument(page);
	await clientNavigate(page, `${SETUP_PATH}?hydration-probe=1`);
	await expect(page).toHaveURL(/\/admin\/setup\?hydration-probe=1$/);
	expect(await documentMark(page), 'setup must handle navigation client-side').toBe(setupDocument);

	const email = page.locator('form input[name="email"]');
	await email.fill('hydration-probe@example.com');
	await expect(email).toHaveValue('hydration-probe@example.com');
	await expect(page.locator('form button[type="submit"]')).toBeEnabled();
	expect(pageErrors, 'page errors after loading setup directly').toEqual([]);
});
