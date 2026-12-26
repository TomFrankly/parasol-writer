import { expect, test, type Page } from '@playwright/test'
import { zip as zipOf } from '../src/lib/export/zip'

// What a Markdown Files workspace's folders and notes list have, a Notes workspace and a Block Tree
// have too: icons on tiles with a background, Change Icon, F2, the same Sort and View Options, and Import Notes.

async function start(page: Page, kind: 'database' | 'blocks') {
	const errors: string[] = []
	page.on('pageerror', (e) => errors.push(e.message))
	await page.setViewportSize({ width: 1440, height: 900 })
	await page.goto('/')
	await page.getByTestId(`workspace-kind-${kind}`).click()
	await page.getByTestId('welcome-create').click()
	await expect(page.getByTestId('page-row').first()).toBeVisible({ timeout: 15000 })
	return errors
}
const picker = (page: Page) => page.locator('[role="dialog"][data-testid="icon-picker"]')
const list = (page: Page) => page.getByTestId('notes-list')
const options = (page: Page) => list(page).getByTestId('view-options')
const fill = (page: Page, at: string) => page.locator(at).first().evaluate((el) => getComputedStyle(el).backgroundColor)
async function emoji(page: Page) {
	await picker(page).getByTestId('icon-picker-source-emoji').click()
	await picker(page).getByRole('option').filter({ has: page.locator('[data-icon-type="emoji"]') }).first().click()
	await expect(picker(page)).toHaveCount(0)
}
async function background(page: Page, hue: string) {
	await page.getByTestId('icon-picker-background').click()
	await page.getByTestId('icon-picker-backgrounds').locator(`.parasol-hue-swatch[data-hue="${hue}"]`).click()
}

test('a Notes workspace’s folder and tag take an icon with a background, in the sidebar and the list’s header, and keep it', async ({ page }) => {
	test.slow()
	const errors = await start(page, 'database')
	const folder = '[data-testid="page-row"] > .parasol-sidebar-icon'
	expect(await fill(page, folder)).not.toBe('rgba(0, 0, 0, 0)')
	await page.getByTestId('page-row').first().click({ button: 'right' })
	await page.getByTestId('page-menu-icon').click()
	await emoji(page)
	expect(await fill(page, folder)).toBe('rgba(0, 0, 0, 0)')
	// From the list's header: Background, with the picker left open.
	await list(page).getByTestId('header-icon').click()
	await background(page, 'blue')
	await expect.poll(() => fill(page, folder)).not.toBe('rgba(0, 0, 0, 0)')
	const blue = await fill(page, folder)
	expect(await fill(page, '[data-testid="notes-list"] .pw-header-icon .parasol-icon-value')).toBe(blue)
	await page.keyboard.press('Escape')

	await page.getByTestId('notes-tag').first().click({ button: 'right' })
	await page.getByTestId('tag-menu-icon').click()
	await emoji(page)
	const tag = '[data-testid="notes-tag"] > .parasol-sidebar-icon[data-icon-type="emoji"]'
	await expect(page.locator(tag)).toBeVisible()
	await page.waitForTimeout(500)
	await page.reload()
	await expect(page.locator(tag)).toBeVisible({ timeout: 15000 })
	expect(await fill(page, folder)).toBe(blue)
	expect(errors).toEqual([])
})

test('F2 renames a folder, and a Block Tree’s page takes an icon from its menu', async ({ page }) => {
	const errors = await start(page, 'blocks')
	await page.getByTestId('page-row').first().click({ button: 'right' })
	await page.getByTestId('page-menu-icon').click()
	await background(page, 'green')
	await expect.poll(() => fill(page, '[data-testid="page-row"] > .parasol-sidebar-icon')).not.toBe('rgba(0, 0, 0, 0)')
	await page.keyboard.press('Escape')
	await page.getByTestId('page-row').first().focus()
	await page.keyboard.press('F2')
	await page.getByRole('textbox', { name: /^Name of/ }).fill('Start here')
	await page.keyboard.press('Enter')
	await expect(page.getByTestId('page-row').first()).toContainText('Start here')
	expect(errors).toEqual([])
})

test('View Options is the same short panel in a Notes workspace, for each folder and All Notes, and More Options opens the rest', async ({ page }) => {
	const errors = await start(page, 'database')
	const row = list(page).locator('[data-row-id="welcome"]')
	// The look a Markdown workspace's list starts with: the date above, two lines of the note.
	await expect(row.getByTestId('list-preview').or(row.locator('.parasol-list-item-preview')).first()).toContainText('Your notes are kept')
	await options(page).click()
	const panel = page.getByTestId('view-options-panel')
	await panel.getByTestId('view-preview').click()
	await page.getByRole('option', { name: 'None' }).click()
	await expect(row).not.toContainText('Your notes are kept')
	await panel.getByTestId('view-layout').getByText('Table').click()
	await expect(list(page).getByTestId('view-options')).toBeVisible()
	await expect(panel.getByTestId('view-column-created')).toBeVisible()
	await panel.getByTestId('view-layout').getByText('Gallery').click()
	await expect(panel.getByTestId('view-card-preview')).toBeVisible()
	// A note with no cover shows its opening words, as a Markdown workspace's card does.
	const card = list(page).locator('[data-testid="card"][data-row-id="welcome"]')
	await expect(card.locator('.dv-content')).toContainText('Your notes are kept', { timeout: 15000 })
	// Off and on again, and picking Gallery again, keep it.
	await panel.getByTestId('view-card-preview').click()
	await expect(card.locator('.dv-content')).toHaveCount(0)
	await panel.getByTestId('view-card-preview').click()
	await panel.getByTestId('view-layout').getByText('Gallery').click()
	await expect(card.locator('.dv-content')).toContainText('Your notes are kept')
	await panel.getByTestId('view-layout').getByText('List').click()
	// It came back as it was left.
	await expect(row).not.toContainText('Your notes are kept')
	await panel.getByTestId('view-more-options').click()
	await expect(panel).toHaveCount(0)
	await expect(page.getByTestId('settings-panel')).toContainText('Filter')
	await page.getByTestId('settings-panel').getByRole('button', { name: /close/i }).first().click()

	// All Notes keeps a look of its own, with previews from each folder.
	await page.getByTestId('notes-all').click()
	await expect(list(page).locator('[data-row-id$="/welcome"]')).toContainText('Your notes are kept')
	await page.waitForTimeout(500)
	await page.reload()
	await expect(page.getByTestId('page-row').first()).toBeVisible({ timeout: 15000 })
	await page.getByTestId('page-row').first().click()
	await expect(row).toBeVisible()
	await expect(row).not.toContainText('Your notes are kept')
	expect(errors).toEqual([])
})

test('Import Notes brings a zip’s folders, tags and pictures into a Notes workspace’s folder', async ({ page }) => {
	const errors = await start(page, 'database')
	const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64')
	const zip = await zipOf([
		{ path: 'Trip.md', data: '---\ntags: [travel]\n---\nPack a hat.\n\n![](img/a%20b.png)\n' },
		{ path: 'img/a b.png', data: new Uint8Array(png) },
		{ path: 'Food/Soup.md', data: 'Boil the water.\n' },
	]).arrayBuffer()
	await page.getByTestId('page-row').first().click({ button: 'right' })
	const asked = page.waitForEvent('filechooser')
	await page.getByTestId('page-menu-import-notes').click()
	await (await asked).setFiles({ name: 'notes.zip', mimeType: 'application/zip', buffer: Buffer.from(zip) })
	await expect(page.getByRole('status').filter({ hasText: 'Imported 2 notes into Notes' })).toBeVisible()
	const trip = list(page).locator('[data-row-id]').filter({ hasText: 'Trip' })
	await expect(trip).toContainText('travel')
	await expect(page.getByTestId('notes-tag').filter({ hasText: 'travel' })).toBeVisible()
	await trip.click()
	const note = page.getByTestId('row-page').locator('.ProseMirror').last()
	await expect(note).toContainText('Pack a hat.')
	await expect.poll(() => note.locator('img').first().evaluate((i: HTMLImageElement) => i.naturalWidth)).toBe(1)
	await expect(page.getByTestId('page-tree').getByText('Food')).toBeVisible()
	await page.getByTestId('page-tree').getByText('Food').click()
	await expect(list(page).locator('[data-row-id]')).toHaveCount(1)
	await expect(list(page)).toContainText('Soup')
	expect(errors).toEqual([])
})
