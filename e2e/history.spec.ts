import { expect, test, type Page } from '@playwright/test'

async function fileText(page: Page, path: string): Promise<string | null> {
	return page.evaluate(async (p) => {
		let dir = await (await navigator.storage.getDirectory()).getDirectoryHandle('Notes')
		const parts = p.split('/')
		try {
			for (const d of parts.slice(0, -1)) dir = await dir.getDirectoryHandle(d)
			for (let tries = 0; ; tries++) {
				try {
					return await (await (await dir.getFileHandle(parts.at(-1)!)).getFile()).text()
				} catch (e) {
					if ((e as Error).name === 'NotFoundError' || tries >= 5) throw e
					await new Promise((r) => setTimeout(r, 50))
				}
			}
		} catch {
			return null
		}
	}, path)
}
async function start(page: Page) {
	const errors: string[] = []
	page.on('pageerror', (e) => errors.push(e.message))
	await page.goto('/')
	await page.getByTestId('welcome-private').click()
	await expect(editor(page)).toBeVisible()
	return errors
}
const editor = (page: Page) => page.locator('[data-testid="page"] .ProseMirror')
const sideTab = (page: Page, name: string) => page.getByTestId('side-tabs').getByRole('tab', { name })
async function typeLine(page: Page, text: string) {
	await editor(page).getByText('Delete this note whenever you like.').click()
	await page.keyboard.press('End')
	await page.keyboard.type(text)
}

test('⌘Z outside the page undoes file actions and typing, newest first', async ({ page }) => {
	const errors = await start(page)
	const original = (await fileText(page, 'Welcome.md'))!
	await typeLine(page, ' Added.')
	await expect.poll(() => fileText(page, 'Welcome.md')).toContain('Added.')
	await page.getByTestId('note').first().click({ button: 'right' })
	await page.getByTestId('note-menu-delete').click()
	await expect(page.getByTestId('note')).toHaveCount(0)
	// Focus on the page body: the undo router sends ⌘Z to the app's history.
	await page.locator('body').click({ position: { x: 5, y: 5 } })
	await page.keyboard.press('Meta+Z')
	await expect(page.getByTestId('note')).toHaveCount(1)
	await page.locator('body').click({ position: { x: 5, y: 5 } })
	await page.keyboard.press('Meta+Z')
	await expect.poll(() => fileText(page, 'Welcome.md')).toBe(original)
	await expect(editor(page)).not.toContainText('Added.')
	await page.keyboard.press('Meta+Shift+Z')
	await expect.poll(() => fileText(page, 'Welcome.md')).toContain('Added.')
	expect(errors).toEqual([])
})

test('⌘Z in the page undoes typing, then the file action before it', async ({ page }) => {
	await start(page)
	await page.getByTestId('new-note').click()
	await expect(page.getByTestId('note')).toHaveCount(2)
	await page.getByTestId('note').filter({ hasText: 'Welcome' }).click()
	await typeLine(page, ' Z')
	await expect.poll(() => fileText(page, 'Welcome.md')).toContain(' Z')
	await page.keyboard.press('Meta+Z')
	await expect(editor(page)).not.toContainText('like. Z')
	await expect.poll(() => fileText(page, 'Welcome.md')).not.toContain(' Z')
	// Nothing left to undo in the page: the next ⌘Z takes back New Note.
	await page.keyboard.press('Meta+Z')
	await expect(page.getByTestId('note')).toHaveCount(1)
})

test('⌘Z right after moving blocks undoes the move, not the title typed before them', async ({ page }) => {
	const errors = await start(page)
	await page.getByTestId('new-note').click()
	const title = page.getByTestId('page-title')
	await expect(title).toBeFocused()
	await page.keyboard.type('Plans')
	await page.keyboard.press('Enter')
	await expect(editor(page)).toBeFocused()
	// Quick enough that none of it is saved when ⌘Z comes.
	for (const word of ['one', 'two', 'three', 'four', 'five']) {
		await page.keyboard.type(word)
		if (word !== 'five') await page.keyboard.press('Enter')
	}
	const blocks = editor(page).locator('> p')
	await editor(page).getByText('three').click()
	for (const key of ['Escape', 'Shift+ArrowUp', 'Meta+Shift+ArrowDown']) await page.keyboard.press(key)
	await expect(blocks).toHaveText(['one', 'four', 'two', 'three', 'five'])
	await page.keyboard.press('Meta+Z')
	await expect(blocks).toHaveText(['one', 'two', 'three', 'four', 'five'])
	await expect(title).toHaveValue('Plans')
	await expect.poll(() => fileText(page, 'Plans.md')).toContain('five')
	expect(errors).toEqual([])
})

test('Edit History lists what was done and goes back to the start', async ({ page }) => {
	await start(page)
	await page.getByTestId('new-note').click()
	await page.getByTestId('note').filter({ hasText: 'Welcome' }).click()
	await typeLine(page, ' More.')
	await expect.poll(() => fileText(page, 'Welcome.md')).toContain('More.')
	await sideTab(page, 'Edit History').click()
	const list = page.getByTestId('history-list')
	await expect(list.getByRole('button')).toHaveText([/Edited Welcome/, /New Note/, /Start/])
	await list.getByRole('button', { name: 'Start' }).click()
	await expect(page.getByTestId('note')).toHaveCount(1)
	await expect.poll(() => fileText(page, 'Welcome.md')).not.toContain('More.')
	await page.screenshot({ path: 'test-results/history.png' })
})

test('a version compares side by side, and restoring it keeps the text it replaced as a snapshot', async ({ page }) => {
	await start(page)
	const original = (await fileText(page, 'Welcome.md'))!
	await typeLine(page, ' Changed.')
	await expect.poll(() => fileText(page, 'Welcome.md')).toContain('Changed.')
	await sideTab(page, 'Edit History').click()
	// The first save kept the note as it was.
	await expect(page.getByTestId('version')).toHaveCount(1)
	await page.getByTestId('version').click()
	const compare = page.getByTestId('compare')
	await expect(compare).toBeVisible()
	await expect(page.locator('[data-testid="page"]:visible')).toHaveCount(0)
	await expect(page.getByTestId('compare-counts')).toHaveText('+1 −1 lines')
	// The changed line, side by side: the new words marked on the right.
	await expect(compare.getByTestId('compare-added').locator('mark')).toContainText('Changed.')
	await page.screenshot({ path: 'test-results/history-compare.png' })
	await page.getByTestId('compare-restore').click()
	await expect(compare).toHaveCount(0)
	await expect.poll(() => fileText(page, 'Welcome.md')).toBe(original)
	await expect(editor(page)).not.toContainText('Changed.')
	// The text it replaced is a snapshot now, named for the version restored.
	const snap = page.getByTestId('version').filter({ hasText: 'Before restoring' })
	await expect(snap).toHaveCount(1)
	await snap.click()
	await expect(page.getByTestId('compare-version')).toContainText('Before restoring')
	await expect(compare.getByTestId('compare-removed').first()).toContainText('Changed.')
	await page.keyboard.press('Escape')
	await expect(compare).toHaveCount(0)
	await editor(page).click()
	await page.keyboard.press('ControlOrMeta+z')
	await expect.poll(() => fileText(page, 'Welcome.md')).toContain('Changed.')
})

test('Preview shows either side in the editor under its bar, and a split beside Compare keeps it open', async ({ page }) => {
	const errors = await start(page)
	await typeLine(page, ' Changed.')
	await expect.poll(() => fileText(page, 'Welcome.md')).toContain('Changed.')
	await sideTab(page, 'Edit History').click()
	await page.getByTestId('version').click()
	const compare = page.getByTestId('compare')
	await expect(compare).toHaveAttribute('data-mode', 'diff')
	// The version in the editor, read only, under the version's (red) bar alone.
	await page.getByTestId('compare-preview-old').click()
	await expect(compare).toHaveAttribute('data-mode', 'old')
	const preview = page.getByTestId('version-preview')
	await expect(preview.locator('.ProseMirror')).toContainText('Delete this note whenever you like.')
	await expect(preview.locator('.ProseMirror')).not.toContainText('Changed.')
	await expect(preview.locator('.ProseMirror')).toHaveAttribute('contenteditable', 'false')
	await expect(page.getByTestId('compare-counts')).toHaveCount(0)
	await expect(page.getByTestId('compare-restore')).toBeVisible()
	await page.screenshot({ path: 'test-results/history-preview-old.png' })
	await page.getByTestId('compare-diff').click()
	await expect(compare).toHaveAttribute('data-mode', 'diff')
	// The current version: the note's own editor, under the green bar.
	await page.getByTestId('compare-preview-now').click()
	await expect(compare).toHaveAttribute('data-mode', 'now')
	await expect(preview).toHaveCount(0)
	await expect(editor(page)).toContainText('Changed.')
	await expect(page.getByTestId('compare-version')).toHaveCount(0)
	await page.getByTestId('compare-diff').click()
	// Split Right: the new pane is the active one, and Compare stays in its own.
	await page.keyboard.press('ControlOrMeta+k')
	await page.keyboard.type('Split Right')
	await page.keyboard.press('Enter')
	await expect(page.locator('[data-dgroup]')).toHaveCount(2)
	await expect(page.locator('[data-dgroup]').nth(0).getByTestId('compare')).toBeVisible()
	await expect(page.locator('[data-dgroup]').nth(1).getByTestId('compare')).toHaveCount(0)
	expect(errors).toEqual([])
})

test('Save Snapshot keeps the note as it is now, with a name', async ({ page }) => {
	await start(page)
	await sideTab(page, 'Edit History').click()
	await page.getByTestId('snapshot-save').click()
	await page.getByTestId('snapshot-name').fill('First draft')
	await page.getByTestId('snapshot-go').click()
	await expect(page.getByTestId('version').filter({ hasText: 'First draft' })).toHaveCount(1)
	await typeLine(page, ' Later.')
	await expect.poll(() => fileText(page, 'Welcome.md')).toContain('Later.')
	await page.getByTestId('version').filter({ hasText: 'First draft' }).click()
	await expect(page.getByTestId('compare-version')).toContainText('First draft')
	await expect(page.getByTestId('compare-added').locator('mark')).toContainText('Later.')
	// The snapshot survives a reload, named.
	await page.reload()
	await expect(editor(page)).toBeVisible()
	await sideTab(page, 'Edit History').click()
	await expect(page.getByTestId('version').filter({ hasText: 'First draft' })).toHaveCount(1)
})

test('a note’s versions move with it when it’s renamed', async ({ page }) => {
	await start(page)
	await typeLine(page, ' Moved.')
	await expect.poll(() => fileText(page, 'Welcome.md')).toContain('Moved.')
	const title = page.locator('[data-testid="page"] textarea').first()
	await title.fill('Hello')
	await title.press('Enter')
	await expect(page.getByTestId('note').first()).toContainText('Hello')
	await sideTab(page, 'Edit History').click()
	await expect(page.getByTestId('version')).toHaveCount(1)
})
