import { expect, test, type Page } from '@playwright/test'

// Renaming a note updates the links to it in other notes, as Obsidian does, and Undo puts them back.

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
const row = (page: Page, title: string) => page.getByTestId('note').filter({ has: page.locator('.parasol-list-item-title', { hasText: title }) })
const activePage = (page: Page) => page.locator('[data-dgroup][data-active] [data-testid="page"] .ProseMirror')

test('renaming a note updates links to it, and the open note that has them shows them', async ({ page }) => {
	const errors: string[] = []
	page.on('pageerror', (e) => errors.push(e.message))
	await page.setViewportSize({ width: 1440, height: 900 })
	await page.goto('/')
	await page.getByTestId('welcome-private').click()
	await expect(activePage(page)).toBeVisible()
	await writeFile(page, 'Plan.md', 'The plan.\n')
	await writeFile(page, 'Links.md', 'Read [[Plan#Goals|the goals]] and [[Plan]].\n')
	await page.evaluate(() => window.dispatchEvent(new Event('focus')))
	await row(page, 'Links').click()
	await expect(activePage(page)).toContainText('Plan › Goals')

	await row(page, 'Plan').click({ button: 'right' })
	await page.getByTestId('note-menu-rename').click()
	await page.getByTestId('note-rename').fill('Roadmap')
	await page.keyboard.press('Enter')
	await expect(row(page, 'Roadmap')).toBeVisible()
	await expect.poll(() => fileText(page, 'Links.md')).toBe('Read [[Roadmap#Goals|the goals]] and [[Roadmap]].\n')
	await expect(page.getByText('Updated links in 1 note').first()).toBeVisible()

	// The open note shows the new text, and saving it later keeps it.
	await row(page, 'Links').click()
	await expect(activePage(page)).toContainText('Roadmap › Goals')
	// At the start of the line: the middle is a link, which opens its note.
	await activePage(page).getByText('Read').click({ position: { x: 2, y: 8 } })
	await page.keyboard.press('Home')
	await page.keyboard.type('Now: ')
	await expect.poll(() => fileText(page, 'Links.md')).toBe('Now: Read [[Roadmap#Goals|the goals]] and [[Roadmap]].\n')
	expect(errors).toEqual([])
})

test('Undo on the toast puts the note’s name and the links back', async ({ page }) => {
	await page.setViewportSize({ width: 1440, height: 900 })
	await page.goto('/')
	await page.getByTestId('welcome-private').click()
	await expect(activePage(page)).toBeVisible()
	await writeFile(page, 'Plan.md', 'The plan.\n')
	await writeFile(page, 'Links.md', 'Read [[Plan]].\n')
	await page.evaluate(() => window.dispatchEvent(new Event('focus')))
	await row(page, 'Plan').click({ button: 'right' })
	await page.getByTestId('note-menu-rename').click()
	await page.getByTestId('note-rename').fill('Roadmap')
	await page.keyboard.press('Enter')
	await expect.poll(() => fileText(page, 'Links.md')).toBe('Read [[Roadmap]].\n')
	await page.getByRole('button', { name: 'Undo' }).last().click()
	await expect.poll(() => fileText(page, 'Links.md')).toBe('Read [[Plan]].\n')
	await expect.poll(() => fileText(page, 'Plan.md')).toBe('The plan.\n')
})
