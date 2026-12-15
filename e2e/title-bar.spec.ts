import { expect, test } from '@playwright/test'

// An installed app's title bar is the theme-color: it follows the theme, not a fixed white.
test('theme-color follows the theme shown', async ({ page }) => {
	await page.goto('/')
	const color = () => page.evaluate(() => [...document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')].map((m) => m.content))
	const body = () => page.evaluate(() => getComputedStyle(document.body).backgroundColor)
	await expect.poll(color).toEqual([await body()])
	const was = await body()
	// Another theme put on <html>, as the theme menu does.
	await page.evaluate(() => (document.documentElement.className = 'light-mode'))
	await expect.poll(body).not.toBe(was)
	await expect.poll(color).toEqual([await body()])
})
