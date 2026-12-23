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
const titles = (page: Page) => page.getByTestId('note').locator('.parasol-list-item-title').allInnerTexts()

test('the palette’s note search previews the highlighted note', async ({ page }) => {
	const { errors } = await start(page)
	await page.keyboard.press('ControlOrMeta+p')
	const palette = page.locator('.parasol-palette')
	await page.waitForTimeout(600) // past its opening motion
	const width = (await palette.boundingBox())!.width
	await page.keyboard.type('drag')
	const preview = page.locator('.parasol-palette-preview')
	await expect(preview).toContainText('Welcome')
	await expect(preview).toContainText('Drag a note onto one to move its file')
	expect((await palette.boundingBox())!.width).toBe(width)
	expect(errors).toEqual([])
})

test('a note row’s ⋯ opens its menu', async ({ page }) => {
	await start(page)
	await page.getByTestId('note').first().hover()
	await page.locator('.parasol-list-row-action[data-action="menu"]').first().click()
	await expect(page.getByTestId('note-menu')).toBeVisible()
	await expect(page.getByTestId('note-menu-delete')).toBeVisible()
})

test('a folder searches its notes’ text', async ({ page }) => {
	await start(page)
	await page.getByTestId('new-note').click()
	await page.waitForTimeout(500)
	await page.getByTestId('search-notes').click()
	await page.keyboard.type('plain markdown')
	await expect.poll(() => titles(page)).toEqual(['Welcome'])
	await page.keyboard.type(' zzz')
	await expect(page.getByText('No matches')).toBeVisible()
})

test('a folder keeps its own sort', async ({ page }) => {
	const { errors } = await start(page)
	await page.getByTestId('new-note').click()
	await page.waitForTimeout(800)
	await expect.poll(() => titles(page)).toEqual(['Untitled', 'Welcome'])
	await page.getByTestId('sort-notes').click()
	await page.getByTestId('sort-field').click()
	await page.getByText('Title', { exact: true }).last().click()
	await page.getByTestId('sort-dir').click()
	await page.getByText('A → Z', { exact: true }).last().click()
	await page.keyboard.press('Escape')
	await expect.poll(() => titles(page)).toEqual(['Untitled', 'Welcome'])
	await page.getByTestId('sort-notes').click()
	await page.getByTestId('sort-dir').click()
	await page.getByText('Z → A', { exact: true }).last().click()
	await page.keyboard.press('Escape')
	await expect.poll(() => titles(page)).toEqual(['Welcome', 'Untitled'])
	await page.reload()
	await expect.poll(() => titles(page)).toEqual(['Welcome', 'Untitled'])
	expect(errors).toEqual([])
})

test('dragging a note in a sorted folder asks to remove the sort, then puts it there (Manual)', async ({ page }) => {
	const { errors } = await start(page)
	for (let i = 0; i < 2; i++) {
		await page.getByTestId('new-note').click()
		await page.waitForTimeout(400)
	}
	await expect.poll(() => titles(page)).toEqual(['Untitled 2', 'Untitled', 'Welcome'])
	// Welcome onto the top half of Note 2.
	const top = (await page.getByTestId('note').first().boundingBox())!
	const sort = page.getByTestId('sort-notes')
	await expect(sort).toContainText('1') // newest first: one sort, so the badge shows
	const drag = () => page.getByTestId('note').filter({ hasText: 'Welcome' }).dragTo(page.getByTestId('note').first(), { targetPosition: { x: top.width / 2, y: 4 } })
	// Cancel keeps the sort and the order.
	await drag()
	await expect(page.getByTestId('unsort-confirm')).toContainText('sorted by Modified')
	await page.getByRole('button', { name: 'Cancel' }).click()
	await expect.poll(() => titles(page)).toEqual(['Untitled 2', 'Untitled', 'Welcome'])
	await drag()
	await page.getByTestId('unsort-confirm-go').click()
	await expect.poll(() => titles(page)).toEqual(['Welcome', 'Untitled 2', 'Untitled'])
	await expect(sort).not.toContainText('1') // Manual: no sorts, no badge
	// Then down to the end.
	const last = (await page.getByTestId('note').last().boundingBox())!
	await page.getByTestId('note').first().dragTo(page.getByTestId('note').last(), { targetPosition: { x: last.width / 2, y: last.height - 4 } })
	await expect.poll(() => titles(page)).toEqual(['Untitled 2', 'Untitled', 'Welcome'])
	// Kept across a reload.
	await page.getByTestId('note').filter({ hasText: 'Untitled 2' }).dragTo(page.getByTestId('note').last(), { targetPosition: { x: last.width / 2, y: last.height - 4 } })
	await expect.poll(() => titles(page)).toEqual(['Untitled', 'Welcome', 'Untitled 2'])
	await page.reload()
	await expect.poll(() => titles(page)).toEqual(['Untitled', 'Welcome', 'Untitled 2'])
	expect(errors).toEqual([])
})

test('another folder in the list leaves the open note open', async ({ page }) => {
	const { errors } = await start(page)
	await page.getByTestId('new-note').click()
	await expect(page.getByTestId('crumbs')).toContainText('Untitled')
	await page.getByTestId('bookmarks').click()
	await expect(page.getByTestId('note')).toHaveCount(0)
	await expect(page.getByTestId('crumbs')).toContainText('Untitled')
	await page.getByTestId('all-notes').click()
	await expect(page.getByTestId('note')).toHaveCount(2)
	await expect(page.getByTestId('crumbs')).toContainText('Untitled')
	await expect(page.locator('[data-testid="note"][aria-selected="true"], [aria-selected="true"] [data-testid="note"]')).toContainText('Untitled')
	expect(errors).toEqual([])
})

test('a sidebar section folds away from its heading, and stays folded', async ({ page }) => {
	await page.goto('/')
	await page.getByTestId('welcome-private').click()
	const folders = page.getByTestId('sidebar-fold').filter({ hasText: 'Folders' })
	await expect(folders).toHaveAttribute('aria-expanded', 'true')
	await expect(page.getByText('Open Folder…')).toBeVisible()
	await folders.click()
	await expect(folders).toHaveAttribute('aria-expanded', 'false')
	await expect(page.getByText('Open Folder…')).toHaveCount(0)
	await page.reload()
	await expect(page.getByTestId('sidebar-fold').filter({ hasText: 'Folders' })).toHaveAttribute('aria-expanded', 'false')
})

// The command bar (Raycast's): Suggested leads with Search Notes; a search puts the commands
// before the themes that match as well; Go to Tab… previews the open tabs and switches to one.
test('the command bar: Suggested, commands before themes, Go to Tab', async ({ page }) => {
	const { errors } = await start(page)
	const options = page.locator('.parasol-palette [role="option"]')
	await page.keyboard.press('ControlOrMeta+k')
	await expect(page.locator('.parasol-palette-group').first()).toHaveText('Suggested')
	await expect(options.first()).toContainText('Search Notes')
	// "sea": Search Notes first, before any theme.
	await page.keyboard.type('sea')
	await expect(options.first()).toContainText('Search Notes')
	await page.keyboard.press('Escape')
	await page.keyboard.press('Escape')
	await expect(page.locator('.parasol-palette')).toHaveCount(0)
	// A second note, in a second tab.
	await page.evaluate(async () => {
		const dir = await (await navigator.storage.getDirectory()).getDirectoryHandle('Notes')
		const w = await (await dir.getFileHandle('Second.md', { create: true })).createWritable()
		await w.write('The second note.\n')
		await w.close()
		window.dispatchEvent(new Event('focus'))
	})
	await page.getByTestId('note').filter({ hasText: 'Second' }).click({ modifiers: ['ControlOrMeta'] })
	await expect(page.getByTestId('note-tabs-tabs').locator('.parasol-dtab')).toHaveCount(2)
	const active = page.getByTestId('note-tabs-tabs').locator('.parasol-dtab[data-state="on"]')
	const before = await active.innerText()
	await page.keyboard.press('ControlOrMeta+k')
	await page.keyboard.type('go to tab')
	await page.keyboard.press('Enter')
	await expect(options).toHaveCount(2)
	await expect(page.locator('.parasol-palette-preview')).toBeVisible()
	await page.keyboard.press('ArrowDown')
	await page.keyboard.press('Enter')
	await expect(page.locator('.parasol-palette')).toHaveCount(0)
	await expect(active).not.toHaveText(before)
	// Next Tab's key goes back round.
	await page.keyboard.press('ControlOrMeta+Alt+ArrowRight')
	await expect(active).toHaveText(before)
	expect(errors).toEqual([])
})
