import { expect, test, type Page } from '@playwright/test'

// Created: a note's front matter `created:` (or `date:`), else when Writer first saw it, kept in
// the folder's .parasol/created.json (the browser's file API has no creation time).
async function start(page: Page) {
	const errors: string[] = []
	page.on('pageerror', (e) => errors.push(e.message))
	await page.setViewportSize({ width: 1440, height: 900 })
	await page.goto('/')
	await page.getByTestId('welcome-private').click()
	await expect(page.locator('[data-testid="page"] .ProseMirror')).toBeVisible()
	return { errors }
}
/** The Created index of the notes in the browser (path → ms). */
async function index(page: Page): Promise<Record<string, number>> {
	return page.evaluate(async () => {
		const dir = await (await (await navigator.storage.getDirectory()).getDirectoryHandle('Notes')).getDirectoryHandle('.parasol')
		for (let tries = 0; ; tries++) {
			try {
				return JSON.parse(await (await (await dir.getFileHandle('created.json')).getFile()).text()) as Record<string, number>
			} catch (e) {
				if (tries >= 10) throw e
				await new Promise((r) => setTimeout(r, 50))
			}
		}
	})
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
async function showCreated(page: Page) {
	await page.getByTestId('view-options').click()
	await expect(page.getByTestId('view-options-panel')).toBeVisible()
	await page.waitForTimeout(300) // past its opening motion
	await page.getByTestId('view-layout').getByRole('radio', { name: 'Table' }).click()
	await page.getByTestId('view-column-created').click()
	await page.keyboard.press('Escape')
	// Wide enough for Created beside Modified.
	await page.getByRole('separator', { name: 'Notes width' }).focus()
	await page.keyboard.press('End')
}
const createdOf = (page: Page, title: string) => page.getByTestId('note-row').filter({ has: page.getByText(title, { exact: true }) }).getByTestId('note-created')

test('a new note has a Created date, in the Table and in Note Info', async ({ page }) => {
	const { errors } = await start(page)
	const before = Date.now()
	await page.getByTestId('new-note').click()
	await expect(page.getByTestId('crumbs')).toContainText('Untitled')
	await expect.poll(async () => (await index(page))['Untitled.md'] ?? 0).toBeGreaterThanOrEqual(before - 1000)
	// The note that was already there is put down at first sight.
	expect((await index(page))['Welcome.md']).toBeGreaterThan(0)
	await showCreated(page)
	const table = page.getByTestId('notes-table')
	await expect(table.getByRole('columnheader')).toHaveText(['Title', 'Modified', 'Created', 'Tags'])
	await expect(createdOf(page, 'Untitled')).toHaveText(/\d:\d\d [AP]M/)
	await page.screenshot({ path: process.env.PW_SHOTS ? `${process.env.PW_SHOTS}/fix-created-table.png` : test.info().outputPath('created.png') })
	// Note Info lists it.
	await page.getByTestId('side-tabs').getByRole('tab', { name: 'Note Info' }).click()
	await expect(page.getByTestId('note-info')).toContainText('Created')
	// A Created sort, from its header.
	await table.getByRole('columnheader', { name: 'Created' }).getByRole('button').click()
	await expect(page.getByTestId('sort-notes')).toContainText('1')
	await page.getByTestId('sort-notes').click()
	await expect(page.getByTestId('sort-field')).toContainText('Created')
	await page.keyboard.press('Escape')
	expect(errors).toEqual([])
})

test('Created is read from the front matter', async ({ page }) => {
	const { errors } = await start(page)
	await writeFile(page, 'Dated.md', '---\ncreated: 2024-03-05\n---\nA note from a year ago.\n')
	await writeFile(page, 'Old.md', '---\ndate: "2023-11-20 09:15"\n---\nFrom another app.\n')
	await page.reload()
	await showCreated(page)
	await expect(createdOf(page, 'Dated')).toHaveText('Mar 5, 2024')
	await expect(createdOf(page, 'Old')).toHaveText('Nov 20, 2023')
	// The note itself is never written to.
	expect(await page.evaluate(async () => (await (await (await (await navigator.storage.getDirectory()).getDirectoryHandle('Notes')).getFileHandle('Dated.md')).getFile()).text())).toBe('---\ncreated: 2024-03-05\n---\nA note from a year ago.\n')
	expect(errors).toEqual([])
})

test('Created survives a rename, and the trash isn’t indexed', async ({ page }) => {
	const { errors } = await start(page)
	await page.getByTestId('new-note').click()
	await expect(page.getByTestId('crumbs')).toContainText('Untitled')
	await expect.poll(async () => (await index(page))['Untitled.md'] ?? 0).toBeGreaterThan(0)
	const born = (await index(page))['Untitled.md']
	await page.waitForTimeout(50)
	const title = page.locator('[data-testid="page"] textarea').first()
	await title.fill('Renamed')
	await title.press('Enter')
	await expect(page.getByTestId('crumbs')).toContainText('Renamed')
	await expect.poll(async () => (await index(page))['Renamed.md']).toBe(born)
	expect((await index(page))['Untitled.md']).toBeUndefined()
	// Still there after a reload.
	await page.reload()
	await expect.poll(async () => (await index(page))['Renamed.md']).toBe(born)
	// Trashed: out of the index (it travels with the trashing).
	await page.getByTestId('note').filter({ hasText: 'Renamed' }).click({ button: 'right' })
	await page.getByTestId('note-menu-delete').click()
	await expect(page.getByTestId('note').filter({ hasText: 'Renamed' })).toHaveCount(0)
	await expect.poll(async () => Object.keys(await index(page))).toEqual(['Welcome.md'])
	expect(errors).toEqual([])
})
