import { expect, test, type Page } from '@playwright/test'

async function start(page: Page) {
	const errors: string[] = []
	page.on('pageerror', (e) => errors.push(e.message))
	await page.setViewportSize({ width: 1440, height: 900 })
	await page.goto('/')
	await page.getByTestId('welcome-private').click()
	const ed = page.locator('[data-testid="page"] .ProseMirror')
	await expect(ed).toBeVisible()
	return { errors, ed }
}
const sideTab = (page: Page, name: string) => page.getByTestId('side-tabs').getByRole('tab', { name })

test('Headings lists the headings and zooms into one', async ({ page }) => {
	const { errors, ed } = await start(page)
	await ed.click()
	await page.keyboard.press('Meta+ArrowDown')
	await page.keyboard.type('\n## Part one\nFirst words.\n## Part two\nSecond words.')
	await sideTab(page, 'Headings').click()
	const items = page.getByTestId('headings').getByTestId('page-outline-item')
	await expect(items).toHaveText(['How it’s organized', 'Try these first', 'Part one', 'Part two'])
	await page.getByTestId('headings').getByTestId('page-outline-drill').nth(3).click()
	await expect(page.getByTestId('heading-path')).toBeVisible()
	await expect(ed).toContainText('Second words.')
	await expect(ed.getByText('First words.')).toBeHidden()
	await page.getByTestId('heading-path-page').click()
	await expect(ed.getByText('First words.')).toBeVisible()
	expect(errors).toEqual([])
})

test('Focus Mode puts the panes away and brings them back', async ({ page }) => {
	await start(page)
	await expect(page.getByTestId('side-tabs')).toBeVisible()
	await page.keyboard.press('Meta+Shift+M')
	await expect(page.getByTestId('side-tabs')).not.toBeInViewport()
	await expect(page.getByTestId('new-note')).not.toBeInViewport()
	await expect(page.locator('article.dv-page.focus')).toBeVisible()
	await page.keyboard.press('Meta+Shift+M')
	await expect(page.getByTestId('side-tabs')).toBeInViewport()
	await expect(page.getByTestId('new-note')).toBeInViewport()
})

test('Paper Mode and Hemingway Mode turn on from the note menu', async ({ page }) => {
	const { ed } = await start(page)
	await page.getByTestId('note-menu-button').click()
	// No Writing submenu: the modes are in the menu itself, Paper's options under it once it's on.
	await expect(page.getByTestId('paper-options')).toHaveCount(0)
	await page.getByTestId('writing-paper').click()
	await expect(page.locator('article.dv-page.paper')).toBeVisible()
	await expect(page.getByTestId('paper-options')).toBeVisible()
	await page.keyboard.press('Escape')
	await expect(page.getByRole('menu')).toHaveCount(0)
	await ed.getByText('Delete this note').click()
	await page.keyboard.press('Meta+Alt+E')
	// Hemingway: every paragraph but the one being typed in fades.
	await expect(ed).toHaveClass(/pm-hw-dimming/)
	await page.keyboard.press('Meta+Alt+E')
	await expect(ed).not.toHaveClass(/pm-hw-dimming/)
})

test('a plugin turned off takes its tab and commands away', async ({ page }) => {
	await start(page)
	await expect(sideTab(page, 'Edit History')).toBeVisible()
	await expect(page.getByTestId('status-timer')).toBeVisible()
	await page.keyboard.press('Meta+,')
	await page.getByRole('dialog').getByText('Plugins', { exact: true }).click()
	await page.getByTestId('plugin-timer').click()
	await page.getByTestId('plugin-edit-history').click()
	await page.keyboard.press('Escape')
	await expect(sideTab(page, 'Edit History')).toHaveCount(0)
	await expect(page.getByTestId('status-timer')).toHaveCount(0)
	await page.keyboard.press('Meta+K')
	await page.keyboard.type('Start Timer')
	await expect(page.getByRole('option', { name: /Start Timer/ })).toHaveCount(0)
	await page.keyboard.press('Escape')
	await page.reload()
	await expect(page.getByTestId('side-tabs')).toBeVisible()
	await expect(sideTab(page, 'Edit History')).toHaveCount(0)
})

test('the writing timer starts from the status bar, with no side-pane tab', async ({ page }) => {
	await start(page)
	await expect(sideTab(page, 'Writing Timer')).toHaveCount(0)
	await page.getByTestId('status-timer-start').click()
	await expect(page.getByTestId('status-timer-start')).toHaveCount(0)
})

test('the word count shows under the page', async ({ page }) => {
	const { ed } = await start(page)
	await expect(page.locator('main')).toContainText(/\d+ words/)
	await ed.getByText('Delete this note').click()
	await page.keyboard.press('End')
	await page.keyboard.type(' one two three')
	await sideTab(page, 'Note Info').click()
	const before = Number((await page.locator('[data-field="words"]').textContent())?.replace(/,/g, ''))
	expect(before).toBeGreaterThan(30)
})

test('Nebula Sans can be picked as the editor font', async ({ page }) => {
	const { ed } = await start(page)
	await page.keyboard.press('Meta+,')
	await page.getByRole('dialog').getByText('Editor', { exact: true }).click()
	await page.getByTestId('writing-text-font').click()
	await page.getByRole('option', { name: 'Nebula Sans' }).click()
	await page.keyboard.press('Escape')
	await page.keyboard.press('Escape')
	await expect.poll(() => ed.evaluate((el) => getComputedStyle(el).fontFamily)).toContain('Nebula Sans')
	await expect.poll(() => page.evaluate(() => document.fonts.check('16px "Nebula Sans"'))).toBe(true)
})

test('the note bar: breadcrumbs open their folder, Bookmark and Focus Mode are buttons', async ({ page }) => {
	const { ed } = await start(page)
	await expect(ed).toBeVisible()
	await page.getByTestId('notes-toggle').click()
	await expect(page.getByTestId('new-note')).not.toBeInViewport()
	await page.getByTestId('crumbs-item').first().click()
	await expect(page.getByTestId('new-note')).toBeInViewport()
	await expect(page.getByTestId('crumbs-item').last()).toHaveAttribute('aria-current', 'location')
	await page.getByTestId('bookmark').click()
	await expect(page.getByTestId('bookmark')).toHaveAttribute('aria-pressed', 'true')
	await page.getByTestId('bookmarks').click()
	await expect(page.getByTestId('note')).toHaveCount(1)
	await page.getByTestId('all-notes').click()
	await expect(page.locator('.parasol-list-header-title')).toHaveText('All Notes')
	await page.getByTestId('focus-button').click()
	await expect(page.getByTestId('focus-button')).toHaveCount(0)
})

test('switching notes in Paper Mode draws the new page and keeps the desk in every frame', async ({ page }) => {
	// Paper Mode for every note, on a painting; Third has a painting of its own.
	await page.addInitScript(() => {
		localStorage.setItem('parasol:writing', JSON.stringify({ paper: { image: 'painting-a-marine', newDocs: true } }))
		localStorage.setItem('parasol:writing-page-desk', JSON.stringify({ 'private:Third.md': { color: '#334455', image: 'painting-starry-night' } }))
	})
	const { errors } = await start(page)
	await page.evaluate(async () => {
		const dir = await (await navigator.storage.getDirectory()).getDirectoryHandle('Notes')
		for (const name of ['Second', 'Third']) {
			const w = await (await dir.getFileHandle(`${name}.md`, { create: true })).createWritable()
			await w.write(`The ${name.toLowerCase()} note.\n`)
			await w.close()
		}
		window.dispatchEvent(new Event('focus'))
	})
	const row = (title: string) => page.getByTestId('note').filter({ has: page.locator('.parasol-list-item-title', { hasText: title }) })
	await expect(row('Third')).toBeVisible()
	await expect(page.locator('article.dv-page.paper')).toBeVisible()
	// Every frame from just before each switch until a while after: what's on screen.
	type Frame = { paper: boolean; desk: number; picture: string; text: string | null }
	const record = () =>
		page.evaluate(() => {
			const w = window as unknown as { frames: Frame[] }
			const ids = new WeakMap<Element, number>()
			let n = 0
			const id = (e: Element | null) => (e ? (ids.get(e) ?? (ids.set(e, ++n), n)) : 0)
			w.frames = []
			const sample = () => {
				const layer = document.querySelector<HTMLElement>('.parasol-paper-desk-layer[data-active="true"]')
				w.frames.push({
					paper: !!document.querySelector('[data-testid="page"].paper [data-parasol-paper-sheet]'),
					desk: id(document.querySelector('[data-parasol-paper-desk]')),
					picture: layer ? `${(layer.style.backgroundImage.match(/paper\/([a-z-]+)/) ?? [])[1]}:${getComputedStyle(layer).opacity}` : '',
					text: document.querySelector('[data-testid="page"] .ProseMirror')?.textContent?.slice(0, 16) ?? null,
				})
				if (w.frames.length < 40) requestAnimationFrame(sample)
			}
			requestAnimationFrame(sample)
		})
	const frames = () => page.evaluate(() => (window as unknown as { frames: Frame[] }).frames)
	for (const [to, text, picture] of [
		['Second', 'The second note.', 'a-marine-date-george-inness-american'],
		['Welcome', 'Your notes are p', 'a-marine-date-george-inness-american'],
		['Third', 'The third note.', 'starry-night-millet'],
		['Second', 'The second note.', 'a-marine-date-george-inness-american'],
	]) {
		await record()
		await row(to).click()
		await expect(page.locator('[data-testid="page"] .ProseMirror')).toContainText(text)
		await expect.poll(async () => (await frames()).length).toBe(40)
		const seen = await frames()
		// Never a frame without the page on its sheet, or without its text: the note before stays until the new one draws.
		expect(seen.filter((f) => !f.paper || !f.text)).toEqual([])
		// One desk all along: it isn't made again, so its picture never loads again.
		expect(new Set(seen.map((f) => f.desk)).size).toBe(1)
		// The new page comes with its desk's picture: decoded before the swap, so never a frame of the desk's color alone.
		const at = seen.findIndex((f) => f.text?.startsWith(text))
		expect(at).toBeGreaterThan(0)
		expect(seen[at].picture.split(':')[0]).toBe(picture)
		expect(seen.filter((f) => !f.picture)).toEqual([])
		// The same picture never fades.
		if (seen[at - 1].picture.split(':')[0] === picture) expect(seen.filter((f) => !f.picture.endsWith(':1'))).toEqual([])
	}
	expect(errors).toEqual([])
})
