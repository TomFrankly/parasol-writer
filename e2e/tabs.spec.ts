import { expect, test, type Page } from '@playwright/test'

/** The text of a file in the browser's private storage, under the app's Notes folder. */
async function fileText(page: Page, name: string): Promise<string> {
	return page.evaluate(async (n) => {
		const dir = await (await navigator.storage.getDirectory()).getDirectoryHandle('Notes')
		for (let tries = 0; ; tries++) {
			try {
				return await (await (await dir.getFileHandle(n)).getFile()).text()
			} catch (e) {
				if (tries >= 5) throw e
				await new Promise((r) => setTimeout(r, 50))
			}
		}
	}, name)
}

/** Browser storage with two notes: Welcome and Second. */
async function start(page: Page) {
	const errors: string[] = []
	page.on('pageerror', (e) => errors.push(e.message))
	await page.goto('/')
	await page.getByTestId('welcome-private').click()
	await expect(page.locator('[data-testid="page"] .ProseMirror')).toBeVisible()
	await page.evaluate(async () => {
		const dir = await (await navigator.storage.getDirectory()).getDirectoryHandle('Notes')
		const w = await (await dir.getFileHandle('Second.md', { create: true })).createWritable()
		await w.write('The second note.\n')
		await w.close()
		// The window coming back reads the folder again.
		window.dispatchEvent(new Event('focus'))
	})
	await expect(row(page, 'Second')).toBeVisible()
	return errors
}
const row = (page: Page, title: string) => page.getByTestId('note').filter({ has: page.locator('.parasol-list-item-title', { hasText: title }) })
const tabs = (page: Page) => page.getByTestId('note-tabs-tabs').locator('.parasol-dtab')
const pages = (page: Page) => page.locator('[data-testid="page"] .ProseMirror')
const activePage = (page: Page) => page.locator('[data-dgroup][data-active] [data-testid="page"] .ProseMirror')
const selectedTitle = (page: Page) => page.locator('.parasol-list-row[data-selected] .parasol-list-item-title')
const mod = process.platform === 'darwin' ? 'Meta' : 'Control'

test('⌘-click opens a note in a second tab; a plain click replaces the open tab’s note', async ({ page }) => {
	const errors = await start(page)
	// One note: no tab bar.
	await expect(tabs(page)).toHaveCount(0)
	await row(page, 'Second').click({ modifiers: [mod] })
	await expect(tabs(page)).toHaveCount(2)
	await expect(tabs(page)).toHaveText(['Welcome', 'Second'])
	await expect(activePage(page)).toContainText('The second note.')
	// A plain click shows the note in the open tab.
	await page.getByTestId('new-note').click()
	await expect(tabs(page)).toHaveText(['Welcome', 'Untitled'])
	expect(errors).toEqual([])
})

test('Open in New Tab from a row’s menu', async ({ page }) => {
	await start(page)
	await row(page, 'Second').click({ button: 'right' })
	await page.getByTestId('note-menu-new-tab').click()
	await expect(tabs(page)).toHaveText(['Welcome', 'Second'])
})

test('switching tabs changes the editor, the list’s selection and the side pane', async ({ page }) => {
	const errors = await start(page)
	await row(page, 'Second').click({ modifiers: [mod] })
	await expect(selectedTitle(page)).toHaveText('Second')
	await expect(page.getByTestId('crumbs')).toContainText('Second')
	await page.getByTestId('side-tabs').getByRole('tab', { name: 'Note Info' }).click()
	await expect(page.getByTestId('side-info')).toContainText('Second')
	await tabs(page).filter({ hasText: 'Welcome' }).click()
	await expect(activePage(page)).toContainText('Your notes are plain Markdown files.')
	await expect(selectedTitle(page)).toHaveText('Welcome')
	await expect(page.getByTestId('crumbs')).toContainText('Welcome')
	await expect(page.getByTestId('side-info')).toContainText('Welcome')
	expect(errors).toEqual([])
})

test('a tab closes with its × and with ⌘W', async ({ page }) => {
	const errors = await start(page)
	await row(page, 'Second').click({ modifiers: [mod] })
	await expect(tabs(page)).toHaveCount(2)
	await tabs(page).filter({ hasText: 'Second' }).hover()
	await tabs(page).filter({ hasText: 'Second' }).locator('.parasol-dtab-close').click()
	// Back to one tab: no bar, and Welcome is the open note again.
	await expect(tabs(page)).toHaveCount(0)
	await expect(selectedTitle(page)).toHaveText('Welcome')
	await activePage(page).click()
	await page.keyboard.press(`${mod}+w`)
	// The last tab closed: the note area is empty and nothing is picked in the list.
	await expect(pages(page)).toHaveCount(0)
	await expect(page.getByTestId('page').getByText('No note selected')).toBeVisible()
	await expect(selectedTitle(page)).toHaveCount(0)
	// Picking a note opens it again.
	await row(page, 'Second').click()
	await expect(activePage(page)).toContainText('The second note.')
	expect(errors).toEqual([])
})

test('Split Right shows two editors with their own notes', async ({ page }) => {
	const errors = await start(page)
	await row(page, 'Second').click({ modifiers: [mod] })
	await tabs(page).filter({ hasText: 'Second' }).click({ button: 'right' })
	await page.getByRole('menuitem', { name: 'Split Right' }).click()
	await expect(page.locator('[data-dgroup]')).toHaveCount(2)
	await expect(pages(page)).toHaveCount(2)
	// The new pane on the right is the active one, with a copy of the tab. Show Welcome on the left.
	const [left, right] = [page.locator('[data-dgroup]').nth(0), page.locator('[data-dgroup]').nth(1)]
	await expect(right).toHaveAttribute('data-active', 'true')
	await left.locator('.parasol-dtab', { hasText: 'Welcome' }).click()
	await expect(left).toHaveAttribute('data-active', 'true')
	await expect(selectedTitle(page)).toHaveText('Welcome')
	await expect(left.locator('.ProseMirror')).toContainText('Your notes are plain Markdown files.')
	await expect(right.locator('.ProseMirror')).toContainText('The second note.')
	// Typing in the right one changes its note only.
	await right.locator('.ProseMirror').getByText('The second note.').click()
	await page.keyboard.press('End')
	await page.keyboard.type(' Right only.')
	await expect.poll(() => fileText(page, 'Second.md'), { timeout: 5000 }).toContain('Right only.')
	await expect(left.locator('.ProseMirror')).not.toContainText('Right only.')
	expect(await fileText(page, 'Welcome.md')).not.toContain('Right only.')
	expect(errors).toEqual([])
})

test('one note in two panes: typing in one shows in the other', async ({ page }) => {
	await start(page)
	await page.keyboard.press(`${mod}+k`)
	await page.keyboard.type('Split Right')
	await page.keyboard.press('Enter')
	await expect(pages(page)).toHaveCount(2)
	const [left, right] = [page.locator('[data-dgroup]').nth(0), page.locator('[data-dgroup]').nth(1)]
	await right.locator('.ProseMirror').getByText('Delete this note whenever you like.').click()
	await page.keyboard.press('End')
	await page.keyboard.type(' Both.')
	await expect(left.locator('.ProseMirror')).toContainText('Both.', { timeout: 5000 })
})

test('tabs and splits come back after a reload', async ({ page }) => {
	const errors = await start(page)
	await row(page, 'Second').click({ modifiers: [mod] })
	await tabs(page).filter({ hasText: 'Second' }).click({ button: 'right' })
	await page.getByRole('menuitem', { name: 'Split Down' }).click()
	await expect(page.locator('[data-dgroup]')).toHaveCount(2)
	await page.reload()
	await expect(page.locator('[data-dgroup]')).toHaveCount(2)
	await expect(page.locator('.parasol-dsplit[data-dir="column"]')).toBeVisible()
	await expect(page.locator('[data-dgroup]').nth(0).locator('.parasol-dtab')).toHaveText(['Welcome', 'Second'])
	await expect(page.locator('[data-dgroup]').nth(1).locator('.parasol-dtab')).toHaveText(['Second'])
	await expect(activePage(page)).toContainText('The second note.')
	await expect(selectedTitle(page)).toHaveText('Second')
	expect(errors).toEqual([])
})

test('a renamed note keeps its tab; a trashed one closes it', async ({ page }) => {
	await start(page)
	await row(page, 'Second').click({ modifiers: [mod] })
	const title = page.locator('[data-dgroup][data-active] [data-testid="page"] textarea').first()
	await title.fill('Renamed')
	await title.press('Enter')
	await expect(tabs(page)).toHaveText(['Welcome', 'Renamed'])
	await page.reload()
	await expect(tabs(page)).toHaveText(['Welcome', 'Renamed'])
	await page.keyboard.press(`${mod}+k`)
	await page.keyboard.type('Move Note to Trash')
	await page.keyboard.press('Enter')
	await expect(tabs(page)).toHaveCount(0)
	await expect(activePage(page)).toContainText('Your notes are plain Markdown files.')
})
