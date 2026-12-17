/**
 * Where the time goes: a CPU profile of each slow first open (PERF_PROFILE=slow, PERF_SOURCEMAP=1),
 * its self time summed by source file through the build's source maps. Writes results/profile-<step>.txt.
 */
import { test } from '@playwright/test'
import { profileStep } from './cpu'
import { INIT, mod, row, seed, throttle } from './harness'


test('profile', async ({ browser }) => {
	const context = await browser.newContext()
	const page = await context.newPage()
	await page.addInitScript(INIT)
	await throttle(context, page)
	await page.goto('/')
	await page.getByTestId('welcome-private').click()
	await page.locator('[data-testid="page"] .ProseMirror').waitFor()
	await seed(page)
	await page.waitForTimeout(1000)
	await page.reload()
	await page.locator('[data-testid="page"] .ProseMirror').waitFor()
	await page.waitForTimeout(4000)
	await profileStep(page, 'open-long-note', () => row(page, 'Long note').click())
	await profileStep(page, 'settings', () => page.getByTestId('settings').click())
	await page.keyboard.press('Escape')
	await page.waitForTimeout(400)
	await profileStep(page, 'command-bar', () => page.keyboard.press(`${mod}+k`))
	await page.keyboard.press('Escape')
	await page.waitForTimeout(400)
	await profileStep(page, 'theme', () => page.getByText('Theme', { exact: true }).click())
	await page.keyboard.press('Escape')
	await page.waitForTimeout(400)
	await profileStep(page, 'theme-again', () => page.getByText('Theme', { exact: true }).click())
	await page.keyboard.press('Escape')
	await page.waitForTimeout(400)
	await profileStep(page, 'history', () => page.getByTestId('side-tabs').getByRole('tab', { name: 'Edit History' }).click())
	await profileStep(page, 'plain-text', () => page.keyboard.press(`${mod}+Alt+s`))
	await page.keyboard.press(`${mod}+Alt+s`)
	await page.waitForTimeout(400)
	await profileStep(page, 'new-note', () => page.keyboard.press(`${mod}+Alt+n`))
	await page.waitForTimeout(600)
	await page.locator('[data-tree-node]:not([data-tree-node^="special:"])').first().click({ button: 'right' })
	await profileStep(page, 'icon-picker', () => page.getByTestId('folder-menu-icon').click(), 1200)
	await context.close()
})
