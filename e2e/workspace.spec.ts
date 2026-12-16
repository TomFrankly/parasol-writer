import { expect, test, type Page } from '@playwright/test'

async function start(page: Page) {
	const errors: string[] = []
	page.on('pageerror', (e) => errors.push(e.message))
	await page.goto('/')
	await page.getByTestId('welcome-private').click()
	await expect(page.getByTestId('note').first()).toBeVisible()
	return errors
}

test('browser storage starts with a welcome note and its tag', async ({ page }) => {
	const errors = await start(page)
	await expect(page.getByTestId('note')).toHaveCount(1)
	await expect(page.getByTestId('note')).toContainText('Welcome')
	await expect(page.getByTestId('tag')).toContainText(['welcome'])
	await page.screenshot({ path: 'test-results/workspace.png' })
	expect(errors).toEqual([])
})

test('new notes and folders, kept after a reload', async ({ page }) => {
	await start(page)
	await page.getByTestId('new-note').click()
	await expect(page.getByTestId('note')).toHaveCount(2)
	await expect(page.getByTestId('note').first()).toContainText('Untitled')
	await page.keyboard.press('Meta+Alt+Shift+N')
	const name = page.getByRole('textbox', { name: 'Folder name' })
	await name.fill('Drafts')
	await name.press('Enter')
	await expect(page.getByTestId('folder')).toContainText(['Drafts'])
	await page.reload()
	await expect(page.getByTestId('folder')).toContainText(['Drafts'])
	await expect(page.getByTestId('note')).toHaveCount(2)
})

test('a note dragged onto a folder moves there, and Undo brings it back', async ({ page }) => {
	await start(page)
	await page.keyboard.press('Meta+Alt+Shift+N')
	const name = page.getByRole('textbox', { name: 'Folder name' })
	await name.fill('Archive')
	await name.press('Enter')
	await page.getByTestId('root-folder').click()
	await page.getByTestId('note').first().dragTo(page.getByTestId('folder').filter({ hasText: 'Archive' }))
	await expect(page.getByTestId('note')).toHaveCount(0)
	await page.getByRole('button', { name: 'Undo' }).click()
	await expect(page.getByTestId('note')).toHaveCount(1)
})

test('Move to Trash, then Undo', async ({ page }) => {
	await start(page)
	await page.getByTestId('note').first().click({ button: 'right' })
	await page.getByTestId('note-menu-delete').click()
	await expect(page.getByTestId('note')).toHaveCount(0)
	await page.getByRole('button', { name: 'Undo' }).click()
	await expect(page.getByTestId('note')).toHaveCount(1)
})

test('folders nest at any depth and drag into each other', async ({ page }) => {
	await start(page)
	for (const n of ['A', 'B']) {
		await page.getByTestId('root-folder').click()
		await page.keyboard.press('Meta+Alt+Shift+N')
		const name = page.getByRole('textbox', { name: 'Folder name' })
		await name.fill(n)
		await name.press('Enter')
	}
	await page.getByTestId('folder').filter({ hasText: 'B' }).dragTo(page.getByTestId('folder').filter({ hasText: 'A' }))
	await expect(page.getByTestId('folder')).toContainText(['A', 'B'])
	// B is inside A now: picking A and making a folder puts C under A, beside B.
	await expect(page.locator('[data-tree-node$=":A/B"]')).toBeVisible()
})

// A folder's chevron shows in place of its icon on hover, centered where the icon's tile is.
test('a folder’s chevron sits centered on its icon', async ({ page }) => {
	await start(page)
	await page.evaluate(async () => {
		const dir = await (await navigator.storage.getDirectory()).getDirectoryHandle('Notes')
		await dir.getDirectoryHandle('Sub', { create: true })
		window.dispatchEvent(new Event('focus'))
	})
	await expect(page.locator('.parasol-sidebar-disclose').first()).toBeAttached()
	const [icon, chevron] = await page.evaluate(() => {
		const li = [...document.querySelectorAll('.parasol-sidebar-li')].find((l) => l.querySelector(':scope > .parasol-sidebar-disclose'))!
		const mid = (e: Element) => {
			const b = e.getBoundingClientRect()
			return [b.x + b.width / 2, b.y + b.height / 2]
		}
		return [mid(li.querySelector(':scope > .pw-row > .parasol-sidebar-icon')!), mid(li.querySelector(':scope > .parasol-sidebar-disclose svg')!)]
	})
	expect(Math.abs(icon[0] - chevron[0])).toBeLessThan(1)
	expect(Math.abs(icon[1] - chevron[1])).toBeLessThan(1)
})

test('a reload keeps the panes as they were left: the sidebar folded, the notes list and side pane shut', async ({ page }) => {
	await page.goto('/')
	await page.getByTestId('welcome-private').click()
	await expect(page.locator('[data-testid="page"] .ProseMirror')).toBeVisible()
	await page.locator('.parasol-sidebar-head .parasol-sidebar-toggle').first().click()
	await page.getByTestId('side-close').click()
	await page.keyboard.press('Meta+Alt+\\')
	await expect(page.locator('#pw-notes-pane')).toBeHidden()
	await page.reload()
	await expect(page.locator('[data-testid="page"] .ProseMirror')).toBeVisible()
	await expect(page.locator('nav.parasol-sidebar')).toHaveAttribute('data-mode', /rail|hidden/)
	await expect(page.getByTestId('side-close')).toHaveAccessibleName('Show Side Pane')
	await expect(page.locator('#pw-notes-pane')).toBeHidden()
})
