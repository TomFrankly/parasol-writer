import { expect, test, type Page } from '@playwright/test'

/** The open page's text (the kit's PageEditor in the Block Tree's page). */
const body = (page: Page) => page.getByTestId('block-page').locator('.ProseMirror').first()
const row = (page: Page, title: string) => page.getByTestId('page-row').filter({ hasText: title }).first()

test('a Block Tree workspace keeps pages inside pages, with their text, through a reload, and finds them by their text', async ({ page }) => {
	const errors: string[] = []
	page.on('pageerror', (e) => errors.push(e.message))
	await page.setViewportSize({ width: 1440, height: 900 })
	await page.goto('/')
	await page.getByTestId('welcome-private').click()

	await page.getByTestId('workspace-switcher').click()
	await page.getByTestId('workspace-new').click()
	const dialog = page.getByTestId('workspace-dialog')
	await dialog.getByTestId('workspace-name').fill('Wiki')
	await dialog.getByTestId('workspace-kind-blocks').click()
	await dialog.getByTestId('workspace-done').click()

	// It opens on its first page, with the page inside it in the sidebar and as a block.
	await expect(page.getByTestId('workspace-switcher')).toContainText('Wiki')
	await expect(body(page)).toContainText('block tree')
	await expect(row(page, 'Welcome')).toBeVisible()
	await expect(body(page)).toContainText('A page inside a page')

	// Add a Page Inside, from the row: it opens, named here.
	await row(page, 'Welcome').hover()
	await page.getByTestId('page-add-inside').first().click()
	const title = page.getByTestId('block-page').getByPlaceholder('Untitled')
	await expect(title).toHaveValue('')
	await title.fill('Recipes')
	await expect(row(page, 'Recipes')).toBeVisible()
	await body(page).click()
	await page.keyboard.type('Pancakes need buttermilk.')
	await expect(body(page)).toContainText('Pancakes need buttermilk.')
	await expect(page.getByTestId('page-path')).toContainText('Welcome')

	// Kept in the vault: after a reload the page, its place and its text are there.
	await page.waitForTimeout(1200)
	await page.reload()
	await expect(row(page, 'Recipes')).toBeVisible()
	await row(page, 'Recipes').click()
	await expect(body(page)).toContainText('Pancakes need buttermilk.')

	// Its parent shows it as a page block, which opens it.
	await row(page, 'Welcome').click()
	await expect(body(page)).toContainText('Recipes')

	// Search Pages finds a page by its text, not only its title.
	await page.keyboard.press('ControlOrMeta+p')
	await page.keyboard.type('buttermilk')
	const hit = page.getByRole('option').filter({ hasText: 'Recipes' })
	await expect(hit).toBeVisible()
	await hit.click()
	await expect(body(page)).toContainText('Pancakes need buttermilk.')

	// Move to Trash takes it out of the tree; Undo puts it back, and so does the Trash's Restore.
	await page.getByTestId('block-page-menu').click()
	await page.getByTestId('block-page-trash').click()
	await expect(row(page, 'Recipes')).toHaveCount(0)
	await page.getByRole('button', { name: 'Undo' }).click()
	await expect(row(page, 'Recipes')).toBeVisible()
	await row(page, 'Recipes').click()
	await page.getByTestId('block-page-menu').click()
	await page.getByTestId('block-page-trash').click()
	await expect(row(page, 'Recipes')).toHaveCount(0)
	await page.getByTestId('trash').click()
	await expect(page.getByTestId('trash-row')).toHaveCount(1)
	await page.getByTestId('trash-restore').click()
	await expect(page.getByTestId('trash-empty')).toBeVisible()
	await page.keyboard.press('Escape')
	await expect(row(page, 'Recipes')).toBeVisible()

	expect(errors).toEqual([])
})
