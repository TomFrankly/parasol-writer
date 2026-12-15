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
const titles = (page: Page) => page.getByTestId('note').allInnerTexts().then((x) => x.map((s) => s.split('\n')[0]))

test('the palette’s note search previews the highlighted note', async ({ page }) => {
	const { errors } = await start(page)
	await page.keyboard.press('ControlOrMeta+p')
	const palette = page.locator('.parasol-palette')
	await page.waitForTimeout(600) // past its opening motion
	const width = (await palette.boundingBox())!.width
	await page.keyboard.type('drag')
	const preview = page.locator('.parasol-palette-preview')
	await expect(preview).toContainText('Welcome')
	await expect(preview).toContainText('Drag notes onto folders')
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
