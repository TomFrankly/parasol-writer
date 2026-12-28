import { expect, test, type Page } from '@playwright/test'

// Focus Mode and a reload: it stays on, and the sidebar and panes it put away are never saved as
// shut, so leaving it (or opening the app again) has them back.
const KINDS = [
	{ kind: 'markdown', list: 'pw-notes-pane' },
	{ kind: 'database', list: 'pw-notes-list' },
	{ kind: 'blocks', list: null },
]

async function start(page: Page, kind: string) {
	await page.setViewportSize({ width: 1440, height: 900 })
	await page.goto('/')
	if (kind === 'markdown') await page.getByTestId('welcome-private').click()
	else {
		await page.getByTestId(`workspace-kind-${kind}`).click()
		await page.getByTestId('welcome-create').click()
	}
	await expect(page.locator('.ProseMirror').first()).toBeVisible()
}

const focused = (page: Page) => page.locator('html[data-focus-mode]')
const sidebar = (page: Page) => page.getByTestId('workspace-switcher').first()

async function shown(page: Page, on: boolean) {
	if (on) await expect(sidebar(page)).toBeInViewport()
	else await expect(sidebar(page)).not.toBeInViewport()
	await expect(page.locator('[data-parasol-dock][data-side="end"][data-open]')).toHaveCount(on ? 1 : 0)
}

for (const { kind, list } of KINDS) {
	const panes = (page: Page) => page.locator('[data-parasol-dock][data-side="start"][data-open]')
	test(`${kind}: a reload stays in Focus Mode, and leaving it brings the panes back`, async ({ page }) => {
		await start(page, kind)
		await shown(page, true)
		await page.keyboard.press('ControlOrMeta+Shift+M')
		await expect(focused(page)).toHaveCount(1)
		await shown(page, false)
		for (let i = 0; i < 2; i++) {
			await page.reload()
			await expect(page.locator('.ProseMirror').first()).toBeVisible()
			await expect(focused(page)).toHaveCount(1)
			await shown(page, false)
			await expect(panes(page)).toHaveCount(0)
		}
		await page.keyboard.press('ControlOrMeta+Shift+M')
		await expect(focused(page)).toHaveCount(0)
		await shown(page, true)
		await expect(panes(page)).toHaveCount(list ? 1 : 0)
		await page.reload()
		await expect(page.locator('.ProseMirror').first()).toBeVisible()
		await expect(focused(page)).toHaveCount(0)
		await shown(page, true)
	})

	test(`${kind}: closed in Focus Mode, the app opens again with its panes`, async ({ page, context }) => {
		await start(page, kind)
		await page.keyboard.press('ControlOrMeta+Shift+M')
		await expect(focused(page)).toHaveCount(1)
		await shown(page, false)
		await page.close()
		const again = await context.newPage()
		await again.setViewportSize({ width: 1440, height: 900 })
		await again.goto('/')
		await expect(again.locator('.ProseMirror').first()).toBeVisible()
		await expect(focused(again)).toHaveCount(0)
		await shown(again, true)
		await expect(panes(again)).toHaveCount(list ? 1 : 0)
	})
}
