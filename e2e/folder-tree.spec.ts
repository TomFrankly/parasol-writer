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
	await expect(page.getByTestId('folder-menu-new-folder')).toHaveCount(0)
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
	await page.getByTestId('tree-note-menu-trash').click()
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
	await page.getByTestId('folder-menu-new-folder').click()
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

/** A folder of `files` text files and a few notes in the private folder; then the app reads the disk again. */
async function addBigFolder(page: Page, files: number) {
	await page.evaluate(async (count) => {
		const root = await (await navigator.storage.getDirectory()).getDirectoryHandle('Notes')
		const big = await root.getDirectoryHandle('Big', { create: true })
		const put = async (dir: FileSystemDirectoryHandle, name: string, text: string) => {
			const w = await (await dir.getFileHandle(name, { create: true })).createWritable()
			await w.write(text)
			await w.close()
		}
		const names = Array.from({ length: count }, (_, i) => `file-${String(i + 1).padStart(5, '0')}.txt`)
		for (let i = 0; i < names.length; i += 100) await Promise.all(names.slice(i, i + 100).map((n) => put(big, n, n)))
		await put(big, 'Zebra.md', '# Zebra\n\nThe last row.\n')
		const assets = await root.getDirectoryHandle('assets', { create: true })
		await put(assets, 'photo.txt', 'only a file')
		window.dispatchEvent(new Event('focus'))
	}, files)
}

test('a folder of thousands of files draws only the rows near the screen, and keys, reveal and scroll still reach every row', async ({ page }) => {
	test.setTimeout(90_000)
	const { errors } = await start(page)
	await addBigFolder(page, 3000)
	await page.getByTestId('folders-menu').click()
	await page.getByTestId('folders-show-notes').click()
	await page.keyboard.press('Escape')
	const folder = (name: string) => page.getByTestId('folder').filter({ hasText: name })
	const file = (n: number) => page.getByTestId('tree-file').filter({ hasText: `file-${String(n).padStart(5, '0')}.txt` })
	const drawn = () => page.locator('.parasol-sidebar [data-tree-node]').count()
	await expect(folder('Big')).toBeVisible()

	// A folder that holds only a file still opens (its files are read before it's opened).
	await expect(folder('assets')).toHaveAttribute('aria-expanded', 'false')
	await folder('assets').click()
	await expect(page.getByTestId('tree-file').filter({ hasText: 'photo.txt' })).toBeVisible()
	await folder('assets').click()

	// Open: 3,001 rows, a screen's worth in the page.
	await folder('Big').click()
	await expect(file(1)).toBeVisible()
	expect(await drawn()).toBeLessThan(150)
	// Every row still knows its place: the first file is 1 of 3,001 at level 3.
	const li = page.locator('li', { has: file(1) }).last()
	await expect(li).toHaveAttribute('aria-setsize', '3001')
	await expect(li).toHaveAttribute('aria-posinset', '1')
	await expect(li).toHaveAttribute('aria-level', '3')

	// The sidebar scrolls the whole tree: its end shows the last rows, with as few in the page.
	const body = page.locator('.parasol-sidebar-body')
	const tall = await body.evaluate((el) => el.scrollHeight)
	expect(tall).toBeGreaterThan(3000 * 20)
	await body.evaluate((el) => (el.scrollTop = el.scrollHeight))
	await expect(treeNote(page, 'Zebra')).toBeVisible()
	await expect(file(3000)).toBeVisible()
	expect(await drawn()).toBeLessThan(150)
	// The middle, too.
	await body.evaluate((el) => (el.scrollTop = el.scrollHeight / 2))
	await expect(file(1500)).toBeAttached()
	expect(await drawn()).toBeLessThan(150)

	// Keys go by the rows, not the page: Home from the bottom reaches the first row, End the last,
	// and the row with focus stays in the page while the list scrolls away from it.
	await body.evaluate((el) => (el.scrollTop = el.scrollHeight))
	await treeNote(page, 'Zebra').focus()
	await page.keyboard.press('Home')
	await expect(page.getByTestId('root-folder').first()).toBeFocused()
	await expect(page.getByTestId('root-folder').first()).toBeInViewport()
	await page.keyboard.press('End')
	// The tree's last row: the private folder's last note, after the big folder.
	const last = page.locator('.parasol-sidebar').locator('[data-testid="tree-note"], [data-testid="tree-file"], [data-testid="folder"]').last()
	await expect(last).toBeFocused()
	await expect(last).toBeInViewport()
	await expect(last).toHaveAttribute('data-testid', 'tree-note')
	await treeNote(page, 'Zebra').focus()
	await page.keyboard.press('ArrowUp')
	await expect(file(3000)).toBeFocused()
	await body.evaluate((el) => (el.scrollTop = 0))
	await expect(file(3000)).toBeFocused()
	// ← steps out to the folder, wherever it is; typed letters find a row by its name.
	await page.keyboard.press('ArrowLeft')
	await expect(folder('Big')).toBeFocused()
	await expect(folder('Big')).toBeInViewport()
	await page.keyboard.type('z')
	await expect(treeNote(page, 'Zebra')).toBeFocused()

	// A note opened from elsewhere is revealed in the tree, though its row wasn't drawn.
	await treeNote(page, 'Welcome').click()
	// The click scrolled to Welcome, the last row, with Zebra beside it: back to the top.
	await body.evaluate((el) => (el.scrollTop = 0))
	await expect(treeNote(page, 'Zebra')).toHaveCount(0)
	await page.getByTestId('folders-menu').click()
	await expect(page.getByTestId('folders-reveal')).toBeVisible()
	await page.keyboard.press('Escape')
	await page.keyboard.press('ControlOrMeta+k')
	await page.keyboard.type('Zebra')
	await page.keyboard.press('Enter')
	await expect(page.getByTestId('page-title')).toHaveValue(/Zebra/)
	await page.getByTestId('folders-menu').click()
	await page.getByTestId('folders-reveal').click()
	await expect(treeNote(page, 'Zebra')).toBeInViewport()
	await expect(treeNote(page, 'Zebra')).toHaveAttribute('aria-current', 'page')

	// Closed again, the tree is short and the sidebar scrolls back.
	await page.keyboard.press('Escape')
	await body.evaluate((el) => (el.scrollTop = 0))
	await folder('Big').click()
	await expect(page.getByTestId('tree-file')).toHaveCount(0)
	expect(await body.evaluate((el) => el.scrollHeight)).toBeLessThan(tall / 10)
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

test('a hidden notes list opens again for a pick in the sidebar, and its button goes where there’s no list', async ({ page }) => {
	const { errors } = await start(page)
	const list = page.getByTestId('search-notes')
	// The notes list's pane: shut, it stays in the page with no width.
	const dock = page.locator('.parasol-dock:has([data-testid="search-notes"])')
	const shut = () => expect(dock).not.toHaveAttribute('data-open')
	const pane = dock.and(page.locator('[data-open]'))
	// Without Show Notes: hide the list, then pick the folder: it opens again.
	await page.getByTestId('notes-toggle').first().click()
	await shut()
	await page.getByTestId('root-folder').first().click()
	await expect(pane).toBeVisible()
	// A tag too.
	await page.getByTestId('notes-toggle').first().click()
	await shut()
	await page.getByTestId('tag').first().click()
	await expect(pane).toBeVisible()

	// With Show Notes, a folder has no list, so no button for it.
	await page.getByTestId('folders-menu').click()
	await page.getByTestId('folders-show-notes').click()
	await page.keyboard.press('Escape')
	await page.getByTestId('root-folder').first().click()
	await expect(list).toHaveCount(0)
	await expect(page.getByTestId('notes-toggle')).toHaveCount(0)
	// All Notes shows the list, and its button, even after the list was hidden.
	await page.getByTestId('all-notes').click()
	await expect(pane).toBeVisible()
	await page.getByTestId('notes-toggle').first().click()
	await shut()
	await page.getByTestId('root-folder').first().click()
	await page.getByTestId('bookmarks').click()
	await expect(pane).toBeVisible()
	expect(errors).toEqual([])
})
