import { expect, test } from '@playwright/test'

test('a Notes workspace has no Databases section, and a running timer stays in its own browser tab', async ({ page, context }) => {
	test.setTimeout(60_000)
	const errors: string[] = []
	page.on('pageerror', (e) => errors.push(e.message))
	await page.setViewportSize({ width: 1440, height: 900 })
	await page.goto('/')
	await page.getByTestId('workspace-kind-database').click()
	await page.getByTestId('welcome-create').click()
	await expect(page.getByTestId('notes-list')).toBeAttached({ timeout: 15000 })
	// Notes, folders and tags only.
	await expect(page.getByRole('button', { name: 'Folders', exact: true })).toBeVisible()
	await expect(page.getByRole('button', { name: 'Databases', exact: true })).toHaveCount(0)
	await expect(page.getByTestId('page-add')).toHaveCount(0)

	// The timer runs in this tab's status bar.
	await page.getByTestId('status-timer-start').click()
	await expect(page.getByTestId('status-timer-start')).toHaveCount(0)
	// A second tab has its own timer, not started, and isn't asked to pick this one up.
	const other = await context.newPage()
	other.on('pageerror', (e) => errors.push(e.message))
	await other.setViewportSize({ width: 1440, height: 900 })
	await other.goto('/')
	await expect(other.getByTestId('status-timer-start')).toBeVisible({ timeout: 15000 })
	await expect(other.getByText('Pick up where you left off?')).toHaveCount(0)
	await other.getByTestId('notes-all').click()
	// The first tab's is still running; a reload of that tab asks to pick it up.
	await expect(page.getByTestId('status-timer-start')).toHaveCount(0)
	await page.reload()
	await expect(page.getByText('Pick up where you left off?')).toBeVisible({ timeout: 15000 })
	expect(errors).toEqual([])
})
