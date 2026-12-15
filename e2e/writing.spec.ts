import { expect, test, type Page } from '@playwright/test'

async function start(page: Page) {
	const errors: string[] = []
	page.on('pageerror', (e) => errors.push(e.message))
	await page.setViewportSize({ width: 1440, height: 900 })
	await page.goto('/')
	await page.getByTestId('welcome-private').click()
	const ed = page.locator('[data-testid="page"] .ProseMirror')
	await expect(ed).toBeVisible()
	return { errors, ed }
}
const sideTab = (page: Page, name: string) => page.getByTestId('side-tabs').getByRole('tab', { name })

test('Headings lists the headings and zooms into one', async ({ page }) => {
	const { errors, ed } = await start(page)
	await ed.click()
	await page.keyboard.press('Meta+ArrowDown')
	await page.keyboard.type('\n## Part one\nFirst words.\n## Part two\nSecond words.')
	await sideTab(page, 'Headings').click()
	const items = page.getByTestId('headings').getByTestId('page-outline-item')
	await expect(items).toHaveText(['Part one', 'Part two'])
	await page.getByTestId('headings').getByTestId('page-outline-drill').nth(1).click()
	await expect(page.getByTestId('heading-path')).toBeVisible()
	await expect(ed).toContainText('Second words.')
	await expect(ed.getByText('First words.')).toBeHidden()
	await page.getByTestId('heading-path-page').click()
	await expect(ed.getByText('First words.')).toBeVisible()
	expect(errors).toEqual([])
})

test('Focus Mode puts the panes away and brings them back', async ({ page }) => {
	await start(page)
	await expect(page.getByTestId('side-tabs')).toBeVisible()
	await page.keyboard.press('Meta+Shift+M')
	await expect(page.getByTestId('side-tabs')).not.toBeInViewport()
	await expect(page.getByTestId('new-note')).not.toBeInViewport()
	await expect(page.locator('article.dv-page.focus')).toBeVisible()
	await page.keyboard.press('Meta+Shift+M')
	await expect(page.getByTestId('side-tabs')).toBeInViewport()
	await expect(page.getByTestId('new-note')).toBeInViewport()
})

test('Paper Mode and Hemingway Mode turn on from the note menu', async ({ page }) => {
	const { ed } = await start(page)
	await page.getByTestId('note-menu-button').click()
	await expect(page.getByTestId('writing-menu')).toBeVisible()
	await page.getByTestId('writing-menu').hover()
	await page.getByTestId('writing-paper').click()
	await expect(page.locator('article.dv-page.paper')).toBeVisible()
	// A ticked mode keeps the menu open: Escape closes the submenu, then the menu.
	await page.keyboard.press('Escape')
	await page.keyboard.press('Escape')
	await expect(page.getByRole('menu')).toHaveCount(0)
	await ed.getByText('Delete this note').click()
	await page.keyboard.press('Meta+Alt+E')
	// Hemingway: every paragraph but the one being typed in fades.
	await expect(ed).toHaveClass(/pm-hw-dimming/)
	await page.keyboard.press('Meta+Alt+E')
	await expect(ed).not.toHaveClass(/pm-hw-dimming/)
})

test('a plugin turned off takes its tab and commands away', async ({ page }) => {
	await start(page)
	await expect(sideTab(page, 'Writing Timer')).toBeVisible()
	await expect(page.getByTestId('status-timer')).toBeVisible()
	await page.keyboard.press('Meta+,')
	await page.getByRole('dialog').getByText('Plugins', { exact: true }).click()
	await page.getByTestId('plugin-timer').click()
	await page.keyboard.press('Escape')
	await expect(sideTab(page, 'Writing Timer')).toHaveCount(0)
	await expect(page.getByTestId('status-timer')).toHaveCount(0)
	await page.keyboard.press('Meta+K')
	await page.keyboard.type('Start Timer')
	await expect(page.getByRole('option', { name: /Start Timer/ })).toHaveCount(0)
	await page.keyboard.press('Escape')
	await page.reload()
	await expect(page.getByTestId('side-tabs')).toBeVisible()
	await expect(sideTab(page, 'Writing Timer')).toHaveCount(0)
})

test('the writing timer starts from its tab and shows in the status bar', async ({ page }) => {
	await start(page)
	await sideTab(page, 'Writing Timer').click()
	await page.getByTestId('timer-tab-dial-start').click()
	await expect(page.getByTestId('timer-tab-pause')).toBeVisible()
	await page.getByTestId('timer-tab-stop').click()
	await expect(page.getByTestId('timer-tab-dial-start')).toBeVisible()
	await expect(page.getByTestId('timer-tab')).toContainText('of 25m')
})

test('the word count shows under the page', async ({ page }) => {
	const { ed } = await start(page)
	await expect(page.locator('main')).toContainText(/\d+ words/)
	await ed.getByText('Delete this note').click()
	await page.keyboard.press('End')
	await page.keyboard.type(' one two three')
	await sideTab(page, 'Note Info').click()
	const before = Number((await page.getByTestId('note-info-words').textContent())?.replace(/,/g, ''))
	expect(before).toBeGreaterThan(30)
})

test('Nebula Sans can be picked as the editor font', async ({ page }) => {
	const { ed } = await start(page)
	await page.keyboard.press('Meta+,')
	await page.getByRole('dialog').getByText('Writing', { exact: true }).click()
	await page.getByTestId('writing-text-font').click()
	await page.getByRole('option', { name: 'Nebula Sans' }).click()
	await page.keyboard.press('Escape')
	await page.keyboard.press('Escape')
	await expect.poll(() => ed.evaluate((el) => getComputedStyle(el).fontFamily)).toContain('Nebula Sans')
	await expect.poll(() => page.evaluate(() => document.fonts.check('16px "Nebula Sans"'))).toBe(true)
})
