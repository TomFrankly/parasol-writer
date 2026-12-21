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
				if (!(r.width > 0 && r.right > innerWidth + 1 && getComputedStyle(el).visibility !== 'hidden' && !el.closest('[inert]'))) return false
				// What a box cuts at its own edge (a long title, ending in an ellipsis) isn't off the screen.
				for (let up = el.parentElement; up; up = up.parentElement) if (getComputedStyle(up).overflowX !== 'visible' && up.getBoundingClientRect().right <= innerWidth + 1) return false
				return true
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
	// The tools are icons in the header's row, each with its tooltip, not on a row of their own under it.
	await expect(page.locator('.parasol-list-toolbar')).toHaveCount(0)
	for (const id of ['sort-notes', 'view-options', 'search-notes', 'new-note']) await expect(page.locator('.parasol-list-header').getByTestId(id)).toBeVisible()
	await expect(page.getByTestId('sort-notes')).toHaveAccessibleName(/Sort/)
	await expect(page.getByTestId('view-options')).toHaveAccessibleName(/View Options/)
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

test('a note’s row is two lines: its title, then one date and its opening words, each cut to the row', async ({ page }) => {
	const { errors } = await start(page)
	await page.getByTestId('sidebar-new-note').click()
	await expect(noteOpen(page)).toHaveCount(1)
	await expect(page.getByTestId('phone-note').getByTestId('crumbs')).toContainText('Untitled')
	await page.locator('[data-testid="phone-note"] [data-testid="page"] textarea').first().fill('A title long enough that it can’t fit on one line of a phone’s screen')
	await page.keyboard.press('Enter')
	await page.keyboard.type('Opening words that run on well past the end of the row, so the line under the title has to be cut short too.')
	await expect(page.getByTestId('phone-note').getByTestId('crumbs')).toContainText('A title long enough')
	await page.getByTestId('note-back').click()
	const row = page.getByTestId('note').filter({ hasText: 'A title long enough' })
	await expect(row).toHaveCount(1)
	// One date (a time today, as the list is sorted by Modified), then the note's text.
	const line = row.getByTestId('note-line')
	await expect(line).toHaveText(/^\d{1,2}:\d{2} [AP]M Opening words that run on/)
	await expect(row.locator('.parasol-list-item-meta')).toHaveCount(0)
	// Two lines, each one line high and ending in an ellipsis.
	const title = row.locator('.parasol-list-item-title')
	for (const part of [title, line]) {
		const { cut, lines, ellipsis } = await part.evaluate((el) => ({ cut: el.scrollWidth > el.clientWidth, lines: Math.round(el.getBoundingClientRect().height / parseFloat(getComputedStyle(el).lineHeight)), ellipsis: getComputedStyle(el).textOverflow }))
		expect({ cut, lines, ellipsis }).toEqual({ cut: true, lines: 1, ellipsis: 'ellipsis' })
	}
	const [rowBox, titleBox, lineBox] = [await row.boundingBox(), await title.boundingBox(), await line.boundingBox()]
	expect(lineBox!.y).toBeGreaterThan(titleBox!.y)
	expect(rowBox!.height).toBeLessThan(titleBox!.height * 4)
	await fits(page)
	await shot(page, 'rows')
	// A wide window draws the row as it did: the date at the title's end, and no phone line.
	await page.setViewportSize({ width: 1280, height: 800 })
	await expect(page.getByTestId('note-line')).toHaveCount(0)
	await expect(page.locator('.parasol-list-toolbar')).toHaveCount(1)
	expect(errors).toEqual([])
})

test('a browser that can’t open folders (a phone’s, the phone app) has no Open Folder…', async ({ page }) => {
	await page.addInitScript(() => delete (window as { showDirectoryPicker?: unknown }).showDirectoryPicker)
	const { errors } = await start(page)
	await expect(page.getByTestId('all-notes')).toBeVisible()
	await expect(page.getByTestId('sidebar-open-folder')).toHaveCount(0)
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
	// Its title has the caret, once the screen has turned to it.
	await expect(page.locator('[data-testid="phone-note"] [data-testid="page"] textarea').first()).toBeFocused()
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
	// No Enter Full Screen: the app already has the phone's whole screen.
	await expect(page.getByTestId('writing-teleprompter')).toBeVisible()
	await expect(page.getByTestId('full-screen')).toHaveCount(0)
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

test.describe('a Notes workspace', () => {
	const listed = (page: Page) => page.getByTestId('notes-list').locator('[data-row-id]')
	/** A first visit that picks Notes: it opens on the welcome note, with its list behind it. */
	async function startNotes(page: Page) {
		const errors: string[] = []
		page.on('pageerror', (e) => errors.push(e.message))
		await page.goto('/')
		await page.getByTestId('workspace-kind-database').click()
		await page.getByTestId('welcome-create').click()
		await expect(page.getByTestId('notes-list')).toBeAttached({ timeout: 15000 })
		await expect(noteOpen(page)).toHaveCount(1)
		return { errors }
	}

	test('a visit starts on the note, drawn from its kept copy before the workspace has opened, and typing works once it has', async ({ page }) => {
		test.setTimeout(60000) // two reloads, one with the vault held back
		const { errors } = await startNotes(page)
		const copy = page.getByTestId('start-note')
		const note = page.locator('[data-testid="phone-note"] .ProseMirror')
		await expect(note).toContainText('Your notes are kept')
		// The copy is kept a moment after the note opens (not as it is typed in).
		await expect.poll(() => page.evaluate(() => localStorage.getItem('parasol-writer:first-screen') ?? ''), { timeout: 10000 }).toContain('Your notes are kept')

		// The next visit, with the vault's worker and database held back.
		let held = 0
		await page.route(/sqlite/, async (route) => {
			held++
			await new Promise((done) => setTimeout(done, 2000))
			await route.continue()
		})
		await page.reload()
		await expect(copy.locator('.ProseMirror')).toContainText('Your notes are kept', { timeout: 1500 })
		expect(held).toBeGreaterThan(0)
		// The note's screen is in front, with no slide from home, and the workspace isn't open yet.
		await expect(stack(page)).toHaveAttribute('data-stack', 'page')
		await expect(note).toHaveCount(0)
		await expect(page.getByTestId('notes-list')).toHaveCount(0)
		// Nothing can be typed into the copy.
		expect(await copy.locator('.ProseMirror').evaluate((el: HTMLElement) => el.inert)).toBe(true)

		// A tap on the copy's text isn't lost: the caret is there once the note's own page is in.
		const line = (await copy.locator('.ProseMirror p').first().boundingBox())!
		await page.mouse.click(line.x + 40, line.y + line.height / 2)
		expect(await page.evaluate(() => document.activeElement?.closest('.ProseMirror'))).toBeNull()

		// The workspace opens: the note's own page takes the copy's place, and takes typing.
		await expect(copy).toHaveCount(0, { timeout: 15000 })
		await expect(note).toContainText('Your notes are kept')
		await expect.poll(() => page.evaluate(() => !!document.activeElement?.closest('[data-testid="phone-note"] .ProseMirror'))).toBe(true)
		await page.keyboard.type(' Typed after.')
		await expect(note.locator('p').first()).toContainText('Typed after.')
		await expect(note).toContainText('Typed after.')
		// What was typed is in the next copy, and the note was not changed by having been drawn from one.
		await expect.poll(() => page.evaluate(() => localStorage.getItem('parasol-writer:first-screen') ?? ''), { timeout: 10000 }).toContain('Typed after.')
		await page.unroute(/sqlite/)
		await page.reload()
		await expect(copy).toHaveCount(0, { timeout: 15000 })
		await expect(note).toContainText('Typed after.')
		expect(await note.innerText()).toMatch(/^Your /)
		expect(errors).toEqual([])
	})

	test('the list has one bar: Back, its name, the view’s tools and New Note', async ({ page }) => {
		const { errors } = await startNotes(page)
		await page.getByTestId('note-back').click()
		await expect(noteOpen(page)).toHaveCount(0)
		const list = page.getByTestId('notes-list')
		const bar = list.getByTestId('toolbar')
		await expect(list.locator('.parasol-list-header')).toHaveCount(0)
		await expect(bar.getByRole('heading', { name: 'Notes' })).toBeVisible()
		for (const part of [bar.locator('[data-stack-back]'), bar.getByTestId('sort-notes'), bar.getByTestId('search-button'), bar.getByTestId('settings-toggle'), bar.getByTestId('new-note')]) await expect(part).toBeInViewport({ ratio: 1 })
		// The rows start right under it.
		const [barBox, rowBox] = [await bar.boundingBox(), await listed(page).first().boundingBox()]
		expect(rowBox!.y - (barBox!.y + barBox!.height)).toBeLessThan(24)
		// New Note is in the bar, so the list doesn't end with a New row of its own.
		await expect(list.getByTestId('list-new')).toBeHidden()
		await fits(page)
		await shot(page, 'notes-list')
		// New Note there still lands on the new note's screen.
		await bar.getByTestId('new-note').click()
		await expect(noteOpen(page)).toHaveCount(1)
		await expect(page.getByTestId('phone-note').getByTestId('page-title')).toHaveValue('')
		expect(errors).toEqual([])
	})

	test('a note’s row is two lines: its name, then one short date', async ({ page }) => {
		const { errors } = await startNotes(page)
		await page.getByTestId('note-back').click()
		await page.getByTestId('new-note').click()
		const title = page.getByTestId('phone-note').getByTestId('page-title')
		await title.fill('A name long enough that it can’t fit on one line of a phone’s screen')
		await page.keyboard.press('Enter')
		await page.getByTestId('note-back').click()
		const row = listed(page).filter({ hasText: 'A name long enough' })
		await expect(row).toHaveCount(1)
		// Sorted by Last edited, so that's the date: short (a time today), and Created isn't shown beside it.
		await expect(row.locator('[data-field="edited"]')).toHaveText(/^(Last edited: )?\d{1,2}:\d{2}\s[AP]M\s*$/)
		await expect(row.locator('[data-field="created"]')).toBeHidden()
		const name = row.getByTestId('title-text')
		const { cut, lines } = await name.evaluate((el) => ({ cut: el.scrollWidth > el.clientWidth, lines: Math.round(el.getBoundingClientRect().height / parseFloat(getComputedStyle(el).lineHeight)) }))
		expect({ cut, lines }).toEqual({ cut: true, lines: 1 })
		// The welcome note's tag follows its date on the same line.
		const welcome = listed(page).filter({ hasText: 'Welcome' })
		const [dateBox, tagBox] = [await welcome.locator('[data-field="edited"]').boundingBox(), await welcome.locator('[data-field="tags"]').boundingBox()]
		expect(tagBox!.x).toBeGreaterThan(dateBox!.x)
		expect(Math.abs(tagBox!.y + tagBox!.height / 2 - (dateBox!.y + dateBox!.height / 2))).toBeLessThan(6)
		expect((await row.boundingBox())!.height).toBe((await welcome.boundingBox())!.height)
		await fits(page)
		await shot(page, 'notes-rows')
		// A wide window shows both dates in full, under a header of its own.
		await page.setViewportSize({ width: 1280, height: 800 })
		await expect(page.getByTestId('notes-list').locator('.parasol-list-header')).toHaveCount(1)
		await expect(row.locator('[data-field="created"]')).toBeVisible()
		await expect(row.locator('[data-field="edited"]')).toContainText(/\d{4}/)
		expect(errors).toEqual([])
	})

	test('a note’s menu has no Enter Full Screen', async ({ page }) => {
		const { errors } = await startNotes(page)
		await page.getByTestId('phone-note').getByTestId('block-page-menu').click()
		await expect(page.getByTestId('writing-focus')).toBeVisible()
		await expect(page.getByTestId('full-screen')).toHaveCount(0)
		expect(errors).toEqual([])
	})
})
