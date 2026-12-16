import { expect, test } from '@playwright/test'

async function start(page: import('@playwright/test').Page) {
	const errors: string[] = []
	page.on('pageerror', (e) => errors.push(e.message))
	await page.setViewportSize({ width: 1400, height: 800 })
	await page.goto('/')
	await page.getByTestId('welcome-private').click()
	await expect(page.locator('[data-testid="page"] .ProseMirror')).toBeVisible()
	return errors
}

test('a #tag in the page shows as a tag, and the header’s tags show under the title', async ({ page }) => {
	const errors = await start(page)
	const chip = page.locator('[data-testid="page"] .pw-tag')
	// The Welcome note's #welcome (the one in code, `#ideas`, isn't a tag).
	await expect(chip).toHaveCount(1)
	await expect(chip).toHaveText('#welcome')
	expect(await chip.evaluate((e) => getComputedStyle(e).backgroundColor)).not.toBe('rgba(0, 0, 0, 0)')
	// No header tags yet: no row under the title.
	await expect(page.getByTestId('page-tags')).toHaveCount(0)
	// A tag added in Note Info goes in the header, and shows under the title.
	await page.getByTestId('side-tabs').getByRole('tab', { name: 'Info' }).click()
	await page.getByTestId('note-info-tags').getByRole('button').first().click()
	await page.keyboard.type('drafts')
	await page.keyboard.press('Enter')
	await page.keyboard.press('Escape')
	await expect(page.getByTestId('page-tags')).toContainText('drafts')
	await expect(page.getByTestId('page-tags')).toContainText('welcome')
	await page.screenshot({ path: '/private/tmp/claude-501/s/499695982959/scratchpad/tags-page.png' })
	expect(errors).toEqual([])
})

test('unticking a #tag in Note Info takes it out of the text', async ({ page }) => {
	const errors = await start(page)
	const ed = page.locator('[data-testid="page"] .ProseMirror')
	await expect(ed).toContainText('#welcome')
	await page.getByTestId('side-tabs').getByRole('tab', { name: 'Info' }).click()
	await page.getByTestId('note-info-tags').getByRole('button').first().click()
	await page.getByRole('option', { name: 'welcome' }).last().click()
	await page.keyboard.press('Escape')
	await expect(ed).not.toContainText('#welcome')
	await expect(ed).toContainText('Delete this note whenever you like.')
	await expect(page.getByTestId('note-info-tags')).not.toContainText('welcome')
	expect(errors).toEqual([])
})
