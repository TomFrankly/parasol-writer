import { devices, expect, test, type Page } from '@playwright/test'

// Show Notes: the folder tree holds each folder's notes, and the notes list shows only for All Notes,
// Bookmarks and tags. It's turned on from the Folders heading's ⋯ menu (or Settings › General).
async function start(page: Page) {
	const errors: string[] = []
	page.on('pageerror', (e) => errors.push(e.message))
	await page.setViewportSize({ width: 1440, height: 900 })
	await page.goto('/')
	await page.getByTestId('welcome-private').click()
	await expect(page.locator('[data-testid="page"] .ProseMirror')).toBeVisible()
	return { errors }
}
const treeNote = (page: Page, title: string) => page.getByTestId('tree-note').filter({ hasText: title })

test('Show Notes puts the notes in the folder tree, and the list goes for a folder', async ({ page }) => {
	const { errors } = await start(page)
	await expect(page.getByTestId('tree-note')).toHaveCount(0)
	await expect(page.getByTestId('search-notes')).toBeVisible()

	await page.getByTestId('folders-menu').click()
	await page.getByTestId('folders-show-notes').click()
	await page.keyboard.press('Escape')
	await expect(treeNote(page, 'Welcome')).toBeVisible()
	// The folder's notes are in the tree: no notes list beside it.
	await expect(page.getByTestId('search-notes')).toHaveCount(0)

	// A note opens from its row.
	await page.getByTestId('new-note').or(page.getByTestId('sidebar-new-note')).first().click()
	await expect(page.getByTestId('page-title')).toBeFocused()
	await page.keyboard.type('Second note')
	await expect(treeNote(page, 'Second note')).toBeVisible()
	await treeNote(page, 'Welcome').click()
	await expect(page.getByTestId('page-title')).toHaveValue(/Welcome/)
	await expect(treeNote(page, 'Welcome')).toHaveAttribute('aria-current', 'page')

	// All Notes brings the list back; the root folder hides it again.
	await page.getByTestId('all-notes').click()
	await expect(page.getByTestId('search-notes')).toBeVisible()
	await page.getByTestId('root-folder').first().click()
	await expect(page.getByTestId('search-notes')).toHaveCount(0)

	// Off again: back to the list.
	await page.getByTestId('folders-menu').click()
	await page.getByTestId('folders-show-notes').click()
	await expect(page.getByTestId('tree-note')).toHaveCount(0)
	await expect(page.getByTestId('search-notes')).toBeVisible()
	expect(errors).toEqual([])
})

test.describe('on a phone', () => {
	const { defaultBrowserType: _browser, ...iphone } = devices['iPhone 15']
	test.use({ ...iphone })
	test('a note opens from the tree on the home screen, and a folder opens in place', async ({ page }) => {
		const errors: string[] = []
		page.on('pageerror', (e) => errors.push(e.message))
		await page.goto('/')
		await page.getByTestId('welcome-private').click()
		const shell = page.locator('[data-parasol-desktop-shell]')
		await expect(shell).toHaveAttribute('data-stack', 'home')
		await page.getByTestId('folders-menu').tap()
		await page.getByTestId('folders-show-notes').tap()
		await page.keyboard.press('Escape')
		await expect(treeNote(page, 'Welcome')).toBeVisible()
		// The folder closes and opens in place: home stays.
		await page.getByTestId('root-folder').first().tap()
		await expect(treeNote(page, 'Welcome')).toHaveCount(0)
		await expect(shell).toHaveAttribute('data-stack', 'home')
		await page.getByTestId('root-folder').first().tap()
		await treeNote(page, 'Welcome').tap()
		await expect(page.getByTestId('phone-note')).toBeInViewport()
		await page.screenshot({ path: 'test-results/folder-tree-phone.png' })
		await page.getByTestId('note-back').tap()
		await expect(shell).toHaveAttribute('data-stack', 'home')
		await expect(treeNote(page, 'Welcome')).toBeInViewport()
		await page.waitForTimeout(500)
		await page.screenshot({ path: 'test-results/folder-tree-phone-home.png' })
		expect(errors).toEqual([])
	})
})
