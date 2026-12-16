import { expect, test } from '@playwright/test'

// An iPad in portrait (820 wide): the sidebar starts as a rail and the side pane never lies over the page.
test.use({ viewport: { width: 820, height: 1180 }, hasTouch: true })

test('iPad portrait: the sidebar is a rail and the editor isn’t covered', async ({ page }) => {
	await page.goto('/')
	await page.getByTestId('welcome-private').click()
	const editor = page.locator('[data-testid="page"] .ProseMirror')
	await expect(editor).toBeVisible()
	await expect(page.locator('.parasol-sidebar[data-mode="rail"], .parasol-sidebar[data-rail]').first()).toBeVisible()
	const ed = (await editor.boundingBox())!
	expect(ed.x + ed.width).toBeLessThanOrEqual(820)
	// Nothing lies over the editor's right half.
	const covered = await page.evaluate(([x, y]) => !document.elementFromPoint(x, y)?.closest('[data-testid="page"]'), [ed.x + ed.width - 20, ed.y + 30])
	expect(covered).toBe(false)
	await page.screenshot({ path: '/private/tmp/claude-501/s/499695982959/scratchpad/ipad-portrait.png' })
})
