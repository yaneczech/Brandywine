import { test, expect, type Page } from '@playwright/test';

// Read-only responsive regression checks: no form is ever submitted and no
// settings are touched, so these run safely on empty and initialized instances.

const VIEWPORTS = [
	{ name: 'mobile-320', width: 320, height: 640 },
	{ name: 'mobile-390', width: 390, height: 844 },
	{ name: 'tablet-768', width: 768, height: 1024 },
	{ name: 'desktop', width: 1440, height: 900 }
] as const;

/**
 * Same hydration probe as manual.test.ts: waits until the SvelteKit router
 * intercepts a link click (it only starts after hydration), letting it do a
 * client-side navigation to `href`.
 */
async function waitForHydration(page: Page, href: string) {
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
	await page.waitForURL((url) => url.searchParams.has('hydration-probe'));
}

function probeHref(page: Page): string {
	const url = new URL(page.url());
	url.searchParams.set('hydration-probe', '1');
	return `${url.pathname}${url.search}`;
}

async function expectNoHorizontalOverflow(page: Page, context: string) {
	const metrics = await page.evaluate(() => {
		const root = document.documentElement;
		const offenders = Array.from(document.body.querySelectorAll<HTMLElement>('*'))
			.filter((el) => {
				const rect = el.getBoundingClientRect();
				return rect.width > 0 && rect.right > root.clientWidth + 1;
			})
			// Ignore descendants clipped by an ancestor that handles overflow itself
			.filter((el) => {
				for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
					const ox = getComputedStyle(p).overflowX;
					if (ox !== 'visible') return false;
				}
				return true;
			})
			.slice(0, 5)
			.map((el) => `${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : ''}${el.className && typeof el.className === 'string' ? `.${el.className.trim().split(/\s+/).join('.')}` : ''}`);
		return { scrollWidth: root.scrollWidth, clientWidth: root.clientWidth, offenders };
	});
	expect(
		metrics.scrollWidth,
		`${context}: page scrolls horizontally (${metrics.scrollWidth} > ${metrics.clientWidth}); offenders: ${metrics.offenders.join(', ') || 'n/a'}`
	).toBeLessThanOrEqual(metrics.clientWidth + 1);
}

function collectPageErrors(page: Page): string[] {
	const errors: string[] = [];
	page.on('pageerror', (error) => errors.push(error.stack ?? error.message));
	return errors;
}

for (const viewport of VIEWPORTS) {
	test.describe(`responsive @ ${viewport.name}`, () => {
		test.use({ viewport: { width: viewport.width, height: viewport.height } });

		test('manual homepage fits the viewport and search works by keyboard', async ({ page }) => {
			const pageErrors = collectPageErrors(page);
			const response = await page.goto('/');
			// Non-public access modes redirect elsewhere; only the public manual is covered here.
			test.skip(new URL(page.url()).pathname !== '/', 'Manual is not publicly accessible on this instance');
			expect(response?.status()).toBe(200);
			await expect(page.locator('h1').first()).toBeVisible();

			await waitForHydration(page, probeHref(page));
			await expectNoHorizontalOverflow(page, 'manual home');

			const dialog = page.getByRole('dialog');
			const trigger = page.locator('header button.search-trigger');
			if (await trigger.count() === 0) {
				expect(pageErrors).toEqual([]);
				return;
			}
			await expect(trigger).toBeVisible();

			// Keyboard: focus the trigger, open with Enter, search input receives focus
			await trigger.focus();
			await page.keyboard.press('Enter');
			await expect(dialog).toBeVisible();
			const input = dialog.locator('input[type="search"]');
			await expect(input).toBeFocused();
			await expectNoHorizontalOverflow(page, 'manual search open');

			// Typing and arrow keys must not close the dialog or move focus away
			await page.keyboard.type('a');
			await page.keyboard.press('ArrowDown');
			await page.keyboard.press('ArrowUp');
			await expect(input).toBeFocused();
			await expectNoHorizontalOverflow(page, 'manual search with query');

			// Escape closes and returns focus to the trigger
			await page.keyboard.press('Escape');
			await expect(dialog).toBeHidden();
			await expect(trigger).toBeFocused();

			// Global shortcut "/" opens search when not typing; Escape closes again
			await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
			await page.keyboard.press('/');
			await expect(dialog).toBeVisible();
			await expect(input).toBeFocused();
			await page.keyboard.press('Escape');
			await expect(dialog).toBeHidden();

			await expectNoHorizontalOverflow(page, 'manual home after search');
			expect(pageErrors).toEqual([]);
		});

		test('anonymous auth screen fits the viewport and password reveal toggles', async ({ page, browserName }) => {
			const pageErrors = collectPageErrors(page);
			await page.goto('/admin');
			// Empty instance lands on setup, initialized instance on login
			await expect(page).toHaveURL(/\/admin\/(login|setup)(?:\?|$)/);
			await waitForHydration(page, probeHref(page));

			const email = page.locator('form input[name="email"]');
			await expect(email).toBeVisible();
			await expectNoHorizontalOverflow(page, `auth screen ${new URL(page.url()).pathname}`);

			// Every password field ships a reveal button wired via aria-controls
			const revealButtons = page.locator('form button[type="button"][aria-controls][aria-pressed]');
			const count = await revealButtons.count();
			expect(count, 'auth screen must offer a password reveal button').toBeGreaterThan(0);

			for (let i = 0; i < count; i++) {
				const button = revealButtons.nth(i);
				const controls = await button.getAttribute('aria-controls');
				expect(controls).toBeTruthy();
				const field = page.locator(`[id="${controls}"]`);

				await expect(button).toBeVisible();
				await expect(field).toHaveAttribute('type', 'password');
				await expect(button).toHaveAttribute('aria-pressed', 'false');
				const hiddenLabel = await button.getAttribute('aria-label');

				// Reachable and operable from the keyboard
				// WebKit on macOS skips buttons with Tab by default, Alt+Tab reaches them
				const focusNextKey = browserName === 'webkit' && process.platform === 'darwin' ? 'Alt+Tab' : 'Tab';
				await field.focus();
				await page.keyboard.press(focusNextKey);
				await expect(button).toBeFocused();
				await page.keyboard.press('Enter');
				await expect(field).toHaveAttribute('type', 'text');
				await expect(button).toHaveAttribute('aria-pressed', 'true');
				expect(await button.getAttribute('aria-label')).not.toBe(hiddenLabel);
				await expectNoHorizontalOverflow(page, 'auth screen with password revealed');

				await page.keyboard.press('Space');
				await expect(field).toHaveAttribute('type', 'password');
				await expect(button).toHaveAttribute('aria-pressed', 'false');
			}

			// The reveal button must never submit the form
			await expect(page).toHaveURL(/\/admin\/(login|setup)(?:\?|$)/);
			expect(pageErrors).toEqual([]);
		});
	});
}
