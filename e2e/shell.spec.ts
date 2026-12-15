import { expect, test } from '@playwright/test'

test('the app opens', async ({ page }) => {
	const errors: string[] = []
	page.on('pageerror', (e) => errors.push(e.message))
	await page.goto('/')
	await expect(page).toHaveTitle('Parasol Writer')
	await expect(page.getByText('Parasol Writer').first()).toBeVisible()
	expect(errors).toEqual([])
})
