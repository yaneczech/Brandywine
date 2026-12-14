import { defineConfig } from '@playwright/test';

const baseURL = process.env.E2E_BASE_URL || 'http://127.0.0.1:3000';
// Optional branded browser: E2E_BROWSER_CHANNEL=chrome runs the installed
// Google Chrome instead of Playwright's bundled Chromium.
const channel = process.env.E2E_BROWSER_CHANNEL || undefined;
const ci = Boolean(process.env.CI);

export default defineConfig({
	use: {
		baseURL,
		channel,
		// Failure diagnostics (written to test-results/, uploaded by CI)
		trace: 'retain-on-failure',
		screenshot: 'only-on-failure'
	},
	forbidOnly: ci,
	reporter: ci ? [['list'], ['html', { open: 'never', outputFolder: 'playwright-report' }]] : 'list',
	outputDir: 'test-results',
	webServer: process.env.E2E_BASE_URL ? undefined : {
		command: 'npm run build && node --env-file-if-exists=.env build',
		port: 3000,
		reuseExistingServer: !process.env.CI
	},
	testDir: 'tests/e2e',
	testMatch: '**/*.test.ts'
});
