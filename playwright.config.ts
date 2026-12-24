import { defineConfig, devices } from '@playwright/test';

// CI runs Chromium only (it installs just that). PW_BROWSERS=all adds Firefox and WebKit for a local cross-browser pass.
const all = process.env.PW_BROWSERS === 'all';

export default defineConfig({
	webServer: { command: 'pnpm run build && pnpm run preview', port: 4173 },
	testMatch: '**/*.e2e.{ts,js}',
	projects: [
		{ name: 'chromium', use: devices['Desktop Chrome'] },
		...(all
			? [
					{ name: 'firefox', use: devices['Desktop Firefox'] },
					{ name: 'webkit', use: devices['Desktop Safari'] }
				]
			: [])
	]
});
