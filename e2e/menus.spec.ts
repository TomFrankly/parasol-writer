import { expect, test, type Locator, type Page } from '@playwright/test'

// Each menu has the same rows, in the same order, in every type of workspace (src/lib/menus).
// Where a type leaves a row out, the list here says so.

type Kind = 'markdown' | 'database' | 'blocks'
const KINDS: Kind[] = ['markdown', 'database', 'blocks']

async function start(page: Page, kind: Kind) {
	const errors: string[] = []
	page.on('pageerror', (e) => errors.push(e.message))
	await page.setViewportSize({ width: 1440, height: 900 })
	await page.goto('/')
	if (kind === 'markdown') await page.getByTestId('welcome-private').click()
	else {
		await page.getByTestId(`workspace-kind-${kind}`).click()
		await page.getByTestId('welcome-create').click()
	}
	await expect(page.locator('.ProseMirror').first()).toBeVisible()
	return { errors }
}
/** A menu's own rows, without the keys and values at their ends. */
const labels = (menu: Locator) =>
	menu.locator('[role="menuitem"], [role="menuitemcheckbox"]').evaluateAll((rows) =>
		rows.map((r) => {
			const copy = r.cloneNode(true) as HTMLElement
			copy.querySelectorAll('[data-slot$="-shortcut"], kbd, .ml-auto, svg').forEach((el) => el.remove())
			return copy.textContent!.trim()
		}),
	)
const without = (rows: string[], ...out: string[]) => rows.filter((r) => !out.includes(r))

for (const kind of KINDS) {
	test(`${kind}: a page's ⋯ menu`, async ({ page }) => {
		const { errors } = await start(page, kind)
		await page.getByTestId('page-more').click()
		const rows = await labels(page.getByTestId('page-more-menu'))
		const modes = rows.slice(rows.indexOf('Focus Mode'))
		const all = ['Focus Mode', 'Hemingway Mode', 'Paper Mode', 'CRT Mode', 'Plain Text Mode', 'Enter Full Screen', 'Teleprompter', 'Duplicate', 'Move to', 'Export as Markdown', 'Print…', 'Table of contents', 'Move to Trash']
		// Only a Markdown file has text to show as it is written. A Block Tree's page can go inside any other, so Move to… asks where.
		expect(modes).toEqual(kind === 'markdown' ? all : without(all, 'Plain Text Mode').map((r) => (kind === 'blocks' && r === 'Move to' ? 'Move to…' : r)))
		expect(errors).toEqual([])
	})

	test(`${kind}: Duplicate, Teleprompter and Print work from the ⋯ menu`, async ({ page }) => {
		const { errors } = await start(page, kind)
		await page.evaluate(() => {
			;(window as unknown as { printed: string[] }).printed = []
			window.print = () => (window as unknown as { printed: string[] }).printed.push(document.querySelector('[data-print-host]')?.textContent ?? 'nothing')
		})
		const title = page.locator('[data-dgroup][data-active]').getByTestId('page-title').or(page.getByTestId('page-title')).first()
		const was = await title.inputValue()
		const words = (await page.locator('.ProseMirror p').first().textContent())!.trim().slice(0, 20)
		const pick = async (id: string) => {
			await page.getByTestId('page-more').first().click()
			await page.getByTestId(id).click()
		}
		await pick('writing-teleprompter')
		await expect(page.locator('.parasol-teleprompter')).toContainText(words)
		await page.keyboard.press('Escape')
		await expect(page.locator('.parasol-teleprompter')).toHaveCount(0)
		await pick('more-print')
		await expect.poll(() => page.evaluate(() => (window as unknown as { printed: string[] }).printed)).toEqual([expect.stringContaining(words)])
		await pick('more-duplicate')
		// The copy opens, with the note's text. A file's copy needs a name of its own.
		if (kind === 'markdown') await expect(title).toHaveValue(`${was} copy`)
		await expect(page.locator('.ProseMirror').first()).toContainText(words)
		await expect.poll(async () => (await page.getByText(was, { exact: false }).count()) > 1).toBe(true)
		expect(errors).toEqual([])
	})

	test(`${kind}: a folder's or page's menu in the sidebar`, async ({ page }) => {
		const { errors } = await start(page, kind)
		const NOTE = ['Open', 'New Folder', 'Rename', 'Change Icon', 'Duplicate', 'Import Notes…', 'Export as Markdown', 'Move to Trash']
		if (kind === 'markdown') {
			await page.locator('[data-tree-node]:not([data-tree-node^="special:"])').first().click({ button: 'right' })
			// The folder that was opened isn't renamed, copied or trashed from here: it's closed.
			expect(await labels(page.getByTestId('folder-menu'))).toEqual([...without(NOTE, 'Rename', 'Duplicate', 'Move to Trash'), 'Close Folder'])
		} else {
			await page.getByTestId('page-row').first().click({ button: 'right' })
			expect(await labels(page.getByTestId('page-menu'))).toEqual(kind === 'database' ? NOTE : ['Open', 'Open in New Tab', 'Rename', 'Change Icon', 'Duplicate', 'Add to Favorites', 'Move to…', 'Export as Markdown', 'Move to Trash'])
		}
		expect(errors).toEqual([])
	})
}

// A Block Tree has no list of notes.
for (const kind of ['markdown', 'database'] as const)
	test(`${kind}: a note's menu in All Notes`, async ({ page }) => {
		const { errors } = await start(page, kind)
		await page.getByText('All Notes', { exact: true }).first().click()
		const row = kind === 'markdown' ? page.getByTestId('note').first() : page.getByTestId('notes-list').locator('[data-row-id]').first()
		await row.click({ button: 'right' })
		const menu = page.locator('[role="menu"]').first()
		await expect(menu).toBeVisible()
		const all = ['Open in New Tab', 'Bookmark', 'Rename', 'Duplicate', 'Move to', 'Move to Trash']
		// Notes from many folders are drawn read-only in a Notes workspace, so there is no name to edit in the row.
		// The view adds its own rows (Open, Copy, Hide) after them.
		expect(await labels(menu)).toEqual(kind === 'markdown' ? all : [...without(all, 'Rename'), 'Open', 'Copy', 'Hide'])
		const count = await page.getByText(/^Moved /).count()
		await menu.getByText('Move to Trash').click()
		await expect(page.getByText(/^Moved .* to the Trash$/)).toHaveCount(count + 1)
		expect(errors).toEqual([])
	})

test('database: a folder’s own list says Move to Trash too, once', async ({ page }) => {
	const { errors } = await start(page, 'database')
	await page.getByTestId('page-row').first().click()
	await page.getByTestId('notes-list').locator('[data-row-id]').first().click({ button: 'right' })
	const rows = await labels(page.locator('[role="menu"]').first())
	expect(rows).toEqual(expect.arrayContaining(['Open in New Tab', 'Bookmark', 'Move to', 'Rename', 'Duplicate']))
	expect(rows.filter((r) => /Delete|Trash/.test(r))).toEqual(['Move to Trash'])
	expect(new Set(rows).size).toBe(rows.length)
	expect(errors).toEqual([])
})
