import { expect, test, type Page } from '@playwright/test'

async function start(page: Page) {
	const errors: string[] = []
	page.on('pageerror', (e) => errors.push(e.message))
	await page.setViewportSize({ width: 1440, height: 900 })
	await page.goto('/')
	await page.getByTestId('welcome-private').click()
	await expect(page.locator('[data-testid="page"] .ProseMirror')).toBeVisible()
	return { errors }
}
async function openPage(page: Page, name: string) {
	await page.keyboard.press('ControlOrMeta+,')
	await page.locator('.parasol-settings-list').getByText(name, { exact: true }).click()
}
const editor = (page: Page) => page.locator('[data-testid="page"] .ProseMirror')

test('Text Width in a note’s menu is one setting for every note', async ({ page }) => {
	const { errors } = await start(page)
	await page.getByTestId('note-menu-button').click()
	await page.getByTestId('page-text-width').click()
	await expect(page.getByTestId('page-text-width-default')).toHaveCount(0)
	await page.getByTestId('page-text-width-full').click()
	await page.keyboard.press('Escape')
	await openPage(page, 'Editor')
	await expect(page.getByRole('dialog')).toContainText('Full width')
	expect(errors).toEqual([])
})

test('the Teleprompter opens on the note and closes with Esc', async ({ page }) => {
	const { errors } = await start(page)
	await page.keyboard.press('ControlOrMeta+Alt+r')
	const prompter = page.locator('.parasol-teleprompter')
	await expect(prompter).toBeVisible()
	await expect(prompter).toContainText('Your notes are plain Markdown files')
	await page.keyboard.press('Escape')
	await expect(prompter).toHaveCount(0)
	expect(errors).toEqual([])
})

test('General settings show subfolder contents and turn tooltips off', async ({ page }) => {
	const { errors } = await start(page)
	await openPage(page, 'General')
	const subfolders = page.getByTestId('settings-subfolders')
	await expect(subfolders).not.toBeChecked()
	await subfolders.click()
	await expect(subfolders).toBeChecked()
	await page.getByTestId('settings-tooltips').click()
	await expect(page.getByTestId('settings-tooltips')).not.toBeChecked()
	await page.reload()
	await openPage(page, 'General')
	await expect(page.getByTestId('settings-subfolders')).toBeChecked()
	await expect(page.getByTestId('settings-tooltips')).not.toBeChecked()
	expect(errors).toEqual([])
})

test('Export All saves a zip of every note', async ({ page }) => {
	await start(page)
	await openPage(page, 'General')
	const [download] = await Promise.all([page.waitForEvent('download'), page.getByTestId('settings-export-all').click()])
	expect(download.suggestedFilename()).toMatch(/^parasol-writer-export-\d{4}-\d{2}-\d{2}\.zip$/)
})

test('spell check underlines a misspelling and Add to Dictionary keeps it', async ({ page }) => {
	const { errors } = await start(page)
	await editor(page).click()
	await page.keyboard.press('ControlOrMeta+End')
	await page.keyboard.press('Enter')
	await page.keyboard.type('Thsi wrod ')
	const wrong = page.locator('.pw-misspelled[data-word="wrod"]')
	await expect(wrong).toHaveCount(1, { timeout: 10_000 })
	await wrong.click({ button: 'right' })
	await expect(page.getByTestId('spell-suggestion').first()).toBeVisible({ timeout: 10_000 })
	await page.getByTestId('spell-add').click()
	await expect(wrong).toHaveCount(0)
	await expect(page.locator('.pw-misspelled[data-word="Thsi"]')).toHaveCount(1)
	await openPage(page, 'Spelling')
	await expect(page.getByRole('dialog')).toContainText('wrod')
	expect(errors).toEqual([])
})

test('a selected word goes into your dictionary from the right-click menu', async ({ page }) => {
	const { errors } = await start(page)
	await editor(page).click()
	await page.keyboard.press('ControlOrMeta+End')
	await page.keyboard.press('Enter')
	await page.keyboard.type(' Parasolish')
	await page.keyboard.press('Alt+Shift+ArrowLeft')
	await page.keyboard.press('Shift+F10')
	const item = page.getByTestId('editor-menu-add-to-dictionary')
	await expect(item).toHaveText('Add “Parasolish” to Dictionary')
	await item.click()
	await openPage(page, 'Spelling')
	await expect(page.getByRole('dialog')).toContainText('Parasolish')
	expect(errors).toEqual([])
})

test('Import Words adds a pasted list to your dictionary', async ({ page }) => {
	const { errors } = await start(page)
	await openPage(page, 'Spelling')
	await page.getByTestId('words-import').click()
	const box = page.getByTestId('words-import-text')
	await expect(box).toBeFocused()
	await page.keyboard.type('Parasolish')
	await page.keyboard.press('Enter')
	await page.keyboard.type('Bifurcade, Zentangly')
	await expect(page.getByTestId('words-import-go')).toHaveText('Add 3 Words')
	await page.getByTestId('words-import-go').click()
	await expect(page.getByTestId('words-import-dialog')).toHaveCount(0)
	const table = page.getByTestId('custom-words')
	for (const w of ['Parasolish', 'Bifurcade', 'Zentangly']) await expect(table).toContainText(w)
	expect(errors).toEqual([])
})
