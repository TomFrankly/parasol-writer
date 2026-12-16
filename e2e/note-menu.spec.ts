import { expect, test, type Page } from '@playwright/test'

// The notes list's right-click menu: Bookmark, Rename (and F2), Duplicate. And New Note puts the caret in the title.
async function start(page: Page) {
	const errors: string[] = []
	page.on('pageerror', (e) => errors.push(e.message))
	await page.setViewportSize({ width: 1440, height: 900 })
	await page.goto('/')
	await page.getByTestId('welcome-private').click()
	await expect(page.locator('[data-testid="page"] .ProseMirror')).toBeVisible()
	return { errors }
}
const row = (page: Page, title: string) => page.getByTestId('note').filter({ has: page.getByText(title, { exact: true }) })

test('a new note’s title takes the caret', async ({ page }) => {
	const { errors } = await start(page)
	await page.getByTestId('new-note').click()
	const title = page.getByTestId('page-title')
	await expect(title).toBeFocused()
	await page.keyboard.type('Groceries')
	await page.keyboard.press('Enter')
	await expect(row(page, 'Groceries')).toBeVisible()
	expect(errors).toEqual([])
})

test('a note’s menu bookmarks, renames and duplicates it', async ({ page }) => {
	const { errors } = await start(page)
	const name = 'Welcome'
	await row(page, name).click({ button: 'right' })
	await page.getByTestId('note-menu-bookmark').click()
	await page.getByTestId('bookmarks').click()
	await expect(row(page, name)).toBeVisible()
	await row(page, name).click({ button: 'right' })
	await expect(page.getByTestId('note-menu-bookmark')).toHaveText('Remove Bookmark')
	await page.keyboard.press('Escape')
	await page.getByTestId('all-notes').click()

	await row(page, name).click({ button: 'right' })
	await page.getByTestId('note-menu-duplicate').click()
	await expect(row(page, `${name} copy`)).toBeVisible()
	await expect(page.getByTestId('page-title')).toHaveValue(`${name} copy`)

	await row(page, `${name} copy`).click({ button: 'right' })
	await page.getByTestId('note-menu-rename').click()
	const field = page.getByTestId('note-rename')
	await expect(field).toBeFocused()
	await field.fill('Second draft')
	await field.press('Enter')
	await expect(row(page, 'Second draft')).toBeVisible()
	await expect(page.getByTestId('page-title')).toHaveValue('Second draft')

	// F2 on the selected row.
	await row(page, 'Second draft').click()
	await page.keyboard.press('F2')
	await page.getByTestId('note-rename').fill('Third draft')
	await page.keyboard.press('Enter')
	await expect(row(page, 'Third draft')).toBeVisible()
	expect(errors).toEqual([])
})
