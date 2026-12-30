import { expect, test, type Page } from '@playwright/test'

// All Notes and Bookmarks show each note's folder as a chip in the color of the folder's icon.
// A Block Tree has no list of notes from many folders.

const pane = (page: Page) => page.locator('.pw-notes, [data-testid="notes-list"]').first()
const chip = (page: Page) => pane(page).locator('.parasol-tag', { hasText: /^(Notes|On This Device)$/ }).first()
const picker = (page: Page) => page.locator('[role="dialog"][data-testid="icon-picker"]')

for (const kind of ['markdown', 'database'] as const)
	test(`${kind}: a folder's chip follows its icon's color, in a list, a gallery and a table`, async ({ page }) => {
		await page.setViewportSize({ width: 1440, height: 900 })
		await page.goto('/')
		if (kind === 'markdown') await page.getByTestId('welcome-private').click()
		else {
			await page.getByTestId('workspace-kind-database').click()
			await page.getByTestId('welcome-create').click()
		}
		await expect(page.locator('.ProseMirror').first()).toBeVisible()
		// The folder the first note is in, colored from its list's header.
		await page.getByTestId('header-icon').click()
		await page.getByTestId('icon-picker-color').click()
		await page.locator('.parasol-hue-swatch[data-hue="red"]:visible').first().click()
		await page.keyboard.press('Escape')
		await page.keyboard.press('Escape')
		await expect(picker(page)).toHaveCount(0)

		await page.getByText('All Notes', { exact: true }).first().click()
		// Wide enough for a table's Folder column, which a narrow Markdown Files list leaves out.
		if (kind === 'markdown') {
			await page.getByRole('separator', { name: 'Notes width' }).focus()
			await page.keyboard.press('End')
		}
		for (const layout of ['List', 'Gallery', 'Table']) {
			await pane(page).getByTestId('view-options').first().click()
			await page.getByTestId('view-layout').getByRole('radio', { name: layout }).click()
			await page.keyboard.press('Escape')
			await expect(page.getByTestId('view-options-panel')).toHaveCount(0)
			await expect(chip(page), layout).toHaveAttribute('style', /hue-red-tint/)
		}
	})

// Longer than half of the chips' line, and shorter than the room it has. (Markdown Files draws its chips itself, on a line that was always whole.)
test('database: a folder\'s name isn\'t cut while its line has room', async ({ page }) => {
	await page.setViewportSize({ width: 1440, height: 900 })
	await page.goto('/')
	await page.getByTestId('workspace-kind-database').click()
	await page.getByTestId('welcome-create').click()
	await expect(page.locator('.ProseMirror').first()).toBeVisible()
	await page.getByTestId('page-row').filter({ hasText: 'Notes' }).first().focus()
	await page.keyboard.press('F2')
	await page.getByRole('textbox', { name: /^Name of/ }).fill('Travel plans')
	await page.keyboard.press('Enter')
	await page.getByText('All Notes', { exact: true }).first().click()
	const folder = pane(page).locator('[data-field="folder"] .parasol-tag', { hasText: 'Travel plans' }).first()
	await expect(folder).toBeVisible()
	expect(await folder.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0)
})
