import { expect, test, type Page } from '@playwright/test'

// Opening the sidebar or the notes list ends Focus Mode, whatever opens it, and the other panes come
// back as they were. The side pane is about the note, so it opens and shuts without ending it.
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

type Panes = { focus: boolean; sidebar: 'open' | 'rail' | 'hidden'; list: boolean; side: boolean }
/** What's open now: Focus Mode, the sidebar, the notes list and the side pane. */
const panes = (page: Page): Promise<Panes> =>
	page.evaluate(() => {
		const dock = (side: string) => !!document.querySelector(`[data-parasol-dock][data-side="${side}"][data-open]`)
		return { focus: document.documentElement.hasAttribute('data-focus-mode'), sidebar: document.querySelector('nav.parasol-sidebar')?.getAttribute('data-mode') as Panes['sidebar'], list: dock('start'), side: dock('end') }
	})
const is = (page: Page, want: Panes) => expect.poll(() => panes(page)).toEqual(want)
const FOCUS = 'ControlOrMeta+Shift+M'
const SIDEBAR = 'ControlOrMeta+\\'
const LIST = 'ControlOrMeta+Alt+\\'
const SIDE = 'ControlOrMeta+Shift+\\'
const button = (page: Page, name: string) => page.locator(`button[aria-label="${name}"]:not([inert] *)`).locator('visible=true').first()
/** The page's bar slides back while the pointer is at the top. */
async function atTop(page: Page) {
	await page.mouse.move(700, 300)
	await page.mouse.move(700, 2)
}

for (const { kind, list } of KINDS) {
	const all: Panes = { focus: false, sidebar: 'open', list: !!list, side: true }
	const none: Panes = { focus: true, sidebar: 'hidden', list: false, side: false }

	for (const by of ['key', 'button'] as const) {
		test(`${kind}: opening the sidebar by ${by} ends Focus Mode, and the panes come back`, async ({ page }) => {
			await start(page, kind)
			await is(page, all)
			await page.keyboard.press(FOCUS)
			await is(page, none)
			if (by === 'key') await page.keyboard.press(SIDEBAR)
			else {
				await atTop(page)
				await button(page, 'Show sidebar').click()
			}
			await is(page, all)
		})

		if (list)
			test(`${kind}: opening the notes list by ${by} ends Focus Mode, even a list that was shut before it`, async ({ page }) => {
				await start(page, kind)
				await page.keyboard.press(SIDEBAR)
				await page.keyboard.press(SIDE)
				await page.keyboard.press(LIST)
				const before: Panes = { focus: false, sidebar: 'rail', list: false, side: false }
				await is(page, before)
				await page.keyboard.press(FOCUS)
				await is(page, none)
				if (by === 'key') await page.keyboard.press(LIST)
				else {
					await atTop(page)
					await button(page, 'Show Notes List').click()
				}
				// The rail comes back as it was, the side pane stays shut, and the list that was asked for is open.
				await is(page, { ...before, list: true })
			})
	}

	test(`${kind}: the side pane opens and shuts in Focus Mode, and stays open after it if it is then`, async ({ page }) => {
		await start(page, kind)
		await page.keyboard.press(FOCUS)
		await is(page, none)
		await page.keyboard.press(SIDE)
		await is(page, { ...none, side: true })
		await page.keyboard.press(SIDE)
		await is(page, none)
		await page.keyboard.press(FOCUS)
		await is(page, all)
		// Shut before, opened in Focus Mode: it stays.
		await page.keyboard.press(SIDE)
		await is(page, { ...all, side: false })
		await page.keyboard.press(FOCUS)
		await is(page, none)
		await page.keyboard.press(SIDE)
		await is(page, { ...none, side: true })
		await page.keyboard.press(SIDEBAR)
		await is(page, all)
	})

	test(`${kind}: a resize doesn't end Focus Mode, and the panes come back to suit the window`, async ({ page }) => {
		await start(page, kind)
		await page.keyboard.press(FOCUS)
		await is(page, none)
		await page.setViewportSize({ width: 820, height: 900 })
		await page.waitForTimeout(500)
		await is(page, none)
		await page.reload()
		await expect(page.locator('.ProseMirror').first()).toBeVisible()
		await is(page, none)
		await page.keyboard.press(FOCUS)
		await is(page, { ...all, sidebar: 'rail', side: false })
		await page.keyboard.press(FOCUS)
		await is(page, none)
		await page.setViewportSize({ width: 1440, height: 900 })
		await page.waitForTimeout(500)
		await is(page, none)
		await page.keyboard.press(FOCUS)
		await is(page, all)
	})

	test(`${kind}: a new note stays in Focus Mode, after a reload too`, async ({ page }) => {
		await start(page, kind)
		const title = page.locator('.dv-title-field').first()
		const was = await title.inputValue()
		await page.keyboard.press(FOCUS)
		await is(page, none)
		for (const again of [false, true]) {
			if (again) {
				await page.reload()
				await expect(page.locator('.ProseMirror').first()).toBeVisible()
				await is(page, none)
			}
			await page.keyboard.press('ControlOrMeta+Alt+N')
			await expect(title).not.toHaveValue(again ? 'First in focus' : was)
			const name = again ? 'Second' : 'First'
			// Its name can be typed at once. (A Block Tree's new page doesn't take the caret, in Focus Mode or out of it.)
			if (kind === 'blocks') await title.click()
			await expect(title).toBeFocused()
			await page.keyboard.press('ControlOrMeta+A')
			await page.keyboard.type(`${name} in focus`)
			await page.keyboard.press('Enter')
			await page.keyboard.type('Words.')
			await expect(page.locator('.ProseMirror').first()).toContainText('Words.')
			await page.waitForTimeout(800)
			await is(page, none)
		}
		await page.keyboard.press(FOCUS)
		await is(page, all)
		// Named already: the list doesn't ask for it again.
		if (list) await expect(page.locator('.pw-notes-list input.parasol-inline-edit')).toHaveCount(0)
		for (const name of ['First', 'Second']) await expect(page.getByText(`${name} in focus`).first()).toBeAttached()
	})
}

test('markdown: a folder in the note’s path shows its notes, and that ends Focus Mode', async ({ page }) => {
	await start(page, 'markdown')
	await page.keyboard.press(FOCUS)
	await atTop(page)
	await page.getByTestId('crumbs').first().getByRole('button').first().click()
	await is(page, { focus: false, sidebar: 'open', list: true, side: true })
})
