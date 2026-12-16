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

test('the title is bigger than a Heading 1 (32 over 30, as Notion’s)', async ({ page }) => {
	await start(page)
	const sizes = await page.evaluate(() => {
		const pm = document.querySelector('[data-testid="page"] .ProseMirror')!
		const h = document.createElement('h1')
		h.textContent = 'x'
		pm.prepend(h)
		const size = (e: Element) => parseFloat(getComputedStyle(e).fontSize)
		const out = [size(document.querySelector('[data-testid="page-title"]')!), size(h)]
		h.remove()
		return out
	})
	expect(sizes).toEqual([32, 30])
})

test('the note menu exports and prints the note; Print prints the page alone', async ({ page }) => {
	const { errors } = await start(page)
	await page.evaluate(() => {
		;(window as unknown as { printed: string[] }).printed = []
		window.print = () => {
			const host = document.querySelector('[data-print-host]')
			;(window as unknown as { printed: string[] }).printed.push(document.documentElement.classList.contains('parasol-print-page') && host?.closest('[data-testid="page"]') ? host.textContent ?? '' : 'wrong')
		}
	})
	await page.getByTestId('note-menu-button').click()
	await page.getByTestId('note-print').click()
	await expect.poll(() => page.evaluate(() => (window as unknown as { printed: string[] }).printed)).toEqual([expect.stringContaining('plain Markdown files')])
	await expect.poll(() => page.evaluate(() => (window as unknown as { printed: string[] }).printed[0])).toMatch(/words/)
	await page.getByTestId('note-menu-button').click()
	const [download] = await Promise.all([page.waitForEvent('download'), page.getByTestId('note-export').click()])
	expect(download.suggestedFilename()).toBe('Welcome.md')
	expect(errors).toEqual([])
})

test('Back and Forward go between the notes shown (⌘[ and ⌘])', async ({ page }) => {
	const { errors } = await start(page)
	await page.getByTestId('new-note').click()
	await expect(page.getByTestId('page-title')).toBeFocused()
	await page.keyboard.type('Second')
	await page.keyboard.press('Enter')
	await expect(row(page, 'Second')).toBeVisible()
	const title = page.getByTestId('page-title')
	await page.keyboard.press('ControlOrMeta+BracketLeft')
	await expect(title).toHaveValue('Welcome')
	await page.keyboard.press('ControlOrMeta+BracketRight')
	await expect(title).toHaveValue('Second')
	await row(page, 'Welcome').click()
	await expect(title).toHaveValue('Welcome')
	// A note picked after going back drops what was ahead.
	await page.keyboard.press('ControlOrMeta+BracketLeft')
	await expect(title).toHaveValue('Second')
	await page.keyboard.press('ControlOrMeta+BracketRight')
	await expect(title).toHaveValue('Welcome')
	expect(errors).toEqual([])
})

test('a folder’s search finds its subfolders’ notes when the list shows them', async ({ page }) => {
	const { errors } = await start(page)
	await page.evaluate(async () => {
		const root = await (await navigator.storage.getDirectory()).getDirectoryHandle('Notes')
		const sub = await root.getDirectoryHandle('Inner', { create: true })
		const w = await (await sub.getFileHandle('Deep.md', { create: true })).createWritable()
		await w.write('A zebra lives here.\n')
		await w.close()
		window.dispatchEvent(new Event('focus'))
	})
	await expect(page.getByTestId('folder').filter({ hasText: 'Inner' })).toBeVisible()
	const field = page.locator('input[aria-label="Search notes"]')
	await page.getByTestId('search-notes').click()
	await field.fill('zebra')
	await expect(page.getByTestId('note')).toHaveCount(0)
	await page.getByTestId('settings').click()
	await page.getByTestId('settings-subfolders').click()
	await page.keyboard.press('Escape')
	await expect(page.getByTestId('settings-subfolders')).toHaveCount(0)
	await expect(field).toHaveValue('zebra')
	await expect(page.getByTestId('note')).toHaveCount(1)
	await expect(row(page, 'Deep')).toBeVisible()
	expect(errors).toEqual([])
})

test('the text starts at Standard width (700), and a width picked later stays', async ({ page }) => {
	await start(page)
	await page.setViewportSize({ width: 1800, height: 900 })
	const width = () => page.locator('[data-testid="page"] .ProseMirror').evaluate((el) => Math.round(el.getBoundingClientRect().width))
	await expect.poll(width).toBe(700)
	await page.evaluate(() => {
		const s = JSON.parse(localStorage.getItem('parasol:writing')!)
		s.text.width = 560
		localStorage.setItem('parasol:writing', JSON.stringify(s))
	})
	await page.reload()
	await expect.poll(width).toBe(560)
})
