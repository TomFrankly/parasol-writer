import { devices, expect, test, type Page } from '@playwright/test'

// A phone (an iPhone 15's screen and touch, in Chromium): the shell's stack shows one screen at a
// time. Home is the sidebar, a folder pushes its notes, a note pushes its page; Back (the app's,
// the browser's) goes up a level.
const { defaultBrowserType: _browser, ...iphone } = devices['iPhone 15']
test.use({ ...iphone })

const SHOTS = process.env.PHONE_SHOTS
const stack = (page: Page) => page.locator('[data-parasol-desktop-shell]')
const noteOpen = (page: Page) => page.locator('.parasol-stack[data-open]')

async function start(page: Page) {
	const errors: string[] = []
	page.on('pageerror', (e) => errors.push(e.message))
	await page.goto('/')
	await page.getByTestId('welcome-private').click()
	await expect(stack(page)).toHaveAttribute('data-stack', 'home')
	await expect(page.locator('.parasol-sidebar').getByText('On This Device')).toBeVisible()
	return { errors }
}
/** Nothing runs off the screen's side. */
async function fits(page: Page) {
	await page.waitForTimeout(400) // past the screens' slide
	const { scroll, client } = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, client: document.documentElement.clientWidth }))
	expect(scroll).toBeLessThanOrEqual(client)
	const over = await page.evaluate(() =>
		[...document.querySelectorAll<HTMLElement>('.parasol-desktop-shell *')]
			.filter((el) => {
				const r = el.getBoundingClientRect()
				return r.width > 0 && r.right > innerWidth + 1 && getComputedStyle(el).visibility !== 'hidden' && !el.closest('[inert]')
			})
			.map((el) => el.className.toString().slice(0, 60)),
	)
	expect(over).toEqual([])
}
async function shot(page: Page, name: string) {
	if (SHOTS) await page.screenshot({ path: `${SHOTS}/phone-${name}.png` })
}

test('home, a folder, its notes and a note, one screen at a time; Back goes up a level', async ({ page }) => {
	const { errors } = await start(page)
	await fits(page)
	await shot(page, 'home')
	await page.locator('.parasol-sidebar').getByText('On This Device').click()
	await expect(stack(page)).toHaveAttribute('data-stack', 'page')
	await expect(page.getByTestId('note')).toHaveCount(1)
	await expect(noteOpen(page)).toHaveCount(0)
	// The list's header: Back to home, the folder's name, and its tools, all on the screen.
	await expect(page.locator('[data-stack-back]')).toBeVisible()
	for (const id of ['new-note', 'sort-notes', 'view-options', 'search-notes']) await expect(page.getByTestId(id)).toBeInViewport({ ratio: 1 })
	await fits(page)
	await shot(page, 'list')
	await page.getByTestId('note').first().click()
	await expect(noteOpen(page)).toHaveCount(1)
	await expect(page.getByTestId('phone-note').getByTestId('crumbs')).toContainText('Welcome')
	// One note at a time: no tabs, no notes pane or side pane beside it.
	await expect(page.getByTestId('note-tabs')).toHaveCount(0)
	await expect(page.getByTestId('note-back')).toBeInViewport({ ratio: 1 })
	await expect(page.getByTestId('note-menu-button')).toBeInViewport({ ratio: 1 })
	await fits(page)
	await shot(page, 'note')
	await page.getByTestId('note-back').click()
	await expect(noteOpen(page)).toHaveCount(0)
	await expect(stack(page)).toHaveAttribute('data-stack', 'page')
	await page.locator('[data-stack-back]').click()
	await expect(stack(page)).toHaveAttribute('data-stack', 'home')
	expect(errors).toEqual([])
})

test('the browser’s Back goes up a level, from the note to its list and on to home', async ({ page }) => {
	const { errors } = await start(page)
	await page.getByTestId('all-notes').click()
	await page.getByTestId('note').first().click()
	await expect(noteOpen(page)).toHaveCount(1)
	await page.goBack()
	await expect(noteOpen(page)).toHaveCount(0)
	await expect(stack(page)).toHaveAttribute('data-stack', 'page')
	await page.goBack()
	await expect(stack(page)).toHaveAttribute('data-stack', 'home')
	expect(errors).toEqual([])
})

test('New Note, from home or the list, lands on the new note’s screen', async ({ page }) => {
	const { errors } = await start(page)
	await page.getByTestId('sidebar-new-note').click()
	await expect(noteOpen(page)).toHaveCount(1)
	await expect(page.getByTestId('phone-note').getByTestId('crumbs')).toContainText('Untitled')
	await fits(page)
	await page.getByTestId('note-back').click()
	await expect(page.getByTestId('note')).toHaveCount(2)
	await page.getByTestId('new-note').click()
	await expect(noteOpen(page)).toHaveCount(1)
	await expect(page.getByTestId('phone-note').getByTestId('crumbs')).toContainText('Untitled 2')
	expect(errors).toEqual([])
})

test('the side pane opens as a sheet over the note, and closes', async ({ page }) => {
	const { errors } = await start(page)
	await page.getByTestId('all-notes').click()
	await page.getByTestId('note').first().click()
	await page.getByTestId('side-sheet-open').click()
	const sheet = page.getByTestId('side-sheet')
	await expect(sheet).toBeVisible()
	await expect(sheet.getByTestId('side-tabs')).toBeVisible()
	await fits(page)
	await shot(page, 'side-pane')
	await sheet.locator('[data-slot="dialog-close"]').click()
	await expect(sheet).toHaveCount(0)
	// The note is still the screen.
	await expect(noteOpen(page)).toHaveCount(1)
	expect(errors).toEqual([])
})

test('a wide window keeps the open note, and a phone width shows it again', async ({ page }) => {
	const { errors } = await start(page)
	await page.getByTestId('sidebar-new-note').click()
	await expect(noteOpen(page)).toHaveCount(1)
	await page.locator('[data-testid="phone-note"] [data-testid="page"] .ProseMirror').click()
	await page.keyboard.type('Kept across the resize')
	await page.setViewportSize({ width: 1280, height: 800 })
	await expect(stack(page)).not.toHaveAttribute('data-stack')
	await expect(page.getByTestId('crumbs')).toContainText('Untitled')
	await expect(page.locator('[data-testid="page"] .ProseMirror')).toContainText('Kept across the resize')
	await page.setViewportSize({ width: 393, height: 852 })
	await expect(stack(page)).toHaveAttribute('data-stack', 'page')
	await expect(noteOpen(page)).toHaveCount(1)
	await expect(page.locator('[data-testid="phone-note"] [data-testid="page"] .ProseMirror')).toContainText('Kept across the resize')
	expect(errors).toEqual([])
})

test('Focus Mode, Plain Text Mode and the Teleprompter work on the note screen', async ({ page }) => {
	const { errors } = await start(page)
	await page.getByTestId('all-notes').click()
	await page.getByTestId('note').first().click()
	await page.getByTestId('focus-button').click()
	await expect(page.locator('[data-testid="phone-note"] [data-testid="page"]')).toBeVisible()
	await fits(page)
	await page.getByTestId('focus-exit').click()
	await expect(page.getByTestId('focus-button')).toBeVisible()
	await page.getByTestId('note-menu-button').click()
	await page.getByTestId('mode-plain').click()
	await page.keyboard.press('Escape')
	await expect(page.locator('[data-testid="phone-note"] .cm-content')).toContainText('plain Markdown files')
	await fits(page)
	// The Teleprompter, over the whole screen.
	await page.getByTestId('note-menu-button').click()
	await page.getByTestId('mode-plain').click()
	await page.keyboard.press('Escape')
	await page.getByTestId('note-menu-button').click()
	await page.getByTestId('writing-teleprompter').click()
	await expect(page.locator('.parasol-teleprompter')).toBeVisible()
	await page.keyboard.press('Escape')
	await expect(page.locator('.parasol-teleprompter')).toHaveCount(0)
	expect(errors).toEqual([])
})
