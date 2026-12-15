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

test('a version can be compared and restored, and Undo takes the restore back', async ({ page }) => {
	await start(page)
	const original = (await fileText(page, 'Welcome.md'))!
	await typeLine(page, ' Changed.')
	await expect.poll(() => fileText(page, 'Welcome.md')).toContain('Changed.')
	await sideTab(page, 'Edit History').click()
	// The first save kept the note as it was.
	await expect(page.getByTestId('version')).toHaveCount(1)
	await page.getByTestId('version').click()
	await expect(page.getByTestId('compare')).toContainText('+1 −1 lines since')
	await page.screenshot({ path: 'test-results/history-compare.png' })
	await page.getByTestId('version-restore').click()
	await expect.poll(() => fileText(page, 'Welcome.md')).toBe(original)
	await expect(editor(page)).not.toContainText('Changed.')
	await editor(page).click()
	await page.keyboard.press('ControlOrMeta+z')
	await expect.poll(() => fileText(page, 'Welcome.md')).toContain('Changed.')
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
