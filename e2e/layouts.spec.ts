import { expect, test, type Page } from '@playwright/test'

// View Options › Layout: List, Gallery and Table, one setting for the whole app.
async function start(page: Page) {
	const errors: string[] = []
	page.on('pageerror', (e) => errors.push(e.message))
	await page.setViewportSize({ width: 1440, height: 900 })
	await page.goto('/')
	await page.getByTestId('welcome-private').click()
	await expect(page.locator('[data-testid="page"] .ProseMirror')).toBeVisible()
	return { errors }
}
async function layout(page: Page, name: 'List' | 'Gallery' | 'Table') {
	await page.getByTestId('view-options').click()
	await expect(page.getByTestId('view-options-panel')).toBeVisible()
	await page.waitForTimeout(300) // past its opening motion
	await page.getByTestId('view-layout').getByRole('radio', { name }).click()
	await page.keyboard.press('Escape')
	await expect(page.getByTestId('view-options-panel')).toHaveCount(0) // it covers the first cards until it's gone
}
/** Sets the notes pane's width from its edge (a separator: ← → step 16px from 280, End is 420). */
async function paneWidth(page: Page, px: number) {
	const grip = page.getByRole('separator', { name: 'Notes width' })
	await grip.focus()
	await page.keyboard.press('Home')
	const now = Number(await grip.getAttribute('aria-valuenow'))
	for (let w = now; w < px; w += 16) await page.keyboard.press('ArrowRight')
	await expect.poll(async () => Number(await grip.getAttribute('aria-valuenow'))).toBeGreaterThanOrEqual(px)
}
const cardTitles = (page: Page) => page.getByTestId('note-card').locator('.parasol-record-card-title').allInnerTexts()
const rowTitles = (page: Page) => page.getByTestId('note-row').locator('.parasol-table-td:first-child').allInnerTexts()

test('Gallery shows the notes as cards; a click opens one, and it lasts a reload', async ({ page }) => {
	const { errors } = await start(page)
	await page.getByTestId('new-note').click()
	await expect(page.getByTestId('crumbs')).toContainText('Untitled')
	await layout(page, 'Gallery')
	await expect(page.getByTestId('note')).toHaveCount(0)
	await expect.poll(() => cardTitles(page)).toEqual(['Untitled', 'Welcome'])
	// The options under the switcher are the Gallery's.
	await page.getByTestId('view-options').click()
	await expect(page.getByTestId('view-card-size')).toBeVisible()
	await expect(page.getByTestId('view-date')).toHaveCount(0)
	await page.keyboard.press('Escape')
	// The open note is the picked card; a click opens another.
	await expect(page.getByTestId('note-card').filter({ hasText: 'Untitled' })).toHaveAttribute('aria-selected', 'true')
	await page.getByTestId('note-card').filter({ hasText: 'Welcome' }).click()
	await expect(page.getByTestId('crumbs')).toContainText('Welcome')
	await expect(page.getByTestId('note-card').filter({ hasText: 'Welcome' })).toHaveAttribute('aria-selected', 'true')
	// The arrows walk the cards.
	await page.getByTestId('notes-gallery').focus()
	await page.keyboard.press('ArrowLeft')
	await expect(page.getByTestId('crumbs')).toContainText('Untitled')
	// A right-click opens the note's menu.
	await page.getByTestId('note-card').first().click({ button: 'right' })
	await expect(page.getByTestId('note-menu')).toBeVisible()
	await page.keyboard.press('Escape')
	await page.reload()
	await expect.poll(() => cardTitles(page)).toEqual(['Untitled', 'Welcome'])
	await expect(page.getByTestId('note')).toHaveCount(0)
	expect(errors).toEqual([])
})

test('Table shows its columns; a header click sorts the folder, and a column hides', async ({ page }) => {
	const { errors } = await start(page)
	await page.getByTestId('new-note').click()
	await expect(page.getByTestId('crumbs')).toContainText('Untitled')
	await layout(page, 'Table')
	await paneWidth(page, 360)
	const table = page.getByTestId('notes-table')
	await expect(table.getByRole('columnheader')).toHaveText(['Title', 'Modified', 'Tags'])
	await expect.poll(() => rowTitles(page)).toEqual(['Untitled', 'Welcome'])
	// A click on Title sorts A → Z through the folder's own sort: the Sort button and panel say so.
	const sort = page.getByTestId('sort-notes')
	await table.getByRole('columnheader', { name: 'Title' }).getByRole('button').click()
	await expect.poll(() => rowTitles(page)).toEqual(['Untitled', 'Welcome'])
	await expect(sort).toContainText('1')
	await sort.click()
	await expect(page.getByTestId('sort-field')).toContainText('Title')
	await page.keyboard.press('Escape')
	await table.getByRole('columnheader', { name: 'Title' }).getByRole('button').click()
	await expect.poll(() => rowTitles(page)).toEqual(['Welcome', 'Untitled'])
	await expect(table.getByRole('columnheader', { name: 'Title' })).toHaveAttribute('aria-sort', 'descending')
	// A third click takes the sort off (Manual): no badge.
	await table.getByRole('columnheader', { name: 'Title' }).getByRole('button').click()
	await expect(sort).not.toContainText('1')
	// A click on a row opens the note.
	await page.getByTestId('note-row').getByText('Welcome', { exact: true }).click()
	await expect(page.getByTestId('crumbs')).toContainText('Welcome')
	// Tags hidden from View Options.
	await page.getByTestId('view-options').click()
	await page.getByTestId('view-column-tags').click()
	await page.keyboard.press('Escape')
	await expect(table.getByRole('columnheader')).toHaveText(['Title', 'Modified'])
	// All Notes adds Folder.
	await page.getByTestId('all-notes').click()
	await expect(table.getByRole('columnheader')).toHaveText(['Title', 'Modified', 'Folder'])
	expect(errors).toEqual([])
})

test('back to List from Gallery and Table', async ({ page }) => {
	const { errors } = await start(page)
	await layout(page, 'Gallery')
	await expect(page.getByTestId('note-card')).toHaveCount(1)
	await layout(page, 'Table')
	await expect(page.getByTestId('note-row')).toHaveCount(1)
	await layout(page, 'List')
	await expect(page.getByTestId('note')).toHaveCount(1)
	await expect(page.getByTestId('note-card')).toHaveCount(0)
	await page.getByTestId('view-options').click()
	await expect(page.getByTestId('view-date')).toBeVisible()
	await page.keyboard.press('Escape')
	await page.reload()
	await expect(page.getByTestId('note')).toHaveCount(1)
	expect(errors).toEqual([])
})

test('a card or a table row drags onto a sidebar folder to move the note', async ({ page }) => {
	const { errors } = await start(page)
	await page.keyboard.press('Meta+Alt+Shift+N')
	const name = page.getByRole('textbox', { name: 'Folder name' })
	await name.fill('Archive')
	await name.press('Enter')
	await page.getByTestId('root-folder').click()
	await layout(page, 'Gallery')
	await page.getByTestId('note-card').first().dragTo(page.getByTestId('folder').filter({ hasText: 'Archive' }))
	await expect(page.getByTestId('note-card')).toHaveCount(0)
	await page.getByTestId('folder').filter({ hasText: 'Archive' }).click()
	await layout(page, 'Table')
	await expect(page.getByTestId('note-row')).toHaveCount(1)
	await page.getByTestId('note-row').first().dragTo(page.getByTestId('root-folder'))
	await expect(page.getByTestId('note-row')).toHaveCount(0)
	expect(errors).toEqual([])
})

test('Gallery reorders by drag in Manual, showing where the card lands, and the order lasts a reload', async ({ page }) => {
	const { errors } = await start(page)
	for (let i = 0; i < 2; i++) {
		await page.getByTestId('new-note').click()
		await page.waitForTimeout(400)
	}
	await layout(page, 'Gallery')
	await expect.poll(() => cardTitles(page)).toEqual(['Untitled 2', 'Untitled', 'Welcome'])
	const card = (title: string) => page.getByTestId('note-card').filter({ has: page.locator('.parasol-record-card-title').getByText(title, { exact: true }) })
	/** Drags `from` onto `to`'s left edge (it lands before `to`) or right edge (after it), checking the line shows where it lands. */
	async function drag(from: string, to: string, edge: 'start' | 'end') {
		const a = (await card(from).boundingBox())!
		const b = (await card(to).boundingBox())!
		await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2)
		await page.mouse.down()
		const x = edge === 'start' ? b.x + 6 : b.x + b.width - 6
		await page.mouse.move(x, b.y + b.height / 2, { steps: 8 })
		// The line shows where it lands, beside the card it goes before (or after the last).
		await expect(async () => {
			await page.mouse.move(x, b.y + b.height / 2 + 1)
			const line = (await page.getByTestId('drop-line').boundingBox())!
			expect(Math.abs(line.x - (edge === 'start' ? b.x : b.x + b.width))).toBeLessThan(10)
			expect(Math.abs(line.y - b.y)).toBeLessThan(2)
		}).toPass({ timeout: 5000 })
		await page.mouse.up()
	}
	// Sorted (newest first): it asks first, as the list does; Cancel keeps the order.
	await drag('Welcome', 'Untitled 2', 'start')
	await expect(page.getByTestId('unsort-confirm')).toContainText('sorted by Modified')
	await page.getByRole('button', { name: 'Cancel' }).click()
	await expect(page.getByTestId('unsort-confirm')).toHaveCount(0)
	await expect.poll(() => cardTitles(page)).toEqual(['Untitled 2', 'Untitled', 'Welcome'])
	await drag('Welcome', 'Untitled 2', 'start')
	await page.getByTestId('unsort-confirm-go').click()
	await expect(page.getByTestId('unsort-confirm')).toHaveCount(0)
	await expect.poll(() => cardTitles(page)).toEqual(['Welcome', 'Untitled 2', 'Untitled'])
	await expect(page.getByTestId('sort-notes')).not.toContainText('1')
	// Manual now: a drag moves it at once, here to the end.
	await drag('Welcome', 'Untitled', 'end')
	await expect(page.getByTestId('unsort-confirm')).toHaveCount(0)
	await expect.poll(() => cardTitles(page)).toEqual(['Untitled 2', 'Untitled', 'Welcome'])
	await expect(page.getByTestId('drop-line')).toHaveCount(0)
	await page.screenshot({ path: process.env.PW_SHOTS ? `${process.env.PW_SHOTS}/fix-gallery-reorder.png` : test.info().outputPath('gallery.png') })
	await page.reload()
	await expect.poll(() => cardTitles(page)).toEqual(['Untitled 2', 'Untitled', 'Welcome'])
	expect(errors).toEqual([])
})

test('Table at 360px: Title reads, and no column is cut to “…”', async ({ page }) => {
	const { errors } = await start(page)
	await page.getByTestId('new-note').click()
	await layout(page, 'Table')
	await paneWidth(page, 360)
	const table = page.getByTestId('notes-table')
	await expect(table.getByRole('columnheader')).toHaveText(['Title', 'Modified', 'Tags'])
	const sizes = () =>
		table.evaluate((t) => ({
			// Title's width, and each cell (headers too) whose text is wider than its room.
			title: t.querySelector('.parasol-table-th')!.getBoundingClientRect().width,
			cut: [...t.querySelectorAll<HTMLElement>('.parasol-table-th, .parasol-table-td:not(:first-child)')].filter((c) => c.scrollWidth > c.clientWidth + 1).map((c) => c.textContent),
		}))
	await expect.poll(async () => (await sizes()).cut).toEqual([])
	expect((await sizes()).title).toBeGreaterThan(150)
	await page.screenshot({ path: process.env.PW_SHOTS ? `${process.env.PW_SHOTS}/fix-table-360.png` : test.info().outputPath('table.png') })
	// Narrower, the least needed column goes (Tags), rather than squeezing Title.
	await page.getByRole('separator', { name: 'Notes width' }).focus()
	await page.keyboard.press('Home')
	for (let i = 0; i < 4; i++) await page.keyboard.press('ArrowRight')
	await expect(table.getByRole('columnheader')).toHaveText(['Title', 'Modified'])
	await expect.poll(async () => (await sizes()).cut).toEqual([])
	expect(errors).toEqual([])
})

test('the notes pane drags far wider than 420px, and keeps its width across a reload', async ({ page }) => {
	const { errors } = await start(page)
	const grip = page.getByRole('separator', { name: 'Notes width' })
	const width = async () => Number(await grip.getAttribute('aria-valuenow'))
	expect(await width()).toBe(280)
	// Dragged by its edge, well past the old 420px most.
	const g = (await grip.boundingBox())!
	await page.mouse.move(g.x + g.width / 2, g.y + g.height / 2)
	await page.mouse.down()
	await page.mouse.move(g.x + 340, g.y + g.height / 2, { steps: 10 })
	await page.mouse.up()
	await expect.poll(width).toBeGreaterThan(560)
	const kept = await width()
	// The editor keeps its room: End goes only as far as that allows.
	await grip.focus()
	await page.keyboard.press('End')
	const main = (await page.locator('main').first().boundingBox())!
	expect(main.width).toBeGreaterThanOrEqual(319)
	await page.keyboard.press('Home')
	for (let w = 220; w < kept; w += 16) await page.keyboard.press('ArrowRight')
	const set = await width()
	await page.reload()
	await expect(page.locator('[data-testid="page"] .ProseMirror')).toBeVisible()
	await expect.poll(width).toBe(set)
	expect(errors).toEqual([])
})

test('Gallery lays two cards across at a moderate pane width, one at the default', async ({ page }) => {
	const { errors } = await start(page)
	await page.getByTestId('new-note').click()
	await expect(page.getByTestId('crumbs')).toContainText('Untitled')
	await layout(page, 'Gallery')
	/** How many cards share the first line. */
	const across = () => page.getByTestId('note-card').evaluateAll((cards) => cards.filter((c) => Math.abs(c.getBoundingClientRect().top - cards[0].getBoundingClientRect().top) < 2).length)
	await expect.poll(across).toBe(1)
	await paneWidth(page, 380)
	await expect.poll(across).toBe(2)
	await page.screenshot({ path: process.env.PW_SHOTS ? `${process.env.PW_SHOTS}/fix-gallery-two-across.png` : test.info().outputPath('two.png') })
	expect(errors).toEqual([])
})
