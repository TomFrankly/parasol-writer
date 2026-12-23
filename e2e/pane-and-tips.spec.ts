import { expect, test, type Page } from '@playwright/test'

// The side pane's slide, the tooltips' timing, and what a paste from a web page brings with it.

async function start(page: Page) {
	const errors: string[] = []
	page.on('pageerror', (e) => errors.push(e.message))
	await page.setViewportSize({ width: 1440, height: 900 })
	await page.goto('/')
	await page.getByTestId('workspace-kind-database').click()
	await page.getByTestId('welcome-create').click()
	await expect(page.getByTestId('notes-list')).toBeAttached({ timeout: 15000 })
	await expect(page.getByTestId('row-page').locator('.ProseMirror').last()).toContainText('kept in a database')
	return { errors }
}

test('the side pane slides without laying the note out every frame, and turns around on the way', async ({ page }) => {
	const { errors } = await start(page)
	const dock = page.locator("[data-parasol-dock][data-side='end']").filter({ has: page.getByTestId('side-close') })
	const clip = dock.locator('> .parasol-dock-clip')
	const column = page.getByTestId('row-page').locator('.dv-inner')
	const still = () => expect(dock).not.toHaveAttribute('data-slide', /in|out/)
	const width = () => clip.evaluate((e) => Math.round(e.getBoundingClientRect().width))
	const left = () => column.evaluate((e) => Math.round(e.getBoundingClientRect().left))
	const press = () =>
		page.evaluate(() => [...document.querySelectorAll<HTMLElement>('[aria-label="Hide Side Pane"], [aria-label="Show Side Pane"]')].find((e) => !e.closest('[inert]'))!.click())
	await page.waitForTimeout(500)
	const open = { width: await width(), left: await left() }
	expect(open.width).toBeGreaterThan(200)

	const cdp = await page.context().newCDPSession(page)
	await cdp.send('Performance.enable')
	const layouts = async () => (await cdp.send('Performance.getMetrics')).metrics.find((m) => m.name === 'LayoutCount')!.value
	for (const shut of [true, false]) {
		const before = await layouts()
		await press()
		await page.waitForTimeout(500)
		await still()
		// It was one or two a frame: over 30.
		expect((await layouts()) - before).toBeLessThan(16)
		expect(await width()).toBe(shut ? 0 : open.width)
		if (shut) expect(await left()).toBeGreaterThan(open.left)
		else expect(await left()).toBe(open.left)
	}
	// Pressed again before it gets there: it ends where the last press says, with nothing left over.
	for (let i = 0; i < 3; i++) {
		await press()
		await page.waitForTimeout(50)
	}
	await page.waitForTimeout(500)
	await still()
	expect(await width()).toBe(0)
	expect(await column.evaluate((e) => e.getAnimations().length)).toBe(0)
	await press()
	await page.waitForTimeout(500)
	expect(await width()).toBe(open.width)
	expect(await left()).toBe(open.left)
	expect(errors).toEqual([])
})

test('after a tooltip has shown, crossing the window shows none, and the button beside it needs only a pause', async ({ page }) => {
	await start(page)
	const tip = page.locator('[data-parasol-shell-tooltip]:not([data-state="closed"])')
	const middle = async (id: string) => {
		const b = (await page.getByTestId(id).first().boundingBox())!
		return [b.x + b.width / 2, b.y + b.height / 2] as const
	}
	await page.evaluate(() => {
		const seen = ((window as unknown as { seen: string[] }).seen = [] as string[])
		new MutationObserver(() => {
			const t = document.querySelector('[data-parasol-shell-tooltip]:not([data-state="closed"])')?.textContent?.trim()
			if (t && seen.at(-1) !== t) seen.push(t)
		}).observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['data-state'] })
	})
	const focus = await middle('focus-button')
	await page.mouse.move(focus[0] - 3, focus[1])
	await page.mouse.move(...focus)
	await expect(tip).toContainText('Focus Mode')
	// The button beside it: well under the 700 ms a first one waits.
	const beside = await middle('bookmark')
	await page.mouse.move(...beside, { steps: 4 })
	await expect(tip).toContainText('Bookmark', { timeout: 500 })
	// Across the bars, the list and the sidebar, without stopping.
	await page.evaluate(() => ((window as unknown as { seen: string[] }).seen.length = 0))
	let at: readonly [number, number] = beside
	for (const to of [await middle('notes-toggle'), await middle('new-note'), [60, 60] as const, [200, 300] as const, await middle('side-close')]) {
		const n = Math.ceil(Math.hypot(to[0] - at[0], to[1] - at[1]) / 20)
		for (let i = 1; i <= n; i++) await page.mouse.move(at[0] + ((to[0] - at[0]) * i) / n, at[1] + ((to[1] - at[1]) * i) / n)
		at = to
	}
	expect(await page.evaluate(() => (window as unknown as { seen: string[] }).seen)).toEqual([])
})

test("a heading, link and quote pasted from a web page don't bring the page's look as formatting", async ({ page }) => {
	const { errors } = await start(page)
	const text = page.getByTestId('row-page').locator('.ProseMirror').last()
	await text.click()
	await page.keyboard.press('ControlOrMeta+End')
	await page.keyboard.press('Enter')
	await text.evaluate((el) => {
		const data = new DataTransfer()
		data.setData(
			'text/html',
			'<p style="orphans: 2; widows: 2; font-weight: 400">One <strong style="font-weight: 700">real</strong> word and <a href="https://example.com/" style="font-weight: 600; text-decoration: underline">a link</a>.</p><h2 style="box-sizing: border-box; font-weight: 700">Rule 1: Set Up</h2><blockquote style="font-style: italic"><p style="font-style: italic">A quote</p></blockquote>',
		)
		data.setData('text/plain', 'One real word')
		el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }))
	})
	const heading = text.locator('h2').filter({ hasText: 'Rule 1' })
	await expect(heading).toBeVisible()
	await expect(heading.locator('strong')).toHaveCount(0)
	await expect(text.locator('strong').filter({ hasText: 'real' })).toHaveCount(1)
	await expect(text.locator('blockquote em')).toHaveCount(0)
	await expect(text.locator('a strong, strong a, a u, u a')).toHaveCount(0)
	expect(errors).toEqual([])
})
