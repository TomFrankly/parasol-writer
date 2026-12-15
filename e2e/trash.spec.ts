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

test('a note moved to the Trash comes back from the Trash', async ({ page }) => {
	const { errors } = await start(page)
	const notes = page.getByTestId('note')
	const before = await notes.count()
	const title = (await page.getByTestId('crumb-note').textContent())!.trim()
	await page.getByTestId('note-menu-button').click()
	await page.getByRole('menuitem', { name: 'Move to Trash' }).click()
	await expect(notes).toHaveCount(before - 1)
	await page.getByTestId('trash').click()
	const row = page.getByTestId('trash-row').filter({ hasText: title })
	await expect(row).toHaveCount(1)
	await row.getByTestId('trash-restore').click()
	await expect(page.getByTestId('trash-empty')).toBeVisible()
	await page.keyboard.press('Escape')
	await expect(notes).toHaveCount(before)
	expect(errors).toEqual([])
})

test('Delete Forever asks first', async ({ page }) => {
	const { errors } = await start(page)
	await page.getByTestId('note-menu-button').click()
	await page.getByRole('menuitem', { name: 'Move to Trash' }).click()
	await page.getByTestId('trash').click()
	await page.getByTestId('trash-purge').first().click()
	await expect(page.getByTestId('trash-purge-confirm')).toBeVisible()
	await page.getByTestId('trash-purge-confirm').getByRole('button', { name: /Delete Forever/ }).click()
	await expect(page.getByTestId('trash-empty')).toBeVisible()
	expect(errors).toEqual([])
})

test('holding Backspace in the notes list trashes one note, not all of them', async ({ page }) => {
	const { errors } = await start(page)
	const notes = page.getByTestId('note')
	const before = await notes.count()
	await notes.first().click()
	await page.keyboard.down('Backspace')
	for (let i = 0; i < 5; i++) await page.keyboard.down('Backspace')
	await page.keyboard.up('Backspace')
	await expect(notes).toHaveCount(before - 1)
	await page.waitForTimeout(300)
	await expect(notes).toHaveCount(before - 1)
	expect(errors).toEqual([])
})
