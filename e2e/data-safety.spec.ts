import { expect, test, type Page } from '@playwright/test'

// What a person types is never lost: the cases the data-safety audit found.

const mod = process.platform === 'darwin' ? 'Meta' : 'Control'
async function fileText(page: Page, name: string): Promise<string | null> {
	return page.evaluate(async (n) => {
		const dir = await (await navigator.storage.getDirectory()).getDirectoryHandle('Notes')
		for (let tries = 0; ; tries++) {
			try {
				return await (await (await dir.getFileHandle(n)).getFile()).text()
			} catch (e) {
				if ((e as Error).name === 'NotFoundError') return null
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
async function removeFile(page: Page, name: string) {
	await page.evaluate(async (n) => {
		const dir = await (await navigator.storage.getDirectory()).getDirectoryHandle('Notes')
		await dir.removeEntry(n)
	}, name)
}
async function start(page: Page) {
	const errors: string[] = []
	page.on('pageerror', (e) => errors.push(e.message))
	await page.goto('/')
	await page.getByTestId('welcome-private').click()
	await expect(page.locator('[data-testid="page"] .ProseMirror')).toBeVisible()
	await writeFile(page, 'Second.md', 'The second note.\n')
	await page.evaluate(() => window.dispatchEvent(new Event('focus')))
	await expect(row(page, 'Second')).toBeVisible()
	return errors
}
const row = (page: Page, title: string) => page.getByTestId('note').filter({ has: page.locator('.parasol-list-item-title', { hasText: title }) })
const activePage = (page: Page) => page.locator('[data-dgroup][data-active] [data-testid="page"] .ProseMirror')

test('a change from another app under typing stays a conflict until picked, and Keep Mine keeps the typing', async ({ page }) => {
	const errors = await start(page)
	await activePage(page).getByText('Delete this note').click()
	await page.keyboard.type('Mine ')
	await writeFile(page, 'Welcome.md', 'Theirs\n')
	await expect(page.getByTestId('conflict')).toBeVisible({ timeout: 6000 })
	// Several looks at the disk later, it's still asking, and the typing is still there.
	await page.waitForTimeout(5000)
	await expect(page.getByTestId('conflict')).toBeVisible()
	await expect(activePage(page)).toContainText('Mine ')
	expect(await fileText(page, 'Welcome.md')).toBe('Theirs\n')
	await page.getByTestId('conflict-mine').click()
	await expect.poll(() => fileText(page, 'Welcome.md')).toContain('Mine ')
	expect(errors).toEqual([])
})

test('leaving a note in a conflict keeps its typing in a copy beside it', async ({ page }) => {
	await start(page)
	await activePage(page).getByText('Delete this note').click()
	await page.keyboard.type('Mine ')
	await writeFile(page, 'Welcome.md', 'Theirs\n')
	await expect(page.getByTestId('conflict')).toBeVisible({ timeout: 6000 })
	await row(page, 'Second').click()
	await expect(activePage(page)).toContainText('The second note.')
	await expect.poll(() => fileText(page, 'Welcome (unsaved changes).md')).toContain('Mine ')
	expect(await fileText(page, 'Welcome.md')).toBe('Theirs\n')
})

test('a note left and opened again at once shows the typing, and typing on keeps both', async ({ page }) => {
	await start(page)
	await row(page, 'Second').click()
	await expect(activePage(page)).toContainText('The second note.')
	await activePage(page).getByText('The second note.').click()
	await page.keyboard.press('End')
	await page.keyboard.type(' typed1')
	// Away and straight back, in the same pane, while the save is still going.
	await row(page, 'Welcome').click()
	await row(page, 'Second').click()
	await expect(activePage(page)).toContainText('typed1')
	await activePage(page).getByText('typed1').click()
	await page.keyboard.press('End')
	await page.keyboard.type(' typed2')
	await page.waitForTimeout(3000)
	await expect(activePage(page)).toContainText('typed1 typed2')
	await expect.poll(() => fileText(page, 'Second.md')).toContain('typed1 typed2')
})

test('a note moved away by another app under typing keeps the typing in a copy', async ({ page }) => {
	await start(page)
	await activePage(page).getByText('Delete this note').click()
	await page.keyboard.type('Unsaved words ')
	const was = (await fileText(page, 'Welcome.md'))!
	await writeFile(page, 'Welcome renamed.md', was)
	await removeFile(page, 'Welcome.md')
	await expect.poll(() => fileText(page, 'Welcome (unsaved changes).md'), { timeout: 8000 }).toContain('Unsaved words ')
})

test('the same note in two panes: typing in one, then the other, keeps both', async ({ page }) => {
	await start(page)
	await page.keyboard.press(`${mod}+k`)
	await page.keyboard.type('Split Right')
	await page.keyboard.press('Enter')
	const panes = page.locator('[data-dgroup] [data-testid="page"] .ProseMirror')
	await expect(panes).toHaveCount(2)
	await panes.nth(0).getByText('Delete this note whenever you like.').click()
	await page.keyboard.press('End')
	await page.keyboard.type(' AAA')
	await panes.nth(1).getByText(/Delete this note whenever you like\./).click()
	await page.keyboard.press(`${mod}+ArrowUp`)
	await page.keyboard.type('BBB ')
	await page.waitForTimeout(2500)
	await expect(panes.nth(0)).toContainText('AAA')
	await expect(panes.nth(0)).toContainText('BBB')
	await expect.poll(() => fileText(page, 'Welcome.md')).toMatch(/BBB[\s\S]*AAA/)
})
