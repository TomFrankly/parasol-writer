import { defineConfig, devices } from '@playwright/test'

// The app in a headless Chromium, on ports of its own so it never meets the dev server: the dev
// build for most tests, and the production build (with its service worker) for the installed app's.
// PW_PORT and PW_PWA_PORT move them, when another copy of the app (a dev server) holds those ports.
const port = Number(process.env.PW_PORT ?? 5411)
const pwaPort = Number(process.env.PW_PWA_PORT ?? 5412)
// A made-up Unsplash key, so the dev build lists Unsplash; the tests answer api.unsplash.com themselves.
const UNSPLASH_TEST_KEY = 'test-key-for-playwright-not-a-real-unsplash-key'
export default defineConfig({
	timeout: 20_000,
	testDir: 'e2e',
	fullyParallel: false,
	use: { ...devices['Desktop Chrome'], viewport: { width: 1400, height: 900 } },
	projects: [
		{ name: 'app', testIgnore: /pwa\.spec\.ts/, use: { baseURL: `http://localhost:${port}` } },
		{ name: 'pwa', testMatch: /pwa\.spec\.ts/, use: { baseURL: `http://localhost:${pwaPort}` } },
	],
	webServer: [
		{ command: `npx vite --port ${port} --strictPort`, url: `http://localhost:${port}`, reuseExistingServer: false, env: { PORT: String(port), VITE_UNSPLASH_ACCESS_KEY: UNSPLASH_TEST_KEY } },
		{ command: `npx vite build --outDir dist-e2e --emptyOutDir && npx vite preview --outDir dist-e2e --port ${pwaPort} --strictPort`, url: `http://localhost:${pwaPort}`, reuseExistingServer: false, timeout: 120_000 },
	],
})
