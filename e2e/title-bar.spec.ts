import { expect, test } from '@playwright/test'

// An installed app's title bar is the theme-color: it follows the theme, not a fixed white.
test('theme-color follows the theme shown', async ({ page }) => {
	await page.goto('/')
	const color = () => page.evaluate(() => [...document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')].map((m) => m.content))
	// What the title bar sits on: the background at the window's top-left corner.
	const body = () =>
		page.evaluate(() => {
			for (let el = document.elementFromPoint(8, 1); el && el !== document.documentElement; el = el.parentElement) {
				const bg = getComputedStyle(el).backgroundColor
				if (!/^(transparent|rgba\(.*,\s*0\))$/.test(bg)) return bg
			}
			return getComputedStyle(document.body).backgroundColor
		})
	await expect.poll(color).toEqual([await body()])
	const was = await body()
	// Another theme put on <html>, as the theme menu does.
	await page.evaluate(() => (document.documentElement.className = 'light-mode'))
	await expect.poll(body).not.toBe(was)
	await expect.poll(color).toEqual([await body()])
})
