import { expect, test } from '@playwright/test'

test('Full Screen in the note menu puts the whole app on the screen, and takes it off again', async ({ page }) => {
	await page.setViewportSize({ width: 1440, height: 900 })
	await page.goto('/')
	await page.getByTestId('welcome-private').click()
	await expect(page.locator('[data-testid="page"] .ProseMirror')).toBeVisible()
	const full = () => page.evaluate(() => document.fullscreenElement === document.documentElement)

	await page.getByTestId('note-menu-button').click()
	await expect(page.getByTestId('full-screen')).toHaveText(/Enter Full Screen/)
	await page.getByTestId('full-screen').click()
	await expect.poll(full).toBe(true)

	await page.getByTestId('note-menu-button').click()
	await expect(page.getByTestId('full-screen')).toHaveText(/Exit Full Screen/)
	await page.getByTestId('full-screen').click()
	await expect.poll(full).toBe(false)

	// The command's shortcut does the same.
	await page.locator('[data-testid="page"] .ProseMirror').click()
	await page.keyboard.press('ControlOrMeta+Alt+KeyF')
	await expect.poll(full).toBe(true)
	await page.keyboard.press('ControlOrMeta+Alt+KeyF')
	await expect.poll(full).toBe(false)
})
