import { defineConfig, devices } from '@playwright/test';

// CI runs Chromium only (it installs just that). PW_BROWSERS=all adds Firefox and WebKit for a local cross-browser pass.
const all = process.env.PW_BROWSERS === 'all';

export default defineConfig({
	webServer: {
		command: 'pnpm run build && pnpm run preview',
		port: 4173,
		// The build alone can take most of the default minute.
		timeout: 180_000,
		// Placeholders, so the sign-in pages show every method. Tests answer the auth calls themselves: nothing is sent.
		env: {
			RESEND_API_KEY: 'e2e-placeholder',
			EMAIL_FROM: 'MovieLoom <e2e@example.invalid>',
			GOOGLE_CLIENT_ID: 'e2e-placeholder',
			GOOGLE_CLIENT_SECRET: 'e2e-placeholder'
		}
	},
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
