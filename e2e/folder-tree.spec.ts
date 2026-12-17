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

test('a note in the tree has the notes list’s menu: Rename, Duplicate, Move to Trash', async ({ page }) => {
	const { errors } = await start(page)
	await page.getByTestId('folders-menu').click()
	await page.getByTestId('folders-show-notes').click()
	await page.keyboard.press('Escape')

	await treeNote(page, 'Welcome').click({ button: 'right' })
	await expect(page.getByTestId('folder-menu')).toBeVisible()
	await expect(page.getByTestId('folder-menu-new')).toHaveCount(0)
	await page.getByTestId('tree-note-menu-rename').click()
	await page.getByTestId('tree-note-rename').fill('Hello')
	await page.keyboard.press('Enter')
	await expect(treeNote(page, 'Hello')).toBeVisible()

	await treeNote(page, 'Hello').click({ button: 'right' })
	await page.getByTestId('tree-note-menu-duplicate').click()
	await expect(treeNote(page, 'Hello copy')).toBeVisible()

	// The row's ⋯ opens the same menu.
	const copyRow = page.locator('li', { has: treeNote(page, 'Hello copy') }).last()
	await treeNote(page, 'Hello copy').hover()
	await copyRow.getByRole('button', { name: 'Note menu' }).click()
	await page.getByTestId('tree-note-menu-delete').click()
	await expect(treeNote(page, 'Hello copy')).toHaveCount(0)
	await expect(treeNote(page, 'Hello')).toBeVisible()
	expect(errors).toEqual([])
})

test('the tree keeps its open folders across a reload, and pressing the resize bar moves nothing', async ({ page }) => {
	const { errors } = await start(page)
	await page.getByTestId('folders-menu').click()
	await page.getByTestId('folders-show-notes').click()
	await page.keyboard.press('Escape')
	await page.getByTestId('root-folder').first().click()
	await expect(page.getByTestId('tree-note')).toHaveCount(0)
	await page.waitForTimeout(400)
	await page.reload()
	await expect(page.locator('[data-testid="page"] .ProseMirror')).toBeVisible()
	await expect(page.getByTestId('root-folder').first()).toBeVisible()
	await page.waitForTimeout(500)
	await expect(page.getByTestId('tree-note')).toHaveCount(0)

	// Held, the sidebar's resize bar leaves the main area where it is (no gap opens beside it).
	const left = () => page.evaluate(() => Math.round(document.querySelector('.parasol-desktop-main')!.getBoundingClientRect().left))
	const before = await left()
	const b = (await page.locator('.parasol-sidebar-grip').boundingBox())!
	await page.mouse.move(b.x + b.width / 2, b.y + 300)
	await page.mouse.down()
	await page.waitForTimeout(200)
	expect(await left()).toBe(before)
	// In the tree mode it drags far wider than the notes list's sidebar.
	await page.mouse.move(b.x + 700, b.y + 300, { steps: 6 })
	await page.mouse.up()
	expect(await left()).toBeGreaterThan(800)
	expect(errors).toEqual([])
})

test('a folder’s menu marks only its own row, not the folders above it', async ({ page }) => {
	const { errors } = await start(page)
	await page.getByTestId('folders-menu').click()
	await page.getByTestId('folders-show-notes').click()
	await page.keyboard.press('Escape')
	const root = page.getByTestId('root-folder').first()
	await root.click({ button: 'right' })
	await page.getByTestId('folder-menu-new').click()
	await page.getByTestId('folder-rename').fill('Inner')
	await page.keyboard.press('Enter')
	const inner = page.getByTestId('folder').filter({ hasText: 'Inner' })
	await expect(inner).toBeVisible()
	await page.mouse.move(700, 600)
	await page.waitForTimeout(300)
	const bg = (l: typeof root) => l.evaluate((e) => getComputedStyle(e).backgroundColor)
	const rest = await bg(root)
	await inner.hover()
	await page.locator('li', { has: inner }).last().getByRole('button', { name: 'Folder menu' }).click()
	await expect(page.getByTestId('folder-menu')).toBeVisible()
	await page.waitForTimeout(300)
	expect(await bg(inner)).not.toBe(rest)
	expect(await bg(root)).toBe(rest)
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
