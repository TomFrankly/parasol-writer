import { readFileSync, readdirSync } from 'node:fs'
import { expect, test } from '@playwright/test'

// (Playwright answers a fulfilled request's CORS itself, so the header names another site.)
// A museum's picture server that drops the CORS header (the Art Institute of Chicago's, behind its
// firewall) still gives a picture: shown as a background, only without motion.
test('a paper background from a site without CORS still loads, without motion', async ({ page }) => {
	const dir = 'parasol/ui/assets/paper/thumbs'
	const jpg = readFileSync(`${dir}/${readdirSync(dir).find((f) => /\.webp$/.test(f))}`)
	await page.route('https://pictures.example.org/**', (route) => route.fulfill({ status: 200, contentType: 'image/webp', headers: { 'access-control-allow-origin': 'https://elsewhere.example' }, body: jpg }))
	await page.goto('/')
	const result = await page.evaluate(async () => {
		// Vite serves the kit's module by its path; the browser imports it, not TypeScript.
		const path = '/parasol/ui/src/components/paper/preload.ts'
		const m = (await import(/* @vite-ignore */ path)) as typeof import('../parasol/ui/src/components/paper/preload')
		const img = await m.preloadPaper('https://pictures.example.org/painting.jpg')
		return { width: img?.naturalWidth ?? 0, drawable: m.paperDrawable(img) }
	})
	expect(result.width).toBeGreaterThan(0)
	expect(result.drawable).toBe(false)
})
