import { defineConfig, devices } from '@playwright/test'

// Speed runs on the production build (perf/README.md): its own port, its own build folder.
const port = Number(process.env.PERF_PORT ?? 5499)
export default defineConfig({
	timeout: 180_000,
	testDir: '.',
	testMatch: /\.perf\.ts$/,
	fullyParallel: false,
	workers: 1,
	use: { ...devices['Desktop Chrome'], channel: process.env.PERF_CHANNEL || undefined, viewport: { width: 1440, height: 900 }, baseURL: `http://localhost:${port}` },
	webServer: { command: `npx vite build --outDir dist-perf --emptyOutDir $([ -n "$PERF_SOURCEMAP" ] && echo --sourcemap) && npx vite preview --outDir dist-perf --port ${port} --strictPort`, cwd: '..', url: `http://localhost:${port}`, reuseExistingServer: false, timeout: 180_000 },
})
