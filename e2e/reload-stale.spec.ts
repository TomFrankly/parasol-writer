import { expect, test } from '@playwright/test'

// A page from before a deploy names files that are gone: the server answers with the app's page
// (HTML), so the script never runs. The page reloads once and gets the new one.
test('a page whose script is gone reloads once, and no more than once a minute', async ({ page }) => {
	let loads = 0
	await page.route('**/*', async (route) => {
		const req = route.request()
		if (req.isNavigationRequest() && new URL(req.url()).pathname === '/') {
			loads++
			const res = await route.fetch()
			// The first two answers are the stale page: its script's address is under /assets/ and answers with HTML.
			const body = loads <= 2 ? (await res.text()).replace(/src="[^"]*(?:src\/main\.ts|assets\/index-[^"]*\.js)"/, 'src="/assets/index-gone.js"') : await res.text()
			return route.fulfill({ response: res, body })
		}
		if (req.url().includes('/assets/index-gone.js')) return route.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><title>x</title>' })
		return route.continue()
	})
	await page.goto('/')
	// One reload, 1.5s later; the second stale page doesn't reload again (so nothing loops).
	await expect.poll(() => loads, { timeout: 8000 }).toBe(2)
	await page.waitForTimeout(3000)
	expect(loads).toBe(2)
	await expect(page.getByTestId('welcome')).toHaveCount(0)
})
