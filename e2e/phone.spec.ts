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
	await expect(page.getByTestId('phone-note').getByTestId('phone-title')).toContainText('Welcome')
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
	await expect(page.getByTestId('phone-note').getByTestId('phone-title')).toContainText('Untitled')
	await page.locator('[data-testid="phone-note"] [data-testid="page"] textarea').first().fill('A title long enough that it can’t fit on one line of a phone’s screen')
	await page.keyboard.press('Enter')
	await page.keyboard.type('Opening words that run on well past the end of the row, so the line under the title has to be cut short too.')
	await expect(page.getByTestId('phone-note').getByTestId('phone-title')).toContainText('A title long enough')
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
	await expect(page.getByTestId('phone-note').getByTestId('phone-title')).toContainText('Untitled')
	// Its title has the caret, once the screen has turned to it.
	await expect(page.locator('[data-testid="phone-note"] [data-testid="page"] textarea').first()).toBeFocused()
	await fits(page)
	await page.getByTestId('note-back').click()
	await expect(page.getByTestId('note')).toHaveCount(2)
	await page.getByTestId('new-note').click()
	await expect(noteOpen(page)).toHaveCount(1)
	await expect(page.getByTestId('phone-note').getByTestId('phone-title')).toContainText('Untitled 2')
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

test('a note has no Focus Mode on a phone, and Plain Text Mode and the Teleprompter work', async ({ page }) => {
	const { errors } = await start(page)
	await page.getByTestId('all-notes').click()
	await page.getByTestId('note').first().click()
	// A note already has the phone's whole screen: no Focus Mode, by button or by key.
	await expect(page.getByTestId('focus-button')).toHaveCount(0)
	await page.keyboard.press('ControlOrMeta+Shift+M')
	await expect(page.locator('html')).not.toHaveAttribute('data-focus-mode')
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
	const home = (page: Page) => page.getByTestId('phone-home')
	const note = (page: Page) => page.getByTestId('phone-note')
	/** The one in front: each list screen has its own bar and Back, and the ones under it stay in the page. */
	const shown = (page: Page, id: string) => page.locator(`[data-testid="${id}"]:visible:not([inert] *)`).last()
	const recent = (page: Page) => home(page).getByTestId('home-recent-note')
	/** The New menu of a list's bar, once that list is the screen in front (until then the bar in front is the one of the screen under it). */
	async function newMenu(page: Page) {
		await expect(shown(page, 'list-title')).toBeVisible()
		await shown(page, 'bar-new').click()
		await expect(page.getByTestId('bar-new-menu')).toBeVisible()
	}
	/** A first visit that picks Notes: it opens on Home, with the welcome note in Recent. */
	async function startNotes(page: Page) {
		const errors: string[] = []
		page.on('pageerror', (e) => errors.push(e.message))
		await page.goto('/')
		await page.getByTestId('workspace-kind-database').click()
		await page.getByTestId('welcome-create').click()
		await expect(recent(page).first()).toContainText('Welcome', { timeout: 15000 })
		await expect(stack(page)).toHaveAttribute('data-stack', 'home')
		// The browser's "install me" note sits over the top of the screen: put it away.
		await page.locator('[data-parasol-toast] button[aria-label="Dismiss"], [data-parasol-toast] button[aria-label="Close"]').first().click({ timeout: 3000 }).catch(() => {})
		return { errors }
	}
	test('held sideways it is the same phone: Home, a list, a note and Settings, and upright again', async ({ page }) => {
		const { errors } = await startNotes(page)
		const upright = page.viewportSize()!
		const turn = async (on: boolean) => {
			await page.setViewportSize(on ? { width: 852, height: 393 } : upright)
			await fits(page)
		}
		await turn(true)
		await expect(stack(page)).toHaveAttribute('data-stack', 'home')
		await home(page).getByTestId('home-all-notes').click()
		await expect(shown(page, 'phone-bar')).toBeVisible()
		await fits(page)
		await listed(page).first().click()
		await expect(note(page).locator('.ProseMirror')).toBeVisible()
		await expect(page.getByTestId('note-back')).toBeInViewport()
		await fits(page)
		await turn(false)
		await expect(stack(page)).toHaveAttribute('data-stack', 'page')
		await expect(note(page).locator('.ProseMirror')).toBeVisible()
		expect((await note(page).boundingBox())!.width).toBe(upright.width)
		expect(errors).toEqual([])
	})
	test('Paper Mode has no fade at the end of the screen; a plain note does', async ({ page }) => {
		await startNotes(page)
		await recent(page).first().click()
		await expect(note(page).locator('.ProseMirror')).toBeVisible()
		const mask = () => note(page).evaluate((el) => getComputedStyle(el).maskImage)
		expect(await mask()).toContain('gradient')
		await page.keyboard.press('ControlOrMeta+k')
		await page.getByPlaceholder('Search commands and notes').fill('Paper Mode')
		await page.keyboard.press('Enter')
		await expect(note(page).locator('[data-parasol-paper-sheet]')).toBeVisible()
		expect(await mask()).toBe('none')
	})
	/** The welcome note, opened from Recent. */
	async function openWelcome(page: Page) {
		await recent(page).first().click()
		await expect(note(page)).toBeVisible()
	}
	/** The caret is in the open note's text. */
	const typing = (page: Page) => expect.poll(() => page.evaluate(() => !!document.activeElement?.closest('[data-testid="phone-note"] .ProseMirror'))).toBe(true)
	/** A note from the dock: typed on its own screen, then Back to Home. */
	async function quickNote(page: Page, text: string, title = '') {
		await page.getByTestId('capture-note').click()
		await typing(page)
		await page.keyboard.type(text)
		if (title) await note(page).getByTestId('page-title').fill(title)
		await shown(page, 'note-back').click()
		await expect(stack(page)).toHaveAttribute('data-stack', 'home')
	}

	test('Home: the workspace, Search and the gear; the day; Recent; four tiles with counts; the capture dock', async ({ page }) => {
		const { errors } = await startNotes(page)
		const h = home(page)
		for (const id of ['workspace-switcher', 'home-search', 'home-gear', 'home-all-notes', 'home-all', 'home-bookmarks', 'capture-dock', 'capture-folder', 'capture-note', 'capture-photo']) await expect(h.getByTestId(id)).toBeInViewport({ ratio: 1 })
		// A short screen (a browser's own bars take some) shows the last two tiles once Home is scrolled.
		for (const id of ['home-folders', 'home-tags']) {
			await expect(h.getByTestId(id)).toBeInViewport()
			await h.getByTestId(id).scrollIntoViewIfNeeded()
			await expect(h.getByTestId(id)).toBeInViewport({ ratio: 0.99 })
		}
		await expect(h.getByRole('heading', { level: 1 })).toHaveText(/^Good (morning|afternoon|evening)$/)
		await expect(h.getByTestId('home-all-count')).toHaveText('1')
		await expect(h.getByTestId('home-bookmarks-count')).toHaveText('0')
		await expect(h.getByTestId('home-folders-count')).toHaveText('1')
		await expect(h.getByTestId('home-tags-count')).toHaveText('1')
		await expect(h.getByTestId('capture-folder')).toContainText('To Notes')
		// The gear holds what a wide window keeps at the foot of its sidebar.
		await h.getByTestId('home-gear').click()
		for (const id of ['home-trash', 'home-theme', 'home-settings']) await expect(page.getByTestId(id)).toBeVisible()
		await page.keyboard.press('Escape')
		await fits(page)
		await shot(page, 'notes-home')
		expect(errors).toEqual([])
	})

	test('Folders, a folder, a note: each Back names where it goes, the browser’s Back goes up a screen, and the bar goes Home', async ({ page }) => {
		const { errors } = await startNotes(page)
		await home(page).getByTestId('home-folders').click()
		const lists = page.getByTestId('phone-browse')
		await expect(lists.getByRole('heading', { name: 'Folders' })).toBeVisible()
		await expect(lists.getByTestId('phone-back')).toHaveText('Home')
		for (const id of ['bar-home', 'bar-search', 'bar-new']) await expect(shown(page, id)).toBeInViewport({ ratio: 1 })
		const row = lists.getByTestId('browse-row').filter({ hasText: 'Notes' })
		await expect(row).toContainText('1')
		await shot(page, 'notes-folders')
		await row.click()
		await expect(shown(page, 'list-back')).toHaveText('Folders')
		await expect(shown(page, 'list-title')).toContainText('Notes')
		await listed(page).filter({ hasText: 'Welcome' }).click()
		await expect(note(page)).toBeVisible()
		await expect(shown(page, 'note-back')).toHaveAttribute('aria-label', 'Back to Notes')
		// A note has no bar.
		await expect(page.locator('[data-testid="bar-home"]:visible:not([inert] *)')).toHaveCount(0)
		await page.goBack()
		await expect(note(page)).not.toBeInViewport()
		await expect(shown(page, 'list-back')).toHaveText('Folders')
		await page.goBack()
		await expect(lists.getByRole('heading', { name: 'Folders' })).toBeVisible()
		await page.goBack()
		await expect(stack(page)).toHaveAttribute('data-stack', 'home')
		// Tags, a tag's notes, and Home from the bar in one tap; Back then has nowhere left in the app to go.
		await home(page).getByTestId('home-tags').click()
		await lists.getByTestId('browse-row').filter({ hasText: 'welcome' }).click()
		await expect(shown(page, 'list-back')).toHaveText('Tags')
		await expect(listed(page).filter({ hasText: 'Welcome' })).toBeVisible()
		await shown(page, 'bar-home').click()
		await expect(stack(page)).toHaveAttribute('data-stack', 'home')
		await expect.poll(() => page.evaluate(() => Object.keys(history.state ?? {}).filter((k) => /parasol|pwList/.test(k)))).toEqual([])
		// A new folder, from the + in Folders.
		await home(page).getByTestId('home-folders').click()
		await lists.getByTestId('browse-new-folder').click()
		await lists.getByTestId('browse-folder-name').fill('Work')
		await lists.getByTestId('browse-folder-name').press('Enter')
		await expect(lists.getByTestId('browse-row').filter({ hasText: 'Work' })).toContainText('0')
		expect(errors).toEqual([])
	})

	test('a list of notes: Back and its name, which is a menu of Sort and View Options; Home, Search and New on the bar', async ({ page }) => {
		const { errors } = await startNotes(page)
		await home(page).getByTestId('home-all').click()
		const list = page.getByTestId('notes-list')
		await expect(shown(page, 'list-back')).toHaveText('Home')
		await expect(shown(page, 'list-title')).toContainText('All Notes')
		// The view's own bar isn't shown: its tools are in the title's menu and on the bar under the list.
		await expect(list.getByTestId('toolbar')).toBeHidden()
		await expect(list.getByTestId('list-new')).toBeHidden()
		for (const id of ['bar-home', 'bar-search', 'bar-new']) await expect(shown(page, id)).toBeInViewport({ ratio: 1 })
		await shown(page, 'list-title').click()
		await expect(page.getByTestId('list-view-options')).toBeVisible()
		await page.getByTestId('list-sort').click()
		await expect(page.getByTestId('settings-panel')).toContainText('Sort')
		await page.getByTestId('settings-close').click()
		await expect(page.getByTestId('settings-panel')).toHaveCount(0)
		await fits(page)
		await shot(page, 'notes-list')
		// New Note lands on the new note's screen; Back goes to the list.
		await newMenu(page)
		await page.getByTestId('bar-new-note').click()
		await expect(note(page)).toBeVisible()
		await expect(note(page).getByTestId('page-title')).toHaveValue(/^New Note, /)
		await expect(shown(page, 'note-back')).toHaveAttribute('aria-label', 'Back to All Notes')
		expect(errors).toEqual([])
	})

	test('Note, on the dock: a new note in the default folder on its own screen, the caret in its text, named for the day; one left empty isn’t kept', async ({ page }) => {
		const { errors } = await startNotes(page)
		await page.getByTestId('capture-note').click()
		await expect(note(page).getByTestId('page-title')).toHaveValue(/^New Note, [A-Z][a-z]{2} \d{1,2}$/)
		await typing(page)
		await expect(shown(page, 'note-back')).toHaveAttribute('aria-label', 'Back to Home')
		await shot(page, 'notes-new')
		// Nothing typed: nothing kept, and nothing in the Trash.
		await shown(page, 'note-back').click()
		await expect(stack(page)).toHaveAttribute('data-stack', 'home')
		await expect(recent(page)).toHaveCount(1)
		await expect(home(page).getByTestId('home-all-count')).toHaveText('1')

		await quickNote(page, 'Milk, eggs and bread')
		await expect(recent(page).first()).toContainText(/New Note, [A-Z][a-z]{2} \d{1,2}/)
		await expect(recent(page).first()).toContainText('Milk, eggs and bread')
		await expect(home(page).getByTestId('home-all-count')).toHaveText('2')
		// A name typed and no text is a note.
		await page.getByTestId('capture-note').click()
		await typing(page)
		await note(page).getByTestId('page-title').fill('House')
		await shown(page, 'note-back').click()
		await expect(recent(page).first()).toContainText('House')
		await page.waitForTimeout(1000) // past when an empty one would have gone
		await expect(home(page).getByTestId('home-all-count')).toHaveText('3')
		expect(errors).toEqual([])
	})

	test('a photo from the dock is a new note with the picture in it', async ({ page }) => {
		const { errors } = await startNotes(page)
		const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64')
		await page.locator('input[type="file"][accept="image/*"]').first().setInputFiles({ name: 'p.png', mimeType: 'image/png', buffer: png })
		await expect(note(page).getByTestId('page-title')).toHaveValue(/^Photo, /)
		await expect(note(page).locator('.ProseMirror img')).toBeVisible()
		await shown(page, 'note-back').click()
		await page.waitForTimeout(1000)
		await expect(home(page).getByTestId('home-all-count')).toHaveText('2')
		expect(errors).toEqual([])
	})

	test('a list runs on under its bar to the bottom of the screen, and the bar isn’t faded with it', async ({ page }) => {
		await startNotes(page)
		await home(page).getByTestId('home-all').click()
		await expect(shown(page, 'list-title')).toBeVisible()
		await page.waitForTimeout(400)
		const at = await page.evaluate(() => {
			const bar = [...document.querySelectorAll<HTMLElement>('.pw-phone-bar')].filter((b) => b.checkVisibility()).at(-1)!
			const list = document.querySelector('[data-testid="notes-list"] [data-testid="list"]')!.getBoundingClientRect()
			let masked = false
			for (let up: HTMLElement | null = bar; up; up = up.parentElement) if (getComputedStyle(up).maskImage !== 'none') masked = true
			return { list: list.bottom, bar: bar.getBoundingClientRect().top, screen: innerHeight, masked }
		})
		expect(at.masked).toBe(false)
		expect(at.list).toBeGreaterThan(at.bar)
		expect(at.list).toBeGreaterThanOrEqual(at.screen - 1)
	})

	test('the default folder: picked from the dock’s chip, used by the next capture, kept for the next visit, and the same choice in Settings', async ({ page }) => {
		test.setTimeout(45000) // a long walk, ending in a reload
		const { errors } = await startNotes(page)
		await home(page).getByTestId('home-folders').click()
		const lists = page.getByTestId('phone-browse')
		await lists.getByTestId('browse-new-folder').click()
		await lists.getByTestId('browse-folder-name').fill('Work')
		await lists.getByTestId('browse-folder-name').press('Enter')
		await expect(lists.getByTestId('browse-row').filter({ hasText: 'Work' })).toBeVisible()
		await shown(page, 'bar-home').click()
		await home(page).getByTestId('capture-folder').click()
		await page.getByTestId('capture-folder-row').filter({ hasText: 'Work' }).click()
		await expect(home(page).getByTestId('capture-folder')).toContainText('To Work')
		await quickNote(page, 'Send the invoice')
		await home(page).getByTestId('home-folders').click()
		await expect(lists.getByTestId('browse-row').filter({ hasText: 'Work' })).toContainText('1')
		// New in a folder's list files the note there, whatever the default folder is.
		await lists.getByTestId('browse-row').filter({ hasText: 'Notes' }).click()
		await newMenu(page)
		await page.getByTestId('bar-new-note').click()
		await note(page).getByTestId('page-title').fill('Filed here')
		await shown(page, 'note-back').click()
		await expect(listed(page).filter({ hasText: 'Filed here' })).toBeVisible()
		await shown(page, 'bar-home').click()
		// Settings shows the same folder, and the next visit has it.
		await home(page).getByTestId('home-gear').click()
		await page.getByTestId('home-settings').click()
		await page.getByRole('dialog', { name: 'Settings' }).getByRole('button', { name: 'General' }).click()
		await expect(page.getByTestId('settings-capture-folder')).toHaveText('Work')
		await page.reload()
		await expect(home(page).getByTestId('capture-folder')).toContainText('To Work', { timeout: 15000 })
		expect(errors).toEqual([])
	})

	test('Search: the field is at the bottom, a folder is searched first with All Notes a tap away, and Back from a note found is the same search', async ({ page }) => {
		const { errors } = await startNotes(page)
		await quickNote(page, 'The ferry leaves at nine', 'Trip')
		await home(page).getByTestId('home-folders').click()
		const lists = page.getByTestId('phone-browse')
		await lists.getByTestId('browse-new-folder').click()
		await lists.getByTestId('browse-folder-name').fill('Work')
		await lists.getByTestId('browse-folder-name').press('Enter')
		await lists.getByTestId('browse-row').filter({ hasText: 'Work' }).click()
		await expect(shown(page, 'list-title')).toContainText('Work')
		await shown(page, 'bar-search').click()
		const search = page.getByTestId('phone-search')
		const field = search.getByTestId('search-field')
		await expect(field).toBeFocused()
		const box = (await field.boundingBox())!
		expect(box.y).toBeGreaterThan(page.viewportSize()!.height * 0.8)
		await field.fill('ferry')
		await expect(search.getByTestId('search-count')).toContainText('0 notes in Work')
		await search.getByTestId('search-everywhere').click()
		await expect(search.getByTestId('search-count')).toContainText('1 note in All Notes')
		await shot(page, 'notes-search')
		await search.getByTestId('search-hit').filter({ hasText: 'Trip' }).click()
		await expect(note(page).getByTestId('page-title')).toHaveValue('Trip')
		await expect(shown(page, 'note-back')).toHaveAttribute('aria-label', 'Back to Search')
		await shown(page, 'note-back').click()
		await expect(field).toHaveValue('ferry')
		await expect(search.getByTestId('search-hit')).toHaveCount(1)
		// Words from the name and the text together, each from its start; one that isn't there finds nothing.
		await field.fill('trip ferr')
		await expect(search.getByTestId('search-hit')).toHaveCount(1)
		await expect(search.getByTestId('search-hit').locator('mark')).toHaveText(['Trip', 'ferr'])
		// A single letter is marked where it starts a word ("at"), not inside one ("leaves").
		await field.fill('trip a')
		await expect(search.getByTestId('search-hit').locator('mark')).toHaveText(['Trip', 'a'])
		await field.fill('trip zebra')
		await expect(search.getByTestId('search-count')).toContainText('0 notes in All Notes')
		// Cancel is back on the list it was opened from.
		await search.getByTestId('search-cancel').click()
		await expect(shown(page, 'list-title')).toContainText('Work')
		expect(errors).toEqual([])
	})

	test('a visit starts on Home, drawn from its kept copy, unless the app was left on a note under five minutes ago', async ({ page }) => {
		test.setTimeout(60000)
		const { errors } = await startNotes(page)
		// Left on Home: Home again, though a note was open before.
		await openWelcome(page)
		await expect.poll(() => page.evaluate(() => localStorage.getItem('parasol-writer:first-screen') ?? ''), { timeout: 10000 }).toContain('Your notes are kept')
		await shown(page, 'note-back').click()
		await expect(stack(page)).toHaveAttribute('data-stack', 'home')
		await page.reload()
		await expect(recent(page).first()).toContainText('Welcome', { timeout: 15000 })
		await expect(stack(page)).toHaveAttribute('data-stack', 'home')
		// Left on the note, six minutes ago: Home, and it is drawn before the workspace has opened.
		await openWelcome(page)
		await page.evaluate(() => {
			window.dispatchEvent(new Event('pagehide'))
			localStorage.setItem('parasol-writer:left-at', `${Date.now() - 6 * 60_000} note`)
		})
		await page.addInitScript(() => {
			if (sessionStorage.getItem('aged')) return
			sessionStorage.setItem('aged', '1')
			localStorage.setItem('parasol-writer:left-at', `${Date.now() - 6 * 60_000} note`)
		})
		await page.route(/sqlite/, async (route) => {
			await new Promise((done) => setTimeout(done, 2000))
			await route.continue()
		})
		await page.reload()
		await expect(recent(page).first()).toContainText('Welcome', { timeout: 1500 })
		await expect(home(page).getByTestId('home-all-count')).toHaveText('1')
		await expect(page.getByTestId('start-note')).toHaveCount(0)
		await expect(stack(page)).toHaveAttribute('data-stack', 'home')
		await page.unroute(/sqlite/)
		expect(errors).toEqual([])
	})

	test('a visit starts on the note, drawn from its kept copy before the workspace has opened, and typing works once it has', async ({ page }) => {
		test.setTimeout(60000) // two reloads, one with the vault held back
		const { errors } = await startNotes(page)
		await openWelcome(page)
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
		// Its Back says where it goes.
		await expect(copy.getByTestId('phone-back')).toHaveAttribute('aria-label', 'Back to Home')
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
		// Back from the note a visit started on goes Home.
		await shown(page, 'note-back').click()
		await expect(stack(page)).toHaveAttribute('data-stack', 'home')
		expect(errors).toEqual([])
	})

	test('a note’s row is two lines: its name, then one short date', async ({ page }) => {
		const { errors } = await startNotes(page)
		await home(page).getByTestId('home-all').click()
		await newMenu(page)
		await page.getByTestId('bar-new-note').click()
		const title = page.getByTestId('phone-note').getByTestId('page-title')
		await title.fill('A name long enough that it can’t fit on one line of a phone’s screen')
		await page.keyboard.press('Enter')
		await shown(page, 'note-back').click()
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
		// A wide window has the list's own look (the date over the name, the note's opening words), under a header of its own.
		await page.setViewportSize({ width: 1280, height: 800 })
		await expect(page.getByTestId('notes-list').locator('.parasol-list-header')).toHaveCount(1)
		await expect(row.locator('[data-field="edited"]')).toHaveCount(0)
		await expect(welcome).toContainText('Your notes are kept')
		expect(errors).toEqual([])
	})

	test('a note’s menu has no Enter Full Screen', async ({ page }) => {
		const { errors } = await startNotes(page)
		await openWelcome(page)
		await page.getByTestId('phone-note').getByTestId('block-page-menu').click()
		await expect(page.getByTestId('writing-paper')).toBeVisible()
		await expect(page.getByTestId('writing-focus')).toHaveCount(0)
		await expect(page.getByTestId('full-screen')).toHaveCount(0)
		expect(errors).toEqual([])
	})

	const sheet = (page: Page) => page.locator('[data-phone-sheet][data-state="open"]')
	const typingIn = (page: Page) => page.evaluate(() => document.activeElement?.matches('input, textarea, [contenteditable="true"]') ?? false)

	test('a note’s bar is Back, its title and two buttons; the title shows its path, and Bookmark is in the menu', async ({ page }) => {
		const { errors } = await startNotes(page)
		const note = page.getByTestId('phone-note')
		await recent(page).first().click()
		await expect(note.getByTestId('note-back')).toHaveAttribute('aria-label', 'Back to Home')
		await expect(note.getByTestId('note-back')).toHaveText('')
		await expect(note.getByTestId('bookmark')).toHaveCount(0)
		await expect(note.getByTestId('focus-button')).toHaveCount(0)
		await expect(note.getByTestId('page-path')).toHaveCount(0)
		await note.getByTestId('block-page-menu').click()
		await page.getByTestId('row-bookmark').click()
		await expect(page.getByTestId('row-bookmark')).toHaveCount(0)
		await note.getByTestId('block-page-menu').click()
		await expect(page.getByTestId('row-bookmark')).toHaveText('Remove Bookmark')
		await page.keyboard.press('Escape')
		// Home, the folder, the note. The folder goes to its notes; Back from there is Home, where the note was opened.
		await note.getByTestId('phone-title').click()
		const rows = page.getByTestId('phone-path-row')
		await expect(rows.first()).toHaveText('Home')
		expect(await rows.count()).toBe(3)
		await shot(page, 'title-path')
		const folder = (await rows.nth(1).textContent())!.trim()
		await rows.nth(1).click()
		await expect(page.getByTestId('phone-note').getByTestId('phone-title')).not.toBeInViewport()
		await expect(shown(page, 'list-title')).toContainText(folder)
		await shown(page, 'list-back').click()
		await expect(stack(page)).toHaveAttribute('data-stack', 'home')
		await expect.poll(() => page.evaluate(() => Object.keys(history.state ?? {}).filter((k) => /parasol|pwList/.test(k)))).toEqual([])
		expect(errors).toEqual([])
	})

	test('a menu is a sheet at the bottom of the screen: the tap that opens it runs nothing in it, a submenu has Back, and a tap above it or a drag down closes it', async ({ page }) => {
		const { errors } = await startNotes(page)
		await home(page).getByTestId('home-all').tap()
		// New is where the sheet's rows come up.
		await shown(page, 'bar-new').tap()
		await expect(page.getByTestId('bar-new-note')).toBeVisible()
		await page.waitForTimeout(400)
		await expect(sheet(page)).toHaveCount(1)
		const box = (await sheet(page).boundingBox())!
		const size = page.viewportSize()!
		expect(box.width).toBeGreaterThan(size.width - 24)
		expect(box.y + box.height).toBeLessThanOrEqual(size.height)
		for (const row of await sheet(page).getByRole('menuitem').all()) expect((await row.boundingBox())!.height).toBeGreaterThanOrEqual(44)
		await page.touchscreen.tap(size.width / 2, 40)
		await expect(sheet(page)).toHaveCount(0)

		await listed(page).filter({ hasText: 'Welcome' }).tap()
		await page.getByTestId('phone-note').getByTestId('block-page-menu').tap()
		await sheet(page).getByText('Font Size').tap()
		await expect(sheet(page).last().locator('[data-slot="phone-sheet-title"]')).toHaveText('Font Size')
		await page.locator('[data-slot="phone-sheet-back"]').tap()
		await expect(sheet(page)).toHaveCount(1)
		await expect(page.getByTestId('writing-paper')).toBeVisible()
		// A drag down on its head.
		await page.waitForTimeout(400)
		await sheet(page).locator('[data-slot="phone-sheet-head"]').evaluate((el) => {
			const { x, y } = el.getBoundingClientRect()
			const send = (type: string, dy: number) => {
				const touch = new Touch({ identifier: 1, target: el, clientX: x + 100, clientY: y + 10 + dy })
				el.dispatchEvent(new TouchEvent(type, { bubbles: true, cancelable: true, touches: type === 'touchend' ? [] : [touch], changedTouches: [touch] }))
			}
			send('touchstart', 0)
			for (const dy of [20, 120, 260]) send('touchmove', dy)
			send('touchend', 260)
		})
		await expect(sheet(page)).toHaveCount(0)
		expect(errors).toEqual([])
	})

	test('Theme opens with no keyboard, and its last theme can be picked with the keyboard up', async ({ page }) => {
		const { errors } = await startNotes(page)
		await page.getByTestId('home-gear').tap()
		await page.getByTestId('home-theme').tap()
		await expect(sheet(page).getByPlaceholder('Search themes')).toBeVisible()
		await page.waitForTimeout(400)
		expect(await typingIn(page)).toBe(false)
		await sheet(page).getByPlaceholder('Search themes').tap()
		expect(await typingIn(page)).toBe(true)
		const covered = 300
		await page.evaluate((px) => document.documentElement.style.setProperty('--parasol-keyboard-inset', `${px}px`), covered)
		const last = sheet(page).getByRole('option').last()
		await last.scrollIntoViewIfNeeded()
		const box = (await last.boundingBox())!
		expect(box.y + box.height).toBeLessThanOrEqual(page.viewportSize()!.height - covered)
		await last.tap()
		await expect(last).toHaveAttribute('aria-selected', 'true')
		// A screen of its own: a pick stays, to try another, and Back leaves. The look is a desktop window's.
		const size = page.viewportSize()!
		expect(await sheet(page).boundingBox()).toEqual({ x: 0, y: 0, width: size.width, height: size.height })
		await expect(page.getByTestId('theme-customize')).toHaveCount(0)
		await page.getByRole('button', { name: 'Back', exact: true }).tap()
		await expect(sheet(page)).toHaveCount(0)
		expect(errors).toEqual([])
	})

	test('Settings is a screen with Back: a finger’s targets, no Look, and a swipe from the edge goes back one step', async ({ page }) => {
		const { errors } = await startNotes(page)
		await page.getByTestId('home-gear').tap()
		await page.getByTestId('home-settings').tap()
		const settings = page.locator('.parasol-settings-dialog')
		await settings.locator('[data-settings-page-row="appearance"]').tap()
		await expect(settings.getByRole('heading', { name: 'Appearance' })).toBeVisible()
		await expect(page.getByTestId('appearance-customize')).toHaveCount(0)
		await page.waitForTimeout(400)
		// Drawn smaller, some of them, with a finger's 44px round what is drawn.
		const reach = (el: Element) => Math.max(el.getBoundingClientRect().height, parseFloat(getComputedStyle(el, '::after').height) || 0)
		for (const control of await settings.locator('.parasol-settings-page button:visible').all()) expect(await control.evaluate(reach)).toBeGreaterThanOrEqual(44)
		// As far from one side of the screen as from the other.
		const sides = await settings.locator('.parasol-setting').first().evaluate((el) => ((r) => [r.left, innerWidth - r.right])(el.getBoundingClientRect()))
		expect(Math.abs(sides[0] - sides[1])).toBeLessThanOrEqual(1)
		const swipe = () =>
			page.evaluate(() => {
				const on = document.elementFromPoint(5, 400)!
				const send = (type: string, x: number) => {
					const touch = new Touch({ identifier: 1, target: on, clientX: x, clientY: 400 })
					on.dispatchEvent(new TouchEvent(type, { bubbles: true, cancelable: true, touches: type === 'touchend' ? [] : [touch], changedTouches: [touch] }))
				}
				send('touchstart', 5)
				send('touchend', 200)
			})
		await swipe()
		await expect(settings.getByRole('heading', { name: 'Settings', exact: true })).toBeVisible()
		await swipe()
		await expect(settings).toHaveCount(0)
		await expect(home(page)).toBeVisible()
		expect(errors).toEqual([])
	})

	test('Settings, a page of it, and Back twice is Home again', async ({ page }) => {
		const { errors } = await startNotes(page)
		await page.getByTestId('home-gear').tap()
		await page.getByTestId('home-settings').tap()
		const settings = page.locator('.parasol-settings-dialog')
		await settings.locator('[data-settings-page-row="workspace"]').tap()
		await expect(settings.getByRole('heading', { name: 'Workspace' }).first()).toBeVisible()
		// The name's field is beside its label, not under it.
		const row = settings.locator('.parasol-setting').filter({ has: page.locator('input') }).first()
		const [label, field] = [(await row.getByText('Name', { exact: true }).first().boundingBox())!, (await row.locator('input').boundingBox())!]
		expect(Math.abs(label.y + label.height / 2 - field.y - field.height / 2)).toBeLessThan(6)
		// A phone's Settings has no note open to export.
		await expect(page.getByTestId('settings-export')).toHaveCount(0)
		await settings.locator('[data-phone-back]').last().tap()
		await expect(settings.locator('[data-phone-back]')).toHaveCount(1)
		await settings.locator('[data-phone-back]').tap()
		await expect(settings).toHaveCount(0)
		await expect(stack(page)).toHaveAttribute('data-stack', 'home')
		await expect(home(page).getByTestId('home-all')).toBeInViewport()
		expect(errors).toEqual([])
	})

	test('Settings’ screens and sheets slide: a page over the list and off again, a dropdown up from the bottom, and Theme is the Theme page', async ({ page }) => {
		const { errors } = await startNotes(page)
		await page.getByTestId('home-gear').tap()
		await page.getByTestId('home-settings').tap()
		const settings = page.locator('.parasol-settings-dialog')
		await page.waitForTimeout(500)
		/** Every place `what` was in, a frame at a time, from a tap on `on`. */
		async function places(what: string, side: 'left' | 'top', on: import('@playwright/test').Locator) {
			await page.evaluate(
				([what, side]) => {
					const seen: number[] = ((window as unknown as { seen: number[] }).seen = [])
					const until = performance.now() + 1500
					const look = () => {
						const el = document.querySelector(what)
						if (el) seen.push(Math.round(el.getBoundingClientRect()[side as 'left']))
						if (performance.now() < until) requestAnimationFrame(look)
					}
					look()
				},
				[what, side],
			)
			await on.tap()
			await page.waitForTimeout(1600)
			return page.evaluate(() => [...new Set((window as unknown as { seen: number[] }).seen)])
		}
		const row = (id: string) => settings.locator(`[data-settings-page-row="${id}"]`)
		const come = await places('.parasol-settings-page', 'left', row('general'))
		expect(come.length).toBeGreaterThan(4)
		expect(come.at(-1)).toBe(0)
		const sheet = await places('[data-phone-sheet]', 'top', page.getByTestId('settings-capture-folder'))
		expect(sheet.length).toBeGreaterThan(4)
		expect(sheet[0]).toBeGreaterThan(sheet.at(-1)!)
		await page.keyboard.press('Escape')
		await expect(page.locator('[data-phone-sheet]')).toHaveCount(0)
		const go = await places('.parasol-settings-page', 'left', settings.locator('[data-phone-back]').last())
		expect(go.length).toBeGreaterThan(4)
		await expect(settings.locator('.parasol-settings-page')).toHaveCount(0)

		await row('appearance').tap()
		// Drawn as the dropdowns under it are.
		const tall = (id: string) => page.getByTestId(id).evaluate((el) => (el as HTMLElement).offsetHeight)
		expect(await tall('appearance-theme')).toBe(await tall('settings-covers'))
		await page.getByTestId('appearance-theme').tap()
		const themes = page.getByTestId('theme-menu')
		await expect(themes).toHaveAttribute('data-phone-sheet', 'page')
		await themes.getByRole('option', { name: 'Sepia' }).first().tap()
		await themes.locator('[data-phone-back]').tap()
		await expect(themes).toHaveCount(0)
		await expect(page.getByTestId('appearance-theme')).toHaveText('Sepia')
		await expect(settings.getByRole('heading', { name: 'Appearance' })).toBeVisible()
		expect(errors).toEqual([])
	})

	/** A picture big enough to press, as a file. */
	async function picture(page: Page, name: string, color: string) {
		const data = await page.evaluate((fill) => {
			const canvas = Object.assign(document.createElement('canvas'), { width: 600, height: 400 })
			const paint = canvas.getContext('2d')!
			paint.fillStyle = fill
			paint.fillRect(0, 0, 600, 400)
			return canvas.toDataURL('image/png').split(',')[1]
		}, color)
		return { name, mimeType: 'image/png', buffer: Buffer.from(data, 'base64') }
	}
	/** One finger, held where it lands and then moved. */
	async function finger(page: Page) {
		const cdp = await page.context().newCDPSession(page)
		const send = (type: 'touchStart' | 'touchMove' | 'touchEnd', at?: { x: number; y: number }) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: at ? [at] : [] })
		return { down: (x: number, y: number) => send('touchStart', { x, y }), move: (x: number, y: number) => send('touchMove', { x, y }), up: () => send('touchEnd') }
	}

	test('photos in a note: nothing on them, a tap views one, a hold has its actions, and holding and moving drags it', async ({ page }) => {
		const { errors } = await startNotes(page)
		await page.getByTestId('capture-note').click()
		await typing(page)
		await page.keyboard.type('Before')
		await page.keyboard.press('Enter')
		const text = note(page).locator('.ProseMirror')
		// Three picked at once all go in, in order.
		await note(page).locator('input[type="file"][multiple]').setInputFiles([await picture(page, 'red.png', 'red'), await picture(page, 'green.png', 'green'), await picture(page, 'blue.png', 'blue')])
		const names = () => text.locator('img').evaluateAll((all) => all.map((img) => (img as HTMLImageElement).alt))
		await expect.poll(names).toEqual(['red', 'green', 'blue'])
		await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
		await note(page).locator('.dv-scroll').evaluate((el) => (el.scrollTop = 0))
		await page.waitForTimeout(300)
		const red = text.locator('img').first()
		const box = (await red.boundingBox())!
		const [x, y] = [box.x + box.width / 2, box.y + box.height / 2]
		// The bars are there for a screen reader, and nothing of them shows.
		for (const bar of await page.locator('.pm-doc .parasol-action-bar').all()) await expect(bar).toHaveCSS('opacity', '0')

		await page.touchscreen.tap(x, y)
		const viewer = page.locator('.media-lightbox')
		await expect(viewer).toBeVisible()
		await page.keyboard.press('Escape')
		await expect(viewer).toBeHidden()

		const touch = await finger(page)
		await touch.down(x, y)
		await expect(page.getByTestId('block-menu')).toBeVisible()
		await touch.up()
		await expect(page.getByTestId('block-menu')).toContainText('Add caption')
		await expect(page.getByTestId('block-delete')).toBeVisible()
		// The keyboard stays away.
		expect(await page.evaluate(() => !!document.activeElement?.closest('.ProseMirror'))).toBe(false)
		await page.keyboard.press('Escape')
		await expect(page.getByTestId('block-menu')).toHaveCount(0)

		// The page takes touches again a moment after the sheet has gone.
		await expect.poll(() => page.evaluate(() => getComputedStyle(document.body).pointerEvents), { timeout: 500 }).toBe('auto')
		// Past the middle of the next one: after it.
		const next = (await text.locator('img').nth(1).boundingBox())!
		await touch.down(x, y)
		await page.waitForTimeout(400)
		for (const step of [0.2, 0.5, 0.8, 1]) await touch.move(x, y + (next.y + next.height * 0.8 - y) * step)
		await page.waitForTimeout(100)
		await touch.up()
		await expect.poll(names).toEqual(['green', 'red', 'blue'])
		await expect(text).toHaveAttribute('contenteditable', 'true')
		expect(errors).toEqual([])
	})

	test('a tap at the very bottom of a short note puts the caret on its last line', async ({ page }) => {
		const { errors } = await startNotes(page)
		await quickNote(page, 'Short', 'Short one')
		await recent(page).filter({ hasText: 'Short one' }).click()
		await page.waitForTimeout(700)
		await page.touchscreen.tap(150, page.viewportSize()!.height - 12)
		await typing(page)
		await page.keyboard.type('More')
		await expect(note(page).locator('.ProseMirror > p')).toHaveText(['Short', 'More'])
		expect(errors).toEqual([])
	})

	test('a tap on a note that is still sliding in puts the caret in its text', async ({ page }) => {
		const { errors } = await startNotes(page)
		await home(page).getByTestId('home-recent-note').first().tap()
		// On the screen under it, where a tile of Home is.
		await page.touchscreen.tap(200, 420)
		const text = page.getByTestId('phone-note').locator('.ProseMirror')
		await expect(text).toBeFocused()
		await expect(page.getByTestId('phone-lists')).toHaveCount(0)
		expect(errors).toEqual([])
	})

	test('the phone app: notes the build came with are a folder of their own, once, and are found by their text', async ({ page }) => {
		// Capacitor's own code sets this when it loads, to a browser's answer: it stays as it is here.
		await page.addInitScript(() => ((window as unknown as { Capacitor: object }).Capacitor = Object.defineProperty({}, 'isNativePlatform', { get: () => () => true, set: () => {} })))
		const body = { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Call me Ishmael.' }] }] }
		await page.route('**/bring-in.json', (r) => r.fulfill({ json: { id: '33333333-3333-4333-8333-333333333333', folder: 'Books', notes: [{ id: 'moby', title: 'Moby Dick', at: '2001-07-01T12:00:00.000Z', body }] } }))
		const { errors } = await startNotes(page)
		const folders = home(page).getByTestId('home-folders')
		await expect(folders).toContainText('2')
		await page.waitForTimeout(1500)
		await page.reload()
		await expect(folders).toContainText('2')
		await folders.click()
		await page.getByTestId('phone-browse').getByTestId('browse-row').filter({ hasText: 'Books' }).click()
		await expect(shown(page, 'list-title')).toContainText('Books')
		await expect(page.getByText('Moby Dick').first()).toBeVisible()
		// It keeps its own day, so it doesn't push the person's notes out of Recent.
		await expect(listed(page).filter({ hasText: 'Moby Dick' })).toContainText('/01')
		expect(errors.filter((e) => !e.includes('not implemented on web'))).toEqual([])
	})

	test('the phone app: with a Mac’s keyboard typing, the last line stays above the bar of tools', async ({ page }) => {
		await page.addInitScript(() => ((window as unknown as { Capacitor: object }).Capacitor = { isNativePlatform: () => true }))
		await startNotes(page)
		await openWelcome(page)
		const text = page.getByTestId('phone-note').locator('.ProseMirror')
		await page.waitForTimeout(600)
		await page.touchscreen.tap(150, page.viewportSize()!.height - 60)
		await expect(text).toBeFocused()
		const says = (name: string, more = {}): Promise<void> => page.evaluate(([name, more]): void => void window.dispatchEvent(Object.assign(new Event(name as string), more)), [name, more] as const)
		// The keyboard was up; then a Mac typed, and iOS took it away and left the bar.
		await says('keyboardWillShow', { keyboardHeight: 300 })
		await says('keyboardWillHide')
		await says('keyboardBarCovers', { height: 58 })
		await page.keyboard.press('ControlOrMeta+End')
		for (let i = 0; i < 25; i++) await page.keyboard.press('Enter')
		const room = () =>
			page.evaluate(() => {
				const at = getSelection()!
				const range = document.createRange()
				range.setStart(at.focusNode!, at.focusOffset)
				const el = at.focusNode instanceof Element ? at.focusNode : at.focusNode!.parentElement!
				const own = range.getBoundingClientRect()
				return innerHeight - 58 - (own.height ? own : el.getBoundingClientRect()).bottom
			})
		const line = await text.evaluate((el) => parseFloat(getComputedStyle(el).lineHeight))
		await expect.poll(room).toBeGreaterThanOrEqual(line * 2)
		await says('keyboardBarCovers', { height: 0 })
		await expect(page.locator('html')).not.toHaveAttribute('data-keyboard')
	})

	test('the phone app: the keyboard leaves the line you tapped with two lines’ room under it, and typing keeps it', async ({ page }) => {
		await page.addInitScript(() => ((window as unknown as { Capacitor: object }).Capacitor = { isNativePlatform: () => true }))
		await startNotes(page)
		await openWelcome(page)
		const text = page.getByTestId('phone-note').locator('.ProseMirror')
		await page.waitForTimeout(600)
		// Low on the screen, where the keyboard will be.
		await page.touchscreen.tap(150, page.viewportSize()!.height - 60)
		await expect(text).toBeFocused()
		const KEYBOARD = 300
		// It pops into place: three frames on, the note is where it stays.
		const [soon, later] = await page.evaluate(async (height) => {
			const scroller = document.querySelector('[data-testid="phone-note"] .dv-scroll')!
			const frame = () => new Promise((done) => requestAnimationFrame(done))
			const before = scroller.scrollTop
			window.dispatchEvent(Object.assign(new Event('keyboardWillShow'), { keyboardHeight: height }))
			for (let i = 0; i < 3; i++) await frame()
			const soon = scroller.scrollTop - before
			window.dispatchEvent(Object.assign(new Event('keyboardDidShow'), { keyboardHeight: height }))
			await new Promise((done) => setTimeout(done, 700))
			return [soon, scroller.scrollTop - before]
		}, KEYBOARD)
		expect(soon).toBeGreaterThan(50)
		expect(later).toBe(soon)
		const room = () =>
			page.evaluate((keyboard) => {
				const at = getSelection()!
				const range = document.createRange()
				range.setStart(at.focusNode!, at.focusOffset)
				const el = at.focusNode instanceof Element ? at.focusNode : at.focusNode!.parentElement!
				const own = range.getBoundingClientRect()
				return innerHeight - keyboard - (own.height ? own : el.getBoundingClientRect()).bottom
			}, KEYBOARD)
		const line = await text.evaluate((el) => parseFloat(getComputedStyle(el).lineHeight))
		await expect.poll(room).toBeGreaterThanOrEqual(line * 2)
		await page.keyboard.press('ControlOrMeta+End')
		for (let i = 0; i < 4; i++) await page.keyboard.press('Enter')
		await page.keyboard.type('The end')
		await expect.poll(room).toBeGreaterThanOrEqual(line * 2)
		// A photo above it that has just loaded doesn't push it behind the keyboard.
		await page.addStyleTag({ content: '.ProseMirror > :first-child { padding-top: 300px }' })
		await expect.poll(room).toBeGreaterThanOrEqual(line * 2)
	})
})
