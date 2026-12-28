import { readFileSync } from 'node:fs'
import { devices, expect, test, type Page } from '@playwright/test'

// Databases in a Notes workspace are put away by default; these tests still cover them.
test.beforeEach(async ({ context }) => {
	await context.addInitScript(() => localStorage.setItem('parasol-writer:notes-databases', '1'))
})

// A Notes workspace (notes are rows of folder databases) has what a Markdown Files workspace's
// notes have: Find in note, spell check, links between notes, zooming into a heading, a Trash,
// versions, dragging a note onto a folder, and a phone layout.

const SHOTS = '/private/tmp/claude-501/s/499695982959/scratchpad/notes-features'
const openNote = (page: Page) => page.getByTestId('row-page').locator('.ProseMirror').last()
const listed = (page: Page) => page.getByTestId('notes-list').locator('[data-row-id]')

/** A first visit that picks Notes: the workspace opens on its welcome note. */
async function start(page: Page, size = { width: 1440, height: 900 }) {
	const errors: string[] = []
	page.on('pageerror', (e) => errors.push(e.message))
	await page.setViewportSize(size)
	await page.goto('/')
	await page.getByTestId('workspace-kind-database').click()
	await page.getByTestId('welcome-create').click()
	await expect(page.getByTestId('notes-list')).toBeAttached({ timeout: 15000 })
	return { errors }
}
/** New Note, named, with the caret left in its text. */
async function newNote(page: Page, name: string) {
	await page.getByTestId('new-note').click()
	await expect(page.getByTestId('row-page').getByTestId('page-title')).toHaveValue('')
	// Its name is typed in the list, once the row is drawn.
	await expect(page.getByTestId('notes-list').locator('.parasol-inline-edit')).toBeFocused()
	await page.keyboard.type(name)
	await page.keyboard.press('Enter')
	await expect(listed(page).filter({ hasText: name })).toHaveCount(1)
	await expect(page.getByTestId('row-page').getByTestId('page-title')).toHaveValue(name)
}
/** Types at the end of the open note. */
async function write(page: Page, text: string) {
	await openNote(page).click()
	await page.keyboard.press('ControlOrMeta+End')
	await page.keyboard.type(text)
}

test('a note has Find (⌘F), the table tools, footnotes and the picture bar, as a Block Tree page', async ({ page }) => {
	const { errors } = await start(page)
	await expect(openNote(page)).toContainText('kept in a database in this browser')
	await write(page, '\nA pear, a pear tree and one more pear.')

	// ⌘F finds the word in the note and marks each match.
	await page.keyboard.press('ControlOrMeta+f')
	const find = page.locator('.pm-find-bar')
	await expect(find).toBeVisible()
	await page.keyboard.type('pear')
	await expect(page.getByTestId('row-page').locator('.pm-find-match, .pm-find-current')).toHaveCount(3)
	await page.screenshot({ path: `${SHOTS}/1-find.png` })
	await page.keyboard.press('Escape')
	await expect(find).toHaveCount(0)

	// A table has its tools, and `[^1]` makes a footnote.
	await write(page, '\n/table')
	await page.keyboard.press('Enter')
	await expect(openNote(page).locator('table')).toHaveCount(1)
	await openNote(page).locator('table td, table th').first().click()
	await expect(page.locator('.pm-table-tools, [data-table-tools], .pm-table-grip, .pm-table-add').first()).toBeAttached()
	await write(page, '\nA claim[^1]')
	await expect(openNote(page).locator('.pm-footnote-ref').first()).toBeVisible()

	// A pasted picture has its bar (Expand, Copy image…) when pointed at.
	await write(page, '\n')
	await page.evaluate(async () => {
		const c = document.createElement('canvas')
		;[c.width, c.height] = [600, 300]
		c.getContext('2d')!.fillRect(0, 0, 600, 300)
		const png = (await new Promise<Blob | null>((r) => c.toBlob(r, 'image/png')))!
		const data = new DataTransfer()
		data.items.add(new File([png], 'dot.png', { type: 'image/png' }))
		document.querySelector('[data-testid="row-page"] .ProseMirror')!.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }))
	})
	const frame = openNote(page).locator('.ref-picture-frame')
	await expect(frame).toHaveCount(1)
	await frame.hover()
	await expect(page.getByTestId('picture-bar-expand')).toBeVisible()
	await page.screenshot({ path: `${SHOTS}/1-picture-bar.png` })
	expect(errors).toEqual([])
})

test('a note has spell check: a misspelling is underlined, and its menu adds the word to the dictionary', async ({ page }) => {
	const { errors } = await start(page)
	await write(page, '\nThsi wrod ')
	const wrong = page.locator('[data-testid="row-page"] .pw-misspelled[data-word="wrod"]')
	await expect(wrong).toHaveCount(1, { timeout: 10_000 })
	await wrong.click({ button: 'right' })
	await expect(page.getByTestId('spell-suggestion').first()).toBeVisible({ timeout: 10_000 })
	// One menu, with the page's own items under the spellings.
	await expect(page.getByRole('menu')).toHaveCount(1)
	await expect(page.getByTestId('editor-menu').getByTestId('spell-add')).toBeVisible()
	await expect(page.getByTestId('editor-menu-cut')).toBeVisible()
	await page.screenshot({ path: `${SHOTS}/2-spelling.png` })
	await page.getByTestId('spell-add').click()
	await expect(wrong).toHaveCount(0)
	await expect(page.locator('.pw-misspelled[data-word="Thsi"]')).toHaveCount(1)

	expect(errors).toEqual([])
})

test('[[ and @ link to any note, row or folder by title; a chip follows a rename and opens its target', async ({ page }) => {
	test.setTimeout(60_000)
	const { errors } = await start(page)
	await newNote(page, 'Recipes')
	await write(page, 'Soup and bread.')
	// A Tasks database with a row of its own.
	await page.getByTestId('page-add').click()
	await page.getByTestId('database-add-tasks').click()
	await page.getByTestId('new-note').click()
	await expect(page.getByTestId('row-page').getByTestId('page-title')).toHaveValue('')
	// The table types the new row's name in its title cell, once it has drawn the row.
	await expect(page.locator('textarea.dv-edit')).toBeFocused()
	await page.keyboard.type('Buy milk')
	await page.keyboard.press('Enter')
	await expect(page.getByTestId('row-page').getByTestId('page-title')).toHaveValue('Buy milk')

	// `[[` in the row's page finds a note in a folder; `@` finds it too, and a folder.
	await openNote(page).click()
	await page.keyboard.type('See [[reci')
	const option = (name: string) => page.getByRole('option').filter({ hasText: name }).first()
	await expect(option('Recipes')).toBeVisible()
	await page.screenshot({ path: `${SHOTS}/3-link-menu.png` })
	// (A screenshot shuts the menu; one more letter brings it back.)
	await page.keyboard.type('p')
	await expect(option('Recipes')).toBeVisible()
	await page.keyboard.press('Enter')
	const chips = openNote(page).locator('.pm-mention')
	await expect(chips).toHaveCount(1)
	await expect(chips.first()).toContainText('Recipes')
	await page.keyboard.type(' in @Notes')
	await expect(option('Notes')).toBeVisible()
	await page.keyboard.press('Enter')
	await expect(chips).toHaveCount(2)

	// The note links back to the row, from a folder's note.
	await page.getByTestId('page-tree').getByText('Notes', { exact: true }).click()
	await listed(page).filter({ hasText: 'Welcome' }).click()
	await expect(page.getByTestId('row-page').getByTestId('page-title')).toHaveValue('Welcome')
	await write(page, '\nTo do: @buy')
	await expect(option('Buy milk')).toBeVisible()
	await page.keyboard.press('Enter')
	await expect(chips.filter({ hasText: 'Buy milk' })).toHaveCount(1)

	// A click on the chip opens the row; ⌘-click opens it in a new tab.
	await chips.filter({ hasText: 'Buy milk' }).click()
	await expect(page.getByTestId('row-page').getByTestId('page-title')).toHaveValue('Buy milk')
	// The chip to the folder shows the folder in the list pane.
	await page.getByTestId('notes-all').click()
	await chips.filter({ hasText: 'Notes' }).click()
	await expect(page.getByTestId('notes-list')).toHaveAttribute('data-pw-db', /.+/)
	await expect(listed(page).filter({ hasText: 'Recipes' })).toHaveCount(1)
	await chips.filter({ hasText: 'Recipes' }).click({ modifiers: ['ControlOrMeta'] })
	await expect(page.getByTestId('page-tabs').getByRole('tab')).toHaveCount(2)
	await expect(page.locator('[data-dgroup][data-active]').getByTestId('page-title')).toHaveValue('Recipes')

	// Renamed, the note's chip in the row's page says the new name (a chip holds an id, not a title).
	const title = page.locator('[data-dgroup][data-active]').getByTestId('page-title')
	await title.fill('Cookbook')
	await title.blur()
	await page.getByTestId('page-tabs').getByRole('tab').filter({ hasText: 'Buy milk' }).click()
	await expect(page.locator('[data-dgroup][data-active] .pm-mention').filter({ hasText: 'Cookbook' })).toHaveCount(1)
	await page.screenshot({ path: `${SHOTS}/3-chips.png` })

	// Through a reload the chips still name their targets (every database is read).
	await page.waitForTimeout(1200)
	await page.reload()
	await expect(page.locator('[data-dgroup][data-active] .pm-mention').filter({ hasText: 'Cookbook' })).toHaveCount(1)
	expect(errors).toEqual([])
})

test('Headings zooms a note into one heading’s section, with Zoom In and Zoom Out on their keys, kept through a reload', async ({ page }) => {
	const { errors } = await start(page)
	await newNote(page, 'Trip')
	await write(page, '# Packing\nSocks and maps.\n## Shoes\nBoots.\n# Route\nNorth, then east.')
	const outline = page.getByTestId('headings')
	await expect(outline.getByTestId('page-outline-drill')).toHaveCount(3)

	// The arrow beside Route shows only that section, with the path bar above the page.
	await outline.getByTestId('page-outline-drill').nth(2).click()
	await expect(page.getByTestId('heading-path')).toBeVisible()
	await expect(page.getByTestId('row-page').getByTestId('page-title')).toHaveValue('Route')
	await expect(openNote(page).getByText('North, then east.')).toBeVisible()
	await expect(openNote(page).getByText('Socks and maps.')).toBeHidden()
	await page.screenshot({ path: `${SHOTS}/4-zoomed.png` })

	// It stays zoomed through a reload; the path bar's first crumb shows the whole page again.
	await page.reload()
	await expect(page.getByTestId('heading-path')).toBeVisible()
	await expect(openNote(page).getByText('Socks and maps.')).toBeHidden()
	await page.getByTestId('heading-path-page').click()
	await expect(page.getByTestId('heading-path')).toHaveCount(0)
	await expect(openNote(page).getByText('Socks and maps.')).toBeVisible()

	// ⌥⌘↓ zooms into the heading the caret is under, ⌥⌘↑ back out a level.
	await openNote(page).getByText('Boots.').click()
	await page.keyboard.press('ControlOrMeta+Alt+ArrowDown')
	await expect(page.getByTestId('row-page').getByTestId('page-title')).toHaveValue('Shoes')
	await expect(openNote(page).getByText('Socks and maps.')).toBeHidden()
	await page.keyboard.press('ControlOrMeta+Alt+ArrowUp')
	await expect(page.getByTestId('row-page').getByTestId('page-title')).toHaveValue('Packing')
	await expect(openNote(page).getByText('Socks and maps.')).toBeVisible()
	await page.keyboard.press('ControlOrMeta+Alt+ArrowUp')
	await expect(page.getByTestId('heading-path')).toHaveCount(0)
	await expect(page.getByTestId('row-page').getByTestId('page-title')).toHaveValue('Trip')
	expect(errors).toEqual([])
})

test('the find bar sits at the top right of the pane, in a note too short to scroll and in a long one', async ({ page }) => {
	const { errors } = await start(page)
	await newNote(page, 'Short')
	await write(page, 'One line')
	const find = page.locator('.pm-find-bar')
	const pane = () => openNote(page).evaluate((el) => {
		let n: HTMLElement | null = el as HTMLElement
		while (n && !/auto|scroll/.test(getComputedStyle(n).overflowY)) n = n.parentElement
		return { top: n!.getBoundingClientRect().top, scrolls: n!.scrollHeight > n!.clientHeight }
	})
	const under = async () => (await find.boundingBox())!.y - (await pane()).top
	await page.keyboard.press('ControlOrMeta+f')
	await expect(find).toBeVisible()
	expect((await pane()).scrolls).toBe(false)
	await expect.poll(under).toBeCloseTo(8, 0)
	const [bar, line] = [(await find.boundingBox())!, (await openNote(page).locator('p').first().boundingBox())!]
	expect(bar.y + bar.height).toBeLessThanOrEqual(line.y)

	await page.keyboard.press('Escape')
	await openNote(page).locator('p').first().click()
	for (let i = 0; i < 40; i++) await page.keyboard.press('Enter')
	await page.keyboard.press('ControlOrMeta+f')
	await expect(find).toBeVisible()
	expect((await pane()).scrolls).toBe(true)
	await expect.poll(under).toBeCloseTo(8, 0)
	expect(errors).toEqual([])
})

test('deleting a note moves it to the Trash: Undo and Restore bring it back with its text, Delete Forever ends it, and it stays trashed through a reload', async ({ page }) => {
	test.setTimeout(60_000)
	const { errors } = await start(page)
	await newNote(page, 'Draft')
	await write(page, 'Keep this sentence about walruses.')
	await newNote(page, 'Scrap')
	await expect(listed(page)).toHaveCount(3)

	// The note's ⋯ menu: Move to Trash. The toast's Undo puts it back and opens it again.
	await listed(page).filter({ hasText: 'Draft' }).click()
	await expect(openNote(page)).toContainText('walruses')
	await page.getByTestId('block-page-menu').click()
	await page.getByTestId('row-delete').click()
	await expect(listed(page)).toHaveCount(2)
	await expect(page.getByText('Moved “Draft” to the Trash')).toBeVisible()
	await page.getByRole('button', { name: 'Undo' }).click()
	await expect(listed(page)).toHaveCount(3)
	await expect(openNote(page)).toContainText('walruses')

	// The command (Move Note to Trash), then the Trash lists it; search no longer finds its text.
	await page.keyboard.press('ControlOrMeta+k')
	await page.keyboard.type('Move Note to Trash')
	await page.keyboard.press('Enter')
	await expect(listed(page)).toHaveCount(2)
	// The list's own Delete moves a note there too.
	await listed(page).filter({ hasText: 'Scrap' }).click({ button: 'right' })
	await page.getByTestId('menu-delete').click()
	await expect(listed(page)).toHaveCount(1)
	await page.waitForTimeout(800)
	await page.reload()
	await expect(listed(page)).toHaveCount(1)
	await page.keyboard.press('ControlOrMeta+p')
	await expect(page.getByRole('combobox', { name: 'Search Notes' })).toBeVisible()
	await page.keyboard.type('walruses')
	await expect(page.getByRole('combobox', { name: 'Search Notes' })).toHaveValue('walruses')
	await page.waitForTimeout(400)
	await expect(page.getByRole('option').filter({ hasText: 'Draft' })).toHaveCount(0)
	// (Esc clears what's typed, then goes back to the commands, then closes.)
	const palette = page.getByRole('dialog', { name: 'Command palette' })
	for (let i = 0; i < 4 && (await palette.count()); i++) await page.keyboard.press('Escape')
	await expect(palette).toHaveCount(0)
	await page.getByTestId('trash').click()
	const trash = page.getByTestId('trash-dialog')
	await expect(trash.getByTestId('trash-row')).toHaveCount(2)
	await page.screenshot({ path: `${SHOTS}/5-trash.png` })

	// Restore: the note is in its folder again, with its text. Delete Forever: the other is gone.
	await trash.getByTestId('trash-row').filter({ hasText: 'Draft' }).getByTestId('trash-restore').click()
	await expect(trash.getByTestId('trash-row')).toHaveCount(1)
	await trash.getByTestId('trash-purge').click()
	await page.getByTestId('trash-purge-confirm').getByRole('button', { name: 'Delete Forever' }).click()
	await expect(trash.getByTestId('trash-empty')).toBeVisible()
	await page.keyboard.press('Escape')
	await expect(listed(page)).toHaveCount(2)
	await listed(page).filter({ hasText: 'Draft' }).click()
	await expect(openNote(page)).toContainText('Keep this sentence about walruses.')
	await page.waitForTimeout(800)
	await page.reload()
	await expect(listed(page)).toHaveCount(2)
	await expect(openNote(page)).toContainText('walruses')
	expect(errors).toEqual([])
})

test('a backup keeps the Trash: a trashed note is still in the Trash of the workspace restored from it', async ({ page }) => {
	test.setTimeout(60_000)
	const { errors } = await start(page)
	await newNote(page, 'Old plan')
	await page.getByTestId('block-page-menu').click()
	await page.getByTestId('row-delete').click()
	await expect(listed(page)).toHaveCount(1)
	await page.waitForTimeout(800)

	await page.getByTestId('workspace-switcher').click()
	const saving = page.waitForEvent('download')
	await page.getByTestId('workspace-backup').click()
	const download = await saving
	const backup = { name: download.suggestedFilename(), mimeType: 'application/octet-stream', buffer: readFileSync(await download.path()) }
	await page.getByTestId('workspace-restore-file').setInputFiles(backup)
	await expect(page.getByTestId('workspace-switcher')).toContainText('My Notes 2')
	await expect(listed(page)).toHaveCount(1)
	await page.getByTestId('trash').click()
	const trash = page.getByTestId('trash-dialog')
	await expect(trash.getByTestId('trash-row')).toHaveCount(1)
	await expect(trash.getByTestId('trash-row')).toContainText('Old plan')
	await trash.getByTestId('trash-restore').click()
	await page.keyboard.press('Escape')
	await expect(listed(page).filter({ hasText: 'Old plan' })).toHaveCount(1)
	expect(errors).toEqual([])
})

test('Download Backup right after typing has the last words: they are saved first, not a moment later', async ({ page }) => {
	const { errors } = await start(page)
	await newNote(page, 'Last minute')
	await write(page, 'First words.')
	await page.waitForTimeout(1500)
	const button = page.getByTestId('workspace-switcher')
	await button.click()
	await expect(page.getByTestId('workspace-backup')).toBeVisible()
	await page.keyboard.press('Escape')
	await openNote(page).click()
	await page.keyboard.press('ControlOrMeta+End')
	const saving = page.waitForEvent('download')
	await page.keyboard.type(' Zanzibar')
	await page.evaluate(() => document.querySelector<HTMLElement>('[data-testid="workspace-switcher"]')!.focus())
	await page.keyboard.press('Enter')
	await page.getByTestId('workspace-backup').dispatchEvent('click')
	const path = await (await saving).path()
	expect(readFileSync(path).includes('Zanzibar')).toBe(true)
	expect(errors).toEqual([])
})

test('Page History keeps versions of a note: one before the first change, a named snapshot, and Restore', async ({ page }) => {
	test.setTimeout(60_000)
	const { errors } = await start(page)
	await expect(openNote(page)).toContainText('kept in a database in this browser')
	// Through a reload, so the note's text is what the vault kept (the version taken before the first change).
	await page.reload()
	await expect(openNote(page)).toContainText('kept in a database in this browser')
	await page.getByRole('tab', { name: 'Page History' }).click()
	const history = page.getByTestId('page-history')
	await expect(history.getByTestId('page-version')).toHaveCount(0)

	await write(page, '\nZZZ first edit')
	await expect(history.getByTestId('page-version')).toHaveCount(1)

	// Save Snapshot, with a name; the command saves one too.
	await history.getByTestId('page-snapshot-save').click()
	await page.getByTestId('page-snapshot-name').fill('Before the rewrite')
	await page.getByTestId('page-snapshot-go').click()
	await expect(history.getByTestId('page-version').filter({ hasText: 'Before the rewrite' })).toHaveCount(1)
	await page.keyboard.press('ControlOrMeta+k')
	await page.keyboard.type('Save Snapshot')
	await page.keyboard.press('Enter')
	await expect(page.getByText('Snapshot saved')).toBeVisible()
	await expect(history.getByTestId('page-version')).toHaveCount(3)
	await page.screenshot({ path: `${SHOTS}/6-history.png` })

	// The first version (before the edit) shows read-only; Restore puts it in the note, and keeps what was there as a version.
	await history.getByTestId('page-version').last().click()
	const dialog = page.getByTestId('page-version-dialog')
	await expect(dialog).toContainText('kept in a database in this browser')
	await expect(dialog).not.toContainText('ZZZ first edit')
	await page.getByTestId('page-version-restore').click()
	await expect(openNote(page)).not.toContainText('ZZZ first edit')
	await expect(openNote(page)).toContainText('kept in a database in this browser')
	await expect(history.getByTestId('page-version')).toHaveCount(4)

	// Kept through a reload, with the restored text.
	await page.waitForTimeout(800)
	await page.reload()
	await expect(openNote(page)).not.toContainText('ZZZ first edit')
	await expect(page.getByTestId('page-history').getByTestId('page-version')).toHaveCount(4)
	expect(errors).toEqual([])
})

test('a note dragged from the list onto a sidebar folder moves there, selected notes go together, and onto Bookmarks it’s bookmarked', async ({ page }) => {
	test.setTimeout(60_000)
	const { errors } = await start(page)
	await newNote(page, 'Alpha')
	await write(page, 'Alpha text.')
	await newNote(page, 'Beta')
	await newNote(page, 'Gamma')
	await page.getByTestId('folder-add').click()
	await page.getByRole('textbox', { name: /^Name of/ }).fill('Ideas')
	await page.keyboard.press('Enter')
	const ideas = page.getByTestId('page-tree').getByText('Ideas', { exact: true })
	await expect(ideas).toBeVisible()
	await page.getByTestId('page-tree').getByText('Notes', { exact: true }).click()
	await expect(listed(page)).toHaveCount(4)

	/** Presses a note's row and drags it onto a sidebar row. */
	const drag = async (note: string, onto: ReturnType<typeof page.locator>, shot?: string) => {
		const from = (await listed(page).filter({ hasText: note }).boundingBox())!
		const to = (await onto.boundingBox())!
		await page.mouse.move(from.x + 40, from.y + from.height / 2)
		await page.mouse.down()
		await page.mouse.move(from.x + 30, from.y + from.height / 2 + 6, { steps: 3 })
		await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 8 })
		if (shot) await page.screenshot({ path: shot })
		await page.mouse.up()
	}

	// One note onto the folder: the folder under the pointer is ringed, and the note moves with its text.
	await drag('Alpha', ideas, `${SHOTS}/7-drag.png`)
	await expect(page.getByText('Moved to “Ideas”')).toBeVisible()
	await expect(listed(page)).toHaveCount(3)
	await expect(page.locator('[data-drop-inside]')).toHaveCount(0)

	// Two selected notes go together.
	await listed(page).filter({ hasText: 'Beta' }).click()
	await listed(page).filter({ hasText: 'Gamma' }).click({ modifiers: ['Shift'] })
	await drag('Gamma', ideas)
	await expect(listed(page)).toHaveCount(1)
	await ideas.click()
	await expect(listed(page)).toHaveCount(3)
	await listed(page).filter({ hasText: 'Alpha' }).click()
	await expect(openNote(page)).toContainText('Alpha text.')

	// Onto Bookmarks: bookmarked, and it stays in its folder.
	await drag('Beta', page.getByTestId('notes-bookmarks'))
	await expect(page.getByText('Bookmarked “Beta”')).toBeVisible()
	await expect(listed(page)).toHaveCount(3)
	await page.getByTestId('notes-bookmarks').click()
	await expect(listed(page)).toHaveCount(1)
	await expect(listed(page)).toContainText('Beta')
	expect(errors).toEqual([])
})

test.describe('on a phone', () => {
	const { defaultBrowserType: _browser, ...iphone } = devices['iPhone 15']
	test.use({ ...iphone })
	const PHONE = { width: 390, height: 844 }
	const shell = (page: Page) => page.locator('[data-parasol-desktop-shell]')
	const phoneNote = (page: Page) => page.getByTestId('phone-note')
	const shown = (page: Page, id: string) => page.locator(`[data-testid="${id}"]:visible:not([inert] *)`).last()
	/** A first visit starts on Home (the dashboard), once the workspace is open. */
	async function home(page: Page) {
		await expect(page.getByTestId('home-recent-note').first()).toContainText('Welcome', { timeout: 15000 })
		await expect(shell(page)).toHaveAttribute('data-stack', 'home')
		await page.locator('[data-parasol-toast] button[aria-label="Close"]').first().click({ timeout: 3000 }).catch(() => {})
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
					// What a strip that scrolls sideways holds past its edge (the keyboard's toolbar) isn't off the screen.
					for (let up = el.parentElement; up; up = up.parentElement) if (getComputedStyle(up).overflowX !== 'visible' && up.getBoundingClientRect().right <= innerWidth + 1) return false
					return true
				})
				.map((el) => el.className.toString().slice(0, 60)),
		)
		expect(over).toEqual([])
	}

	test('Home, a folder’s notes and a note, one screen at a time; Back goes up a level, and the side pane is a sheet', async ({ page }) => {
		test.setTimeout(60_000)
		const { errors } = await start(page, PHONE)
		await home(page)
		await fits(page)
		await page.screenshot({ path: `${SHOTS}/8-home.png` })
		// Folders, then a folder's notes: Back names the screen under it, and the bar has Home, Search and New.
		await page.getByTestId('home-folders').click()
		await page.getByTestId('phone-browse').getByTestId('browse-row').filter({ hasText: 'Notes' }).click()
		await expect(shown(page, 'list-back')).toHaveText('Folders')
		await expect(phoneNote(page)).not.toBeInViewport()
		await expect(listed(page)).toHaveCount(1)
		await expect(shown(page, 'bar-new')).toBeInViewport({ ratio: 1 })
		await fits(page)
		await page.screenshot({ path: `${SHOTS}/8-list.png` })
		// A note pushes its page: no tabs, no list or side pane beside it, and Back names the list.
		await listed(page).first().click()
		const note = phoneNote(page)
		await expect(note.locator('.ProseMirror').last()).toContainText('kept in a database in this browser')
		await expect(page.getByTestId('page-tabs')).toHaveCount(0)
		await expect(note.getByTestId('notes-toggle')).toHaveCount(0)
		await expect(page.getByRole('button', { name: 'Back to Notes' })).toBeInViewport({ ratio: 1 })
		await expect(note.getByTestId('block-page-menu')).toBeInViewport({ ratio: 1 })
		await fits(page)
		await page.screenshot({ path: `${SHOTS}/8-note.png` })
		// The side pane is a sheet over the note.
		await note.getByTestId('side-open').click()
		const sheet = page.getByTestId('side-sheet')
		await expect(sheet).toBeVisible()
		await expect(sheet.getByTestId('side-tabs')).toBeVisible()
		await fits(page)
		await page.screenshot({ path: `${SHOTS}/8-sheet.png` })
		await sheet.locator('[data-slot="dialog-close"]').click()
		await expect(sheet).toHaveCount(0)
		await expect(note).toBeInViewport()
		// Back: to the list, to Folders, then Home. The same note opens again from the list.
		await shown(page, 'note-back').click()
		await expect(note).not.toBeInViewport()
		await expect(shell(page)).toHaveAttribute('data-stack', 'page')
		await listed(page).first().click()
		await expect(note).toBeInViewport()
		await page.goBack()
		await expect(note).not.toBeInViewport()
		await shown(page, 'list-back').click()
		await page.getByTestId('phone-browse').getByTestId('phone-back').click()
		await expect(shell(page)).toHaveAttribute('data-stack', 'home')
		expect(errors).toEqual([])
	})

	test('New Note from a list’s bar lands on the new note’s screen, in the folder shown', async ({ page }) => {
		test.setTimeout(60_000)
		const { errors } = await start(page, PHONE)
		await home(page)
		await page.getByTestId('home-all').click()
		await expect(shown(page, 'list-title')).toContainText('All Notes')
		for (const name of ['From the List', 'And Another']) {
			await shown(page, 'bar-new').click()
			await page.getByTestId('bar-new-note').click()
			const title = phoneNote(page).getByTestId('page-title')
			await expect(title).toHaveValue(/^New Note, /)
			await title.fill(name)
			await page.keyboard.press('Enter')
			await page.waitForTimeout(500)
			await fits(page)
			await shown(page, 'note-back').click()
			await expect(listed(page).filter({ hasText: name })).toHaveCount(1)
		}
		await page.screenshot({ path: `${SHOTS}/8-new.png` })
		await expect(listed(page)).toHaveCount(3)
		expect(errors).toEqual([])
	})
})
