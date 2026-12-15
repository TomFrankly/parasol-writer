import { defineConfig, devices } from '@playwright/test'

// The app in a headless Chromium, on its own port so it never meets the dev server.
export default defineConfig({
	testDir: 'e2e',
	timeout: 60_000,
	fullyParallel: false,
	use: { baseURL: 'http://localhost:5411', ...devices['Desktop Chrome'], viewport: { width: 1400, height: 900 } },
	webServer: { command: 'npx vite --port 5411 --strictPort', url: 'http://localhost:5411', reuseExistingServer: false, env: { PORT: '5411' } },
})
