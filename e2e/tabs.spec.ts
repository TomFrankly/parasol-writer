import { expect, test, type Page } from '@playwright/test'

/** The text of a file in the browser's private storage, under the app's Notes folder. */
async function fileText(page: Page, name: string): Promise<string> {
	return page.evaluate(async (n) => {
		const dir = await (await navigator.storage.getDirectory()).getDirectoryHandle('Notes')
		for (let tries = 0; ; tries++) {
			try {
				return await (await (await dir.getFileHandle(n)).getFile()).text()
			} catch (e) {
				if (tries >= 5) throw e
				await new Promise((r) => setTimeout(r, 50))
			}
		}
	}, name)
}

/** Browser storage with two notes: Welcome and Second. */
async function start(page: Page) {
	const errors: string[] = []
	page.on('pageerror', (e) => errors.push(e.message))
	await page.goto('/')
	await page.getByTestId('welcome-private').click()
	await expect(page.locator('[data-testid="page"] .ProseMirror')).toBeVisible()
	await page.evaluate(async () => {
		const dir = await (await navigator.storage.getDirectory()).getDirectoryHandle('Notes')
		const w = await (await dir.getFileHandle('Second.md', { create: true })).createWritable()
		await w.write('The second note.\n')
		await w.close()
		// The window coming back reads the folder again.
		window.dispatchEvent(new Event('focus'))
	})
	await expect(row(page, 'Second')).toBeVisible()
	return errors
}
const row = (page: Page, title: string) => page.getByTestId('note').filter({ has: page.locator('.parasol-list-item-title', { hasText: title }) })
const tabs = (page: Page) => page.getByTestId('note-tabs-tabs').locator('.parasol-dtab')
const pages = (page: Page) => page.locator('[data-testid="page"] .ProseMirror')
const activePage = (page: Page) => page.locator('[data-dgroup][data-active] [data-testid="page"] .ProseMirror')
const selectedTitle = (page: Page) => page.locator('.parasol-list-row[data-selected] .parasol-list-item-title')
const mod = process.platform === 'darwin' ? 'Meta' : 'Control'

test('⌘-click opens a note in a second tab; a plain click replaces the open tab’s note', async ({ page }) => {
	const errors = await start(page)
	// One note: no tab bar.
	await expect(tabs(page)).toHaveCount(0)
	await row(page, 'Second').click({ modifiers: [mod] })
	await expect(tabs(page)).toHaveCount(2)
	await expect(tabs(page)).toHaveText(['Welcome', 'Second'])
	await expect(activePage(page)).toContainText('The second note.')
	// A plain click shows the note in the open tab.
	await page.getByTestId('new-note').click()
	await expect(tabs(page)).toHaveText(['Welcome', 'Untitled'])
	expect(errors).toEqual([])
})

test('Open in New Tab from a row’s menu', async ({ page }) => {
	await start(page)
	await row(page, 'Second').click({ button: 'right' })
	await page.getByTestId('note-menu-new-tab').click()
	await expect(tabs(page)).toHaveText(['Welcome', 'Second'])
})

test('switching tabs changes the editor, the list’s selection and the side pane', async ({ page }) => {
	const errors = await start(page)
	await row(page, 'Second').click({ modifiers: [mod] })
	await expect(selectedTitle(page)).toHaveText('Second')
	await expect(page.getByTestId('crumbs')).toContainText('Second')
	await page.getByTestId('side-tabs').getByRole('tab', { name: 'Note Info' }).click()
	await expect(page.getByTestId('side-info')).toContainText('Second')
	await tabs(page).filter({ hasText: 'Welcome' }).click()
	await expect(activePage(page)).toContainText('Your notes are plain Markdown files.')
	await expect(selectedTitle(page)).toHaveText('Welcome')
	await expect(page.getByTestId('crumbs')).toContainText('Welcome')
	await expect(page.getByTestId('side-info')).toContainText('Welcome')
	expect(errors).toEqual([])
})

test('a tab closes with its × and with ⌘W', async ({ page }) => {
	const errors = await start(page)
	await row(page, 'Second').click({ modifiers: [mod] })
	await expect(tabs(page)).toHaveCount(2)
	await tabs(page).filter({ hasText: 'Second' }).hover()
	await tabs(page).filter({ hasText: 'Second' }).locator('.parasol-dtab-close').click()
	// Back to one tab: no bar, and Welcome is the open note again.
	await expect(tabs(page)).toHaveCount(0)
	await expect(selectedTitle(page)).toHaveText('Welcome')
	await activePage(page).click()
	await page.keyboard.press(`${mod}+w`)
	// The last tab closed: the note area is empty and nothing is picked in the list.
	await expect(pages(page)).toHaveCount(0)
	await expect(page.getByTestId('page').getByText('No note selected')).toBeVisible()
	await expect(selectedTitle(page)).toHaveCount(0)
	// Picking a note opens it again.
	await row(page, 'Second').click()
	await expect(activePage(page)).toContainText('The second note.')
	expect(errors).toEqual([])
})

test('Split Right shows two editors with their own notes', async ({ page }) => {
	const errors = await start(page)
	await row(page, 'Second').click({ modifiers: [mod] })
	await tabs(page).filter({ hasText: 'Second' }).click({ button: 'right' })
	await page.getByRole('menuitem', { name: 'Split Right' }).click()
	await expect(page.locator('[data-dgroup]')).toHaveCount(2)
	await expect(pages(page)).toHaveCount(2)
	// The new pane on the right is the active one, with a copy of the tab. Show Welcome on the left.
	const [left, right] = [page.locator('[data-dgroup]').nth(0), page.locator('[data-dgroup]').nth(1)]
	await expect(right).toHaveAttribute('data-active', 'true')
	await left.locator('.parasol-dtab', { hasText: 'Welcome' }).click()
	await expect(left).toHaveAttribute('data-active', 'true')
	await expect(selectedTitle(page)).toHaveText('Welcome')
	await expect(left.locator('.ProseMirror')).toContainText('Your notes are plain Markdown files.')
	await expect(right.locator('.ProseMirror')).toContainText('The second note.')
	// Typing in the right one changes its note only.
	await right.locator('.ProseMirror').getByText('The second note.').click()
	await page.keyboard.press('End')
	await page.keyboard.type(' Right only.')
	await expect.poll(() => fileText(page, 'Second.md'), { timeout: 5000 }).toContain('Right only.')
	await expect(left.locator('.ProseMirror')).not.toContainText('Right only.')
	expect(await fileText(page, 'Welcome.md')).not.toContain('Right only.')
	expect(errors).toEqual([])
})

test('one note in two panes: typing in one shows in the other', async ({ page }) => {
	await start(page)
	await page.keyboard.press(`${mod}+k`)
	await page.keyboard.type('Split Right')
	await page.keyboard.press('Enter')
	await expect(pages(page)).toHaveCount(2)
	const [left, right] = [page.locator('[data-dgroup]').nth(0), page.locator('[data-dgroup]').nth(1)]
	await right.locator('.ProseMirror').getByText('Delete this note whenever you like.').click()
	await page.keyboard.press('End')
	await page.keyboard.type(' Both.')
	await expect(left.locator('.ProseMirror')).toContainText('Both.', { timeout: 5000 })
})

test('tabs and splits come back after a reload', async ({ page }) => {
	const errors = await start(page)
	await row(page, 'Second').click({ modifiers: [mod] })
	await tabs(page).filter({ hasText: 'Second' }).click({ button: 'right' })
	await page.getByRole('menuitem', { name: 'Split Down' }).click()
	await expect(page.locator('[data-dgroup]')).toHaveCount(2)
	await page.reload()
	await expect(page.locator('[data-dgroup]')).toHaveCount(2)
	await expect(page.locator('.parasol-dsplit[data-dir="column"]')).toBeVisible()
	await expect(page.locator('[data-dgroup]').nth(0).locator('.parasol-dtab')).toHaveText(['Welcome', 'Second'])
	await expect(page.locator('[data-dgroup]').nth(1).locator('.parasol-dtab')).toHaveText(['Second'])
	await expect(activePage(page)).toContainText('The second note.')
	await expect(selectedTitle(page)).toHaveText('Second')
	expect(errors).toEqual([])
})

test('a renamed note keeps its tab; a trashed one closes it', async ({ page }) => {
	await start(page)
	await row(page, 'Second').click({ modifiers: [mod] })
	const title = page.locator('[data-dgroup][data-active] [data-testid="page"] textarea').first()
	await title.fill('Renamed')
	await title.press('Enter')
	await expect(tabs(page)).toHaveText(['Welcome', 'Renamed'])
	await page.reload()
	await expect(tabs(page)).toHaveText(['Welcome', 'Renamed'])
	// The tabs are drawn before the note opens, and the command is for the open note.
	await expect(activePage(page)).toContainText('The second note.')
	await page.keyboard.press(`${mod}+k`)
	await page.keyboard.type('Move Note to Trash')
	await page.keyboard.press('Enter')
	await expect(tabs(page)).toHaveCount(0)
	await expect(activePage(page)).toContainText('Your notes are plain Markdown files.')
})

// Plain Text Mode is the whole window's (not each pane's), so a rich pane beside a plain one
// can't happen: two plain panes are the case to keep in step.
test.describe('one note in two panes, in Plain Text Mode', () => {
	/** Keeps the text of each write to a file (by name), from the page's start. */
	async function recordWrites(page: Page) {
		await page.addInitScript(() => {
			const w = window as unknown as { writes: Record<string, string[]> }
			w.writes = {}
			const make = FileSystemFileHandle.prototype.createWritable
			FileSystemFileHandle.prototype.createWritable = async function (this: FileSystemFileHandle, ...args: Parameters<typeof make>) {
				const stream = await make.apply(this, args)
				const write = stream.write.bind(stream)
				const name = this.name
				stream.write = (data: FileSystemWriteChunkType) => {
					;(w.writes[name] ??= []).push(typeof data === 'string' ? data : '(data)')
					return write(data)
				}
				return stream
			}
		})
	}
	const writes = (page: Page, name: string) => page.evaluate((n) => (window as unknown as { writes: Record<string, string[]> }).writes[n] ?? [], name)

	async function split(page: Page) {
		await page.keyboard.press(`${mod}+k`)
		await page.keyboard.type('Split Right')
		await page.keyboard.press('Enter')
		await expect(page.locator('[data-dgroup]')).toHaveCount(2)
		await page.keyboard.press('Meta+Alt+S')
		const [left, right] = [page.locator('[data-dgroup]').nth(0), page.locator('[data-dgroup]').nth(1)]
		const [l, r] = [left.getByTestId('plain-text').locator('.cm-content'), right.getByTestId('plain-text').locator('.cm-content')]
		await expect(l).toContainText('Everything you write here is saved as you type.')
		await expect(r).toContainText('Everything you write here is saved as you type.')
		return { l, r }
	}

	test('typing in one shows in the other, its caret stays put, and the note saves once', async ({ page }) => {
		await recordWrites(page)
		const errors = await start(page)
		const { l, r } = await split(page)
		const before = (await writes(page, 'Welcome.md')).length
		// The left pane types in the first paragraph: its caret is just after "[left]".
		await l.getByText('Everything you write here is saved as you type.').click()
		await page.keyboard.type('[left]')
		await expect(r).toContainText('[left]')
		// The right pane types above it, at the very top.
		await r.click()
		await page.keyboard.press(`${mod}+ArrowUp`)
		await page.keyboard.type('Top. ')
		await expect(l.locator('.cm-line').first()).toHaveText(/^Top\. /)
		// Back in the left pane (focus only, no click): its caret is where it was, the text above it moved down.
		await l.focus()
		await page.keyboard.type('[again]')
		await expect(l).toContainText('[left][again]')
		await expect(r).toContainText('[left][again]')
		await expect.poll(() => fileText(page, 'Welcome.md'), { timeout: 5000 }).toMatch(/^Top\. [\s\S]*\[left\]\[again\]/)
		// One session saved it: each text written once, never again for the other pane's copy.
		await page.waitForTimeout(1500)
		const saved = (await writes(page, 'Welcome.md')).slice(before)
		expect(saved.length).toBeGreaterThan(0)
		expect(new Set(saved).size).toBe(saved.length)
		expect(saved.at(-1)).toBe(await fileText(page, 'Welcome.md'))
		expect(errors).toEqual([])
	})

	test('undo in a pane undoes its own typing, in both', async ({ page }) => {
		const errors = await start(page)
		const { l, r } = await split(page)
		// The line's end: it can wrap in a pane this narrow, and End goes to the end of the row clicked.
		const b = (await l.getByText('Everything you write here is saved as you type.').boundingBox())!
		await page.mouse.click(b.x + b.width - 2, b.y + b.height - 4)
		await page.keyboard.press('End')
		await page.keyboard.type(' Left.')
		await r.getByText('Everything you write here is saved as you type.').click()
		await page.keyboard.press(`${mod}+ArrowUp`)
		await page.keyboard.type('Right. ')
		await expect(l).toContainText('Right. ')
		await page.keyboard.press(`${mod}+z`)
		await expect(r).not.toContainText('Right. ')
		await expect(l).not.toContainText('Right. ')
		await expect(l).toContainText('type. Left.')
		await expect(r).toContainText('type. Left.')
		await expect.poll(() => fileText(page, 'Welcome.md'), { timeout: 5000 }).toContain('type. Left.')
		await page.waitForTimeout(1000)
		expect(await fileText(page, 'Welcome.md')).not.toContain('Right. ')
		// Redo brings it back in both.
		await page.keyboard.press(`${mod}+Shift+z`)
		await expect(l).toContainText('Right. ')
		expect(errors).toEqual([])
	})
})

test('dragging a tab shows a split preview only where it would dock beside another tab', async ({ page }) => {
	await start(page)
	await row(page, 'Second').click({ modifiers: [mod] })
	await expect(tabs(page)).toHaveCount(2)
	const zone = page.locator('.parasol-dgroup-zone')
	const body = (await page.locator('[data-dgroup] .parasol-dgroup-stage').first().boundingBox())!
	const tab = (await tabs(page).nth(1).boundingBox())!
	await page.mouse.move(tab.x + tab.width / 2, tab.y + tab.height / 2)
	await page.mouse.down()
	await page.mouse.move(tab.x + tab.width / 2 + 6, tab.y + tab.height / 2)
	// Over the middle of its own group: dropping there does nothing, so no preview.
	await page.mouse.move(body.x + body.width / 2, body.y + body.height / 2, { steps: 8 })
	await expect(zone).toHaveCount(0)
	// At the group's right edge it splits off from the other tab: a preview.
	await page.mouse.move(body.x + body.width - 10, body.y + body.height / 2, { steps: 8 })
	await expect(zone).toHaveCount(1)
	// The top edge isn't offered until there's a top-and-bottom split.
	await page.mouse.move(body.x + body.width / 2, body.y + 12, { steps: 8 })
	await expect(page.locator('.parasol-dgroup-stage[data-zone="up"]')).toHaveCount(0)
	await page.mouse.move(body.x + body.width / 2, body.y + body.height - 12, { steps: 8 })
	await expect(page.locator('.parasol-dgroup-stage[data-zone="down"]')).toHaveCount(1)
	await page.mouse.move(body.x + body.width - 10, body.y + body.height / 2, { steps: 8 })
	await expect(zone).toHaveCount(1)
	await page.mouse.up()
	await expect(page.locator('[data-dgroup]')).toHaveCount(2)
	// Now each group holds one tab: dragging it around its own group docks it beside nothing.
	const lone = page.locator('[data-dgroup]').nth(1)
	const box = (await lone.locator('.parasol-dgroup-stage').boundingBox())!
	const t = (await lone.locator('.parasol-dtab').boundingBox())!
	await page.mouse.move(t.x + t.width / 2, t.y + t.height / 2)
	await page.mouse.down()
	await page.mouse.move(t.x + t.width / 2 + 6, t.y + t.height / 2)
	await page.mouse.move(box.x + box.width - 10, box.y + box.height / 2, { steps: 8 })
	await page.mouse.move(box.x + 10, box.y + box.height / 2, { steps: 8 })
	await expect(zone).toHaveCount(0)
	await page.keyboard.press('Escape')
	await page.mouse.up()
	await expect(page.locator('[data-dgroup]')).toHaveCount(2)
})

test('a tab pulled down from its bar offers no split until it has crossed a strip under the bar; frames let the drag through', async ({ page }) => {
	await start(page)
	await row(page, 'Second').click({ modifiers: [mod] })
	await expect(tabs(page)).toHaveCount(2)
	const zone = page.locator('.parasol-dgroup-zone')
	const body = (await page.locator('[data-dgroup] .parasol-dgroup-stage').first().boundingBox())!
	const tab = (await tabs(page).nth(1).boundingBox())!
	await page.mouse.move(tab.x + tab.width / 2, tab.y + tab.height / 2)
	await page.mouse.down()
	await page.mouse.move(tab.x + tab.width / 2 + 6, tab.y + tab.height / 2)
	// Straight down, near the left edge but just under the bar: nothing yet.
	await page.mouse.move(body.x + 10, body.y + 40, { steps: 6 })
	await expect(zone).toHaveCount(0)
	// While a tab is carried no frame takes the pointer (a PDF's viewer would keep the drag).
	expect(await page.evaluate(() => document.documentElement.hasAttribute('data-parasol-tab-drag'))).toBe(true)
	// Past the strip, the left edge is offered.
	await page.mouse.move(body.x + 10, body.y + 160, { steps: 6 })
	await expect(page.locator('.parasol-dgroup-stage[data-zone="left"]')).toHaveCount(1)
	await page.keyboard.press('Escape')
	await page.mouse.up()
	expect(await page.evaluate(() => document.documentElement.hasAttribute('data-parasol-tab-drag'))).toBe(false)
	await expect(page.locator('[data-dgroup]')).toHaveCount(1)
})

// With the tab bar shown, the notes list's toggle leads it and the side pane's ends it (VS Code's,
// Obsidian's): the page's own bar keeps only its note's buttons. One tab: they're back in the page's bar.
test('with tabs, the pane toggles move into the tab bar', async ({ page }) => {
	// The installed app's overlay (window-controls.spec.ts): the browser's ⋯ takes the last 44px.
	await page.addInitScript(() => {
		const o = new EventTarget() as EventTarget & { visible: boolean; getTitlebarAreaRect(): DOMRect }
		o.visible = true
		o.getTitlebarAreaRect = () => new DOMRect(78, 0, innerWidth - 78 - 44, 32)
		Object.defineProperty(navigator, 'windowControlsOverlay', { value: o, configurable: true })
	})
	await start(page)
	const bar = page.getByTestId('note-tabs-tabs')
	const pageBar = page.locator('[data-dgroup] .dv-bar')
	await expect(pageBar.getByTestId('notes-toggle')).toBeVisible()
	await row(page, 'Second').click({ modifiers: [mod] })
	await expect(tabs(page)).toHaveCount(2)
	await expect(page.getByTestId('notes-toggle')).toHaveCount(1)
	await expect(page.getByTestId('note-tabs-start').getByTestId('notes-toggle')).toBeVisible()
	// Left of the first tab.
	const toggle = (await page.getByTestId('note-tabs-start').getByTestId('notes-toggle').boundingBox())!
	expect(toggle.x + toggle.width).toBeLessThanOrEqual((await tabs(page).first().boundingBox())!.x)
	expect(toggle.y).toBeLessThan((await bar.boundingBox())!.y + (await bar.boundingBox())!.height)
	// The side pane shut: its toggle ends the tab bar, not the page's bar.
	await page.getByTestId('side-close').click()
	await expect(page.getByTestId('side-toggle')).toHaveCount(1)
	const side = page.getByTestId('note-tabs-end').getByTestId('side-toggle')
	await expect(side).toBeVisible()
	await expect(pageBar.first().getByTestId('side-toggle')).toHaveCount(0)
	// Its tooltip opens below it, clear of the browser's ⋯ at the top right.
	await side.hover()
	const tip = page.locator('.parasol-shell-tooltip, [data-parasol-tooltip], [role="tooltip"]').filter({ hasText: 'Show Side Pane' }).first()
	await expect(tip).toBeVisible()
	const tipBox = (await tip.boundingBox())!
	const sideBox = (await side.boundingBox())!
	expect(tipBox.y).toBeGreaterThanOrEqual(sideBox.y + sideBox.height)
	expect(tipBox.y).toBeGreaterThanOrEqual(32)
	await page.screenshot({ path: '/private/tmp/claude-501/s/499695982959/scratchpad/r9/tab-toggles.png', clip: { x: 0, y: 0, width: 1400, height: 140 } })
	// Back to one tab: the toggles go back to the page's bar.
	await tabs(page).filter({ hasText: 'Second' }).locator('.parasol-dtab-close').click()
	await expect(tabs(page)).toHaveCount(0)
	await expect(pageBar.getByTestId('notes-toggle')).toBeVisible()
	await expect(pageBar.getByTestId('side-toggle')).toBeVisible()
})

// Picking a tab shows its note in the notes list: the list goes to the note's folder when it
// doesn't show it, and scrolls to it (the least scroll that brings it into view, as lists do).
test('picking a tab shows its note in the notes list', async ({ page }) => {
	await start(page)
	// Forty newer notes, so Welcome is far down the list; and a folder with a note of its own.
	await page.evaluate(async () => {
		const dir = await (await navigator.storage.getDirectory()).getDirectoryHandle('Notes')
		for (let i = 0; i < 40; i++) {
			const w = await (await dir.getFileHandle(`Filler ${i}.md`, { create: true })).createWritable()
			await w.write(`Filler ${i}.\n`)
			await w.close()
		}
		const sub = await dir.getDirectoryHandle('Archive', { create: true })
		const w = await (await sub.getFileHandle('Deep.md', { create: true })).createWritable()
		await w.write('Deep in the archive.\n')
		await w.close()
		window.dispatchEvent(new Event('focus'))
	})
	await expect(row(page, 'Filler 39')).toBeVisible()
	await page.getByTestId('folder').filter({ hasText: 'Archive' }).click()
	await row(page, 'Deep').click({ modifiers: [mod] })
	await expect(tabs(page)).toHaveText(['Welcome', 'Deep'])
	await expect(page.locator('.pw-notes .parasol-list-header')).toContainText('Archive')
	// Welcome's tab: back to its folder, scrolled to it, picked.
	await tabs(page).filter({ hasText: 'Welcome' }).click()
	await expect(page.locator('.pw-notes .parasol-list-header')).toContainText('On This Device')
	await expect(selectedTitle(page)).toHaveText('Welcome')
	await expect(row(page, 'Welcome')).toBeInViewport({ ratio: 1 })
	// Deep's tab: to Archive.
	await tabs(page).filter({ hasText: 'Deep' }).click()
	await expect(page.locator('.pw-notes .parasol-list-header')).toContainText('Archive')
	await expect(selectedTitle(page)).toHaveText('Deep')
	// A list that shows the note stays as it is (All Notes shows every note).
	await page.getByTestId('all-notes').click()
	await expect(page.locator('.pw-notes .parasol-list-header')).toContainText('All Notes')
	await tabs(page).filter({ hasText: 'Welcome' }).click()
	await expect(page.locator('.pw-notes .parasol-list-header')).toContainText('All Notes')
	await expect(row(page, 'Welcome')).toBeInViewport({ ratio: 1 })
})

// Focus Mode: with tabs open, the tab bar slides away with the page's bar, the two as one block,
// and comes back with it; the text doesn't move.
test('Focus Mode slides the tab bar away with the page bar', async ({ page }) => {
	await start(page)
	await row(page, 'Second').click({ modifiers: [mod] })
	await expect(tabs(page)).toHaveCount(2)
	const bar = page.locator('[data-dgroup] > .parasol-dgroup-bar')
	const pageBar = page.locator('[data-dgroup] .dv-bars')
	const title = page.locator('[data-dgroup] .dv-title-field')
	const before = (await title.boundingBox())!.y
	await page.mouse.move(700, 600)
	await page.keyboard.press('Meta+Shift+M')
	await expect(page.locator('article.dv-page.focus')).toBeVisible()
	// Both out of sight, above the pane's top.
	await expect.poll(async () => (await bar.boundingBox())!.y + (await bar.boundingBox())!.height).toBeLessThanOrEqual(1)
	await expect.poll(async () => (await pageBar.boundingBox())!.y + (await pageBar.boundingBox())!.height).toBeLessThanOrEqual(1)
	// Only the pane's own 8px inset, which Focus Mode drops with or without tabs.
	expect(Math.abs((await title.boundingBox())!.y - before)).toBeLessThanOrEqual(8.5)
	// Near the top, they come back together: the page's bar right under the tab bar.
	await page.mouse.move(700, 10)
	await expect.poll(async () => (await bar.boundingBox())!.y).toBeGreaterThanOrEqual(0)
	const b = (await bar.boundingBox())!
	await expect.poll(async () => Math.abs((await pageBar.boundingBox())!.y - (b.y + b.height))).toBeLessThan(1.5)
	await page.mouse.move(700, 600)
	await page.keyboard.press('Meta+Shift+M')
	await expect(page.locator('article.dv-page.focus')).toHaveCount(0)
	await expect.poll(async () => (await bar.boundingBox())!.y).toBeGreaterThanOrEqual(0)
	await expect.poll(async () => Math.abs((await title.boundingBox())!.y - before)).toBeLessThan(1)
	await expect(bar).not.toHaveAttribute('style', /margin/)
})
