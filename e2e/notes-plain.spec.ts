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

test('Settings › Sources turns on Tabler and adds an icon set from a link, and the icon picker lists them', async ({ page }) => {
	test.setTimeout(60_000)
	const errors: string[] = []
	page.on('pageerror', (e) => errors.push(e.message))
	// A set served from another site: a JSON list, and its pictures.
	const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64')
	await page.route('https://sets.test/**', (route) =>
		route.request().url().endsWith('.json')
			? route.fulfill({ json: [{ label: 'Red Kite', src: 'kite.png', group: 'Birds' }, 'https://sets.test/grey-heron.png'], headers: { 'access-control-allow-origin': '*' } })
			: route.fulfill({ body: PNG, contentType: 'image/png', headers: { 'access-control-allow-origin': '*' } }),
	)
	await page.setViewportSize({ width: 1440, height: 900 })
	await page.goto('/')
	await page.getByTestId('workspace-kind-database').click()
	await page.getByTestId('welcome-create').click()
	await expect(page.getByTestId('notes-list')).toBeAttached({ timeout: 15000 })

	await page.keyboard.press('Meta+,')
	await page.getByRole('dialog').getByText('Sources', { exact: true }).first().click()
	await page.getByTestId('source-tabler').click()
	await expect(page.getByTestId('source-tabler')).toBeChecked()
	// A link that isn't a web address is refused.
	await page.getByTestId('source-add-name-icons').fill('Birds')
	await page.getByTestId('source-add-url-icons').fill('http://example.com/list.json')
	await page.getByTestId('source-add-icons').click()
	await expect(page.getByTestId('source-set')).toHaveCount(0)
	await page.getByTestId('source-add-url-icons').fill('https://sets.test/list.json')
	await page.getByTestId('source-add-icons').click()
	await expect(page.getByTestId('source-set')).toHaveCount(1)
	await page.keyboard.press('Escape')

	// The picker's rail has both, and the set's pictures become a note's icon.
	await page.getByTestId('notes-list').getByRole('button', { name: /icon/i }).first().click()
	await expect(page.getByRole('tab', { name: 'Tabler' })).toBeVisible()
	await page.getByRole('tab', { name: 'Birds' }).click()
	const tiles = page.getByTestId('icon-picker-grid-tile')
	await expect(tiles).toHaveCount(2)
	await tiles.first().click()
	await expect(page.getByTestId('notes-list').locator('img[src="https://sets.test/kite.png"]')).toBeVisible()

	// The workspace's database holds its sources (so its backups do): they come back with this browser's own copy gone.
	await page.waitForTimeout(500)
	await page.evaluate(() => Object.keys(localStorage).filter((k) => k.includes(':sources')).forEach((k) => localStorage.removeItem(k)))
	await page.reload()
	await expect(page.getByTestId('notes-list')).toBeAttached({ timeout: 15000 })
	await page.keyboard.press('Meta+,')
	await page.getByRole('dialog').getByText('Sources', { exact: true }).first().click()
	await expect(page.getByTestId('source-tabler')).toBeChecked()
	await expect(page.getByTestId('source-set')).toHaveCount(1)
	await page.getByTestId('source-set-remove').click()
	await expect(page.getByTestId('source-set')).toHaveCount(0)
	// A set from a file keeps its list in the workspace: no link, and only whole addresses.
	await page.getByTestId('source-add-file-icons').setInputFiles({ name: 'Herons.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(['https://sets.test/grey-heron.png', 'relative.png'])) })
	await expect(page.getByTestId('source-set')).toHaveCount(1)
	await expect(page.getByRole('dialog').getByText('1 image, kept in this workspace')).toBeVisible()
	await page.keyboard.press('Escape')
	await page.getByTestId('notes-list').getByRole('button', { name: /icon/i }).first().click()
	await page.getByRole('tab', { name: 'Herons' }).click()
	await expect(page.getByTestId('icon-picker-grid-tile')).toHaveCount(1)
	expect(errors).toEqual([])
})
