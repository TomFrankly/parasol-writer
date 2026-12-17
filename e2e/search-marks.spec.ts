import { expect, test, type Page } from '@playwright/test'

// A notes-list search marks what it found: the words in the rows, and in the open note's text.
async function start(page: Page) {
	const errors: string[] = []
	page.on('pageerror', (e) => errors.push(e.message))
	await page.setViewportSize({ width: 1440, height: 900 })
	await page.goto('/')
	await page.getByTestId('welcome-private').click()
	await expect(page.locator('[data-testid="page"] .ProseMirror')).toBeVisible()
	return { errors }
}
const rowMarks = (page: Page) =>
	page.evaluate(() => {
		const h = (CSS as unknown as { highlights: Map<string, Iterable<Range>> }).highlights.get('pw-search')
		return h ? [...h].map((r) => r.toString().toLowerCase()) : []
	})
const noteMarks = (page: Page) => page.locator('[data-testid="page"] .pm-find-match').allTextContents()

test('a search marks its words in the rows and in the open note', async ({ page }) => {
	const { errors } = await start(page)
	await page.getByTestId('note').filter({ hasText: 'Welcome' }).first().click()
	await page.getByTestId('search-notes').click()
	await page.keyboard.type('plain markdown')
	await expect.poll(() => rowMarks(page)).toContain('markdown')
	// The note marks the words as typed, side by side.
	await expect.poll(async () => (await noteMarks(page)).map((t) => t.toLowerCase())).toContain('plain markdown')
	await expect(page.locator('[data-testid="page"] .pm-find-current')).toBeInViewport()

	// Clearing the search clears both.
	await page.keyboard.press('Escape')
	await expect.poll(() => rowMarks(page)).toEqual([])
	await expect.poll(() => noteMarks(page)).toEqual([])
	expect(errors).toEqual([])
})

test('a note opened from the search shows its marks, scrolled to the first', async ({ page }) => {
	const { errors } = await start(page)
	await page.getByTestId('new-note').click()
	await page.waitForTimeout(500)
	await page.getByTestId('search-notes').click()
	await page.keyboard.type('plain markdown')
	await page.getByTestId('note').filter({ hasText: 'Welcome' }).first().click()
	await expect.poll(async () => (await noteMarks(page)).length).toBeGreaterThan(0)
	await expect(page.locator('[data-testid="page"] .pm-find-current')).toBeInViewport()
	await page.screenshot({ path: 'test-results/search-marks.png' })
	expect(errors).toEqual([])
})
