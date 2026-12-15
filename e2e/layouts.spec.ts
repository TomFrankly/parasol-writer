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
