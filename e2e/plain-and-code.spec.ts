import { expect, test, type Page } from '@playwright/test'

async function start(page: Page) {
	const errors: string[] = []
	page.on('pageerror', (e) => errors.push(e.message))
	await page.setViewportSize({ width: 1600, height: 900 })
	await page.goto('/')
	await page.getByTestId('welcome-private').click()
	await expect(page.locator('[data-testid="page"] .ProseMirror')).toBeVisible()
	return errors
}
async function settingsPage(page: Page, name: string) {
	await page.getByRole('button', { name: 'Settings', exact: true }).click()
	await page.getByRole('dialog').getByText(name, { exact: true }).click()
}
async function pickSyntax(page: Page, name: string) {
	await settingsPage(page, 'Appearance')
	const trigger = page.getByTestId('settings-syntax-theme')
	await trigger.scrollIntoViewIfNeeded()
	await trigger.click()
	await expect(page.getByRole('listbox')).toBeVisible()
	await page.getByRole('option', { name, exact: true }).click()
	await expect(trigger).toHaveText(name)
	await page.keyboard.press('Escape')
	await expect(page.getByRole('dialog')).toBeHidden()
}
/** The nearest scrolling ancestor of the plain text editor: the page's scroller. */
const scrollerOf = (page: Page) =>
	page.getByTestId('plain-text').evaluateHandle((e) => {
		let n = e.parentElement
		while (n && !/(auto|scroll)/.test(getComputedStyle(n).overflowY)) n = n.parentElement
		return n!
	})

test('the palette’s text starts the same distance from its icon on the commands and on a page', async ({ page }) => {
	await start(page)
	await page.keyboard.press('Meta+K')
	const pal = page.locator('.parasol-palette')
	const gap = (icon: string) => pal.evaluate((e, sel) => e.querySelector('.parasol-palette-field input')!.getBoundingClientRect().left - e.querySelector(sel)!.getBoundingClientRect().right, icon)
	const left = (icon: string) => pal.evaluate((e, sel) => e.querySelector(sel)!.getBoundingClientRect().left - e.getBoundingClientRect().left, icon)
	// 200px wider than the kit's 42.5rem.
	const rem = await page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).fontSize))
	expect(Math.round(await pal.evaluate((e) => (e as HTMLElement).offsetWidth))).toBe(Math.round(42.5 * rem + 200))
	const glass = { gap: await gap('.parasol-palette-glass'), left: await left('.parasol-palette-glass') }
	await page.keyboard.type('Search Notes')
	await page.keyboard.press('Enter')
	await expect(pal.locator('.parasol-palette-back')).toBeVisible()
	expect(Math.abs((await gap('.parasol-palette-back svg')) - glass.gap)).toBeLessThan(0.5)
	expect(Math.abs((await left('.parasol-palette-back svg')) - glass.left)).toBeLessThan(0.5)
})

test('Plain Text Mode’s settings: full width, line numbers and a minimap that scrolls the page', async ({ page }) => {
	const errors = await start(page)
	await page.setViewportSize({ width: 2000, height: 900 })
	await page.keyboard.press('Meta+Alt+S')
	const src = page.getByTestId('plain-text')
	await expect(src.locator('.cm-content')).toBeVisible()
	const narrow = await src.evaluate((e) => e.getBoundingClientRect().width)
	await expect(src.locator('.cm-lineNumbers')).toHaveCount(0)
	await settingsPage(page, 'Plain Text Mode')
	for (const id of ['full-width', 'line-numbers', 'minimap']) await page.getByTestId(`settings-plain-${id}`).click()
	await page.keyboard.press('Escape')
	await expect(src.locator('.cm-lineNumbers')).toBeVisible()
	await expect(src.locator('.pw-minimap canvas')).toBeVisible()
	expect(await src.evaluate((e) => e.getBoundingClientRect().width)).toBeGreaterThan(narrow + 50)

	// A long note: the map stays in view as the page scrolls, and a click near its foot scrolls there.
	await src.locator('.cm-content').click()
	await page.keyboard.press('Meta+ArrowDown')
	await page.keyboard.insertText('\n' + Array.from({ length: 300 }, (_, i) => `Line ${i} ` + 'words '.repeat(i % 9)).join('\n'))
	const scroller = await scrollerOf(page)
	await scroller.evaluate((n: HTMLElement) => (n.scrollTop = 3000))
	const map = src.locator('.pw-minimap')
	await expect.poll(async () => (await map.boundingBox())!.y).toBeLessThan(200)
	const box = (await map.boundingBox())!
	await page.mouse.click(box.x + 40, box.y + box.height - 4)
	await expect.poll(() => scroller.evaluate((n: HTMLElement) => n.scrollTop)).toBeGreaterThan(6000)
	expect(errors).toEqual([])
})

test('a syntax theme colors code blocks in a light and a dark version; Match App Theme gives the theme’s own back', async ({ page }) => {
	const errors = await start(page)
	await page.keyboard.press('Meta+Alt+S')
	await page.getByTestId('plain-text').locator('.cm-content').click()
	await page.keyboard.press('Meta+ArrowDown')
	await page.keyboard.insertText('\n```ts\nconst x = 42\n```\n')
	await page.keyboard.press('Meta+Alt+S')
	const keyword = page.locator('.pm-code-block .hljs-keyword').first()
	await expect(keyword).toBeVisible()
	const own = await keyword.evaluate((e) => getComputedStyle(e).color)
	await pickSyntax(page, 'GitHub')
	// The app's theme is dark: GitHub Dark's keyword red.
	await expect.poll(() => keyword.evaluate((e) => getComputedStyle(e).color)).toBe('rgb(255, 123, 114)')
	// In a light theme the same setting shows GitHub Light's.
	await page.evaluate(() => (document.documentElement.style.colorScheme = 'light'))
	await expect.poll(() => keyword.evaluate((e) => getComputedStyle(e).color)).toBe('rgb(207, 34, 46)')
	await page.evaluate(() => (document.documentElement.style.colorScheme = 'dark'))
	await pickSyntax(page, 'Match App Theme')
	await expect.poll(() => keyword.evaluate((e) => getComputedStyle(e).color)).toBe(own)
	expect(errors).toEqual([])
})

test('About lists the version, the source and every bundled package', async ({ page }) => {
	await start(page)
	await settingsPage(page, 'About')
	await expect(page.getByRole('dialog')).toContainText('Parasol Writer')
	await expect(page.getByTestId('about-github')).toHaveAttribute('href', 'https://github.com/TomFrankly/parasol-writer')
	const rows = page.getByTestId('about-packages').locator('li')
	expect(await rows.count()).toBeGreaterThan(40)
	await expect(page.getByTestId('about-packages')).toContainText('prosemirror-view')
	// No author's email address shows.
	expect(await page.getByTestId('about-packages').innerText()).not.toMatch(/@\w+\.\w+/)
})
