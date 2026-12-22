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
	// Line numbers are on from the start.
	await expect(src.locator('.cm-lineNumbers')).toBeVisible()
	await settingsPage(page, 'Plain Text Mode')
	for (const id of ['full-width', 'minimap']) await page.getByTestId(`settings-plain-${id}`).click()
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
	// Drawn for the long note: a frame after the text went in, two px a line.
	await expect.poll(async () => (await map.boundingBox())!.height).toBeGreaterThan(500)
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

test('About lists the version, the source and everything it’s built with, grouped by type', async ({ page }) => {
	await start(page)
	await settingsPage(page, 'About')
	await expect(page.getByRole('dialog')).toContainText('Parasol Writer')
	await expect(page.getByRole('dialog').locator('img.pw-about-mark')).toHaveAttribute('src', '/brand/logo.svg')
	await expect(page.getByTestId('about-github')).toHaveAttribute('href', 'https://github.com/TomFrankly/parasol-writer')
	const credits = page.getByTestId('about-credits')
	for (const group of ['Packages', 'Themes', 'Fonts', 'Media']) await expect(credits.getByText(group, { exact: true }).first()).toBeVisible()
	await expect(credits).toContainText('Parasol UI')
	// Each painting links to where it came from.
	const marine = credits.getByRole('link', { name: /George_Inness_-_A_Marine/ })
	await marine.scrollIntoViewIfNeeded()
	await expect(marine).toHaveAttribute('href', /^https:\/\/commons\.wikimedia\.org\//)
	// No author's email address shows.
	expect(await credits.innerText()).not.toMatch(/@\w+\.\w+/)
	// It's a fixed list: search, no view settings.
	await expect(credits.getByRole('button', { name: 'Settings' })).toHaveCount(0)
	// The wheel over a row scrolls Settings' page (the list has nothing of its own to scroll).
	const body = page.locator('.parasol-settings-body')
	await body.evaluate((b) => (b.scrollTop = 0))
	const row = (await credits.getByText('SCOWL').first().boundingBox())!
	await page.mouse.move(row.x + 10, row.y + 5)
	await page.mouse.wheel(0, 400)
	await expect.poll(() => body.evaluate((b) => b.scrollTop)).toBeGreaterThan(300)
})

test('Plain Text Mode without margins or title fills the pane, and the path bar renames the note', async ({ page }) => {
	const errors = await start(page)
	await page.keyboard.press('Meta+Alt+S')
	const src = page.getByTestId('plain-text')
	await expect(src.locator('.cm-content')).toBeVisible()
	const page_ = page.getByTestId('page')
	await expect(page_.locator('.dv-title-field').first()).toBeVisible()
	const left = () => src.locator('.cm-content').evaluate((e) => e.getBoundingClientRect().left - e.closest('[data-testid="page"]')!.getBoundingClientRect().left)
	const before = await left()
	await settingsPage(page, 'Plain Text Mode')
	await page.getByTestId('settings-plain-full-width').click()
	await page.getByTestId('settings-plain-margins').click()
	await page.getByTestId('settings-plain-title').click()
	await page.keyboard.press('Escape')
	await expect(page.locator('[data-testid="page"].bare, [data-testid="page"] .bare').first()).toBeVisible()
	await expect(page_.locator('.dv-title-field')).toHaveCount(0)
	expect(await left()).toBeLessThan(before)
	// With no title, the name at the end of the path bar renames the note.
	const here = page.getByTestId('crumbs-item').last()
	await here.click()
	const input = page.getByTestId('crumbs-rename')
	await expect(input).toBeFocused()
	await input.fill('Kept name')
	await input.press('Escape')
	await expect(here).not.toHaveText('Kept name')
	await here.click({ button: 'right' })
	await input.fill('New name')
	await input.press('Enter')
	await expect(page.getByTestId('crumbs-item').last()).toHaveText('New name')
	expect(errors).toEqual([])
})

test('the palette keeps a deeply nested note’s name in view', async ({ page }) => {
	await start(page)
	await page.evaluate(async () => {
		let d = await (await navigator.storage.getDirectory()).getDirectoryHandle('Notes')
		for (const p of ['a-very-long-folder-name-for-testing', 'another-quite-long-folder-name-here', 'and-one-more-long-folder-name']) d = await d.getDirectoryHandle(p, { create: true })
		const w = await (await d.getFileHandle('deep-note.md', { create: true })).createWritable()
		await w.write('# Deep')
		await w.close()
		window.dispatchEvent(new Event('focus'))
	})
	await expect(page.getByText('a-very-long-folder-name-for-testing').first()).toBeVisible()
	await page.keyboard.press('Meta+P')
	await page.keyboard.type('deep-note')
	const label = page.locator('.parasol-palette-label', { hasText: 'deep-note' }).first()
	await expect(label).toBeVisible()
	expect(await label.evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(1)
})
