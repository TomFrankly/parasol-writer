import { expect, test, type Page } from '@playwright/test'

// Hidden (Focus Mode does it), the sidebar has one button to bring it back: first in the
// page's bar (the tab bar, with tabs), as Focus Mode shuts the notes list too.
const KINDS = [
	{ kind: 'markdown', list: '.pw-notes' },
	{ kind: 'database', list: '.pw-notes-list' },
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
/** Where the buttons that can be seen are, and whether each is the first in its bar. */
const buttons = (page: Page, list: string | null) =>
	page.getByRole('button', { name: 'Show sidebar' }).evaluateAll(
		(all, list) =>
			all
				.filter((b) => b.checkVisibility() && !b.closest('[inert]') && b.getBoundingClientRect().width > 0)
				.map((b) => {
					const at = b.getBoundingClientRect()
					const main = document.querySelector('main')!.getBoundingClientRect()
					const first = ![...document.querySelectorAll('button')].some((o) => o !== b && o.checkVisibility() && !o.closest('[inert]') && Math.abs(o.getBoundingClientRect().top - at.top) < 12 && o.getBoundingClientRect().width > 0 && o.getBoundingClientRect().left >= (b.closest('main') ? main.left : 0) && o.getBoundingClientRect().left < at.left)
					return `${list && b.closest(list) ? 'list' : b.closest('main') ? 'page' : '?'}${first ? '' : ', not first'}, ${at.top < 50 ? 'top' : 'lower'}`
				}),
		list,
	)

for (const { kind, list } of KINDS) {
	test(`${kind}: a hidden sidebar has one button, in the page's bar, and none once it's back`, async ({ page }) => {
		await start(page, kind)
		await expect.poll(() => buttons(page, list)).toEqual([])
		const show = page.locator('button[aria-label="Show sidebar"]:not([inert] *)').locator('visible=true')
		const back = async () => {
			await show.click()
			await expect(page.getByTestId('workspace-switcher').first()).toBeInViewport()
			await expect.poll(() => buttons(page, list)).toEqual([])
		}
		// Focus Mode shuts the list too, and slides the page's bar away until the pointer is at the top.
		await page.keyboard.press('ControlOrMeta+Shift+M')
		await expect.poll(() => buttons(page, list)).toEqual(['page, top'])
		await page.mouse.move(700, 300)
		await page.mouse.move(700, 2)
		await back()
		if (!list) return
		await page.keyboard.press('ControlOrMeta+Shift+M')
		await expect.poll(() => buttons(page, list)).toEqual(['page, top'])
		// Opening the list ends Focus Mode, and the sidebar is back with it.
		await page.keyboard.press('ControlOrMeta+Alt+\\')
		await expect(page.getByTestId('workspace-switcher').first()).toBeInViewport()
		await expect.poll(() => buttons(page, list)).toEqual([])
	})

	test(`${kind}: a sidebar saved as hidden opens again`, async ({ page }) => {
		await start(page, kind)
		await page.evaluate(() => (localStorage['parasol-writer:sidebar'] = '"hidden"'))
		await page.reload()
		await expect(page.locator('.ProseMirror').first()).toBeVisible()
		await expect(page.getByTestId('workspace-switcher').first()).toBeInViewport()
		await expect.poll(() => buttons(page, list)).toEqual([])
	})

	test(`${kind}: closed in Focus Mode and opened first in a narrow window, it isn't hidden in a wide one`, async ({ page, context }) => {
		await start(page, kind)
		await page.keyboard.press('ControlOrMeta+Shift+M')
		await expect(page.locator('html[data-focus-mode]')).toHaveCount(1)
		await page.close()
		for (const width of [800, 1440]) {
			const again = await context.newPage()
			await again.setViewportSize({ width, height: 900 })
			await again.goto('/')
			await expect(again.locator('.ProseMirror').first()).toBeVisible()
			await expect(again.getByTestId('workspace-switcher').first()).toBeInViewport()
			await again.close()
		}
	})
}
