import { defineConfig, devices } from '@playwright/test'

// The app in a headless Chromium, on ports of its own so it never meets the dev server: the dev
// build for most tests, and the production build (with its service worker) for the installed app's.
export default defineConfig({
	timeout: 20_000,
	testDir: 'e2e',
	fullyParallel: false,
	use: { ...devices['Desktop Chrome'], viewport: { width: 1400, height: 900 } },
	projects: [
		{ name: 'app', testIgnore: /pwa\.spec\.ts/, use: { baseURL: 'http://localhost:5411' } },
		{ name: 'pwa', testMatch: /pwa\.spec\.ts/, use: { baseURL: 'http://localhost:5412' } },
	],
	webServer: [
		{ command: 'npx vite --port 5411 --strictPort', url: 'http://localhost:5411', reuseExistingServer: false, env: { PORT: '5411' } },
		{ command: 'npx vite build --outDir dist-e2e --emptyOutDir && npx vite preview --outDir dist-e2e --port 5412 --strictPort', url: 'http://localhost:5412', reuseExistingServer: false, timeout: 120_000 },
	],
})
