import { expect, test, type Page } from '@playwright/test'

/** The text of a file in the browser's private storage, under the app's Notes folder. */
async function fileText(page: Page, name: string): Promise<string> {
	return page.evaluate(async (n) => {
		const dir = await (await navigator.storage.getDirectory()).getDirectoryHandle('Notes')
		// A file mid-write can't be read for a moment.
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
async function writeFile(page: Page, name: string, text: string) {
	await page.evaluate(
		async ([n, t]) => {
			const dir = await (await navigator.storage.getDirectory()).getDirectoryHandle('Notes')
			const w = await (await dir.getFileHandle(n, { create: true })).createWritable()
			await w.write(t)
			await w.close()
		},
		[name, text],
	)
}
async function start(page: Page) {
	const errors: string[] = []
	page.on('pageerror', (e) => errors.push(e.message))
	await page.goto('/')
	await page.getByTestId('welcome-private').click()
	await expect(page.locator('[data-testid="page"] .ProseMirror')).toBeVisible()
	return errors
}
const editor = (page: Page) => page.locator('[data-testid="page"] .ProseMirror')

test('typing saves the note, and only the edited line changes', async ({ page }) => {
	const errors = await start(page)
	const before = await fileText(page, 'Welcome.md')
	await editor(page).getByText('Delete this note whenever you like.').click()
	await page.keyboard.press('End')
	await page.keyboard.type(' Added.')
	await expect.poll(() => fileText(page, 'Welcome.md'), { timeout: 5000 }).toBe(before.replace('#welcome\n', '#welcome Added.\n'))
	await page.reload()
	await expect(editor(page)).toContainText('Added.')
	expect(errors).toEqual([])
})

test('⌘S saves at once', async ({ page }) => {
	await start(page)
	await editor(page).getByText('Delete this note').click()
	await page.keyboard.type('X')
	await page.keyboard.press('Meta+S')
	await expect.poll(() => fileText(page, 'Welcome.md')).toContain('X')
})

test('the title renames the file', async ({ page }) => {
	await start(page)
	const title = page.locator('[data-testid="page"] textarea').first()
	await title.fill('Hello there')
	await title.press('Enter')
	await expect(page.getByTestId('note')).toContainText(['Hello there'])
	await expect.poll(() => fileText(page, 'Hello there.md')).toContain('Your notes are plain Markdown files.')
})

test('Plain Text Mode edits the file as text', async ({ page }) => {
	await start(page)
	await page.keyboard.press('Meta+Alt+S')
	const source = page.getByTestId('plain-text').locator('.cm-content')
	await expect(source).toContainText('Your notes are plain Markdown files.')
	await source.click()
	await page.keyboard.press('Meta+ArrowDown')
	await page.keyboard.type('\n---\ntags: [x]\n')
	await page.keyboard.press('Meta+S')
	await expect.poll(() => fileText(page, 'Welcome.md')).toContain('tags: [x]')
	await page.keyboard.press('Meta+Alt+S')
	await expect(editor(page)).toBeVisible()
})

test('a change from another app shows in an unedited note', async ({ page }) => {
	await start(page)
	await writeFile(page, 'Welcome.md', '# Changed elsewhere\n\nNew text.\n')
	await expect(editor(page)).toContainText('New text.', { timeout: 6000 })
})

test('a change from another app under unsaved edits asks first', async ({ page }) => {
	await start(page)
	await editor(page).getByText('Delete this note').click()
	await page.keyboard.type('Mine ')
	await writeFile(page, 'Welcome.md', 'Theirs\n')
	await expect(page.getByTestId('conflict')).toBeVisible({ timeout: 6000 })
	await page.getByTestId('conflict-mine').click()
	await expect.poll(() => fileText(page, 'Welcome.md')).toContain('Mine ')
})
