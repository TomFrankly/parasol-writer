import { expect, test, type Page } from '@playwright/test'

// The installed app's title bar (src/lib/window-controls.ts). Playwright can't turn on the real
// Window Controls Overlay, so these stub `navigator.windowControlsOverlay` before the app loads:
// the strip it leaves free is what the real one reports, and the app lays its top rows out by it.
const SHOTS = '/private/tmp/claude-501/s/499695982959/scratchpad'
const STRIP_H = 32
// macOS: the traffic lights take the first 78px. Windows: its three buttons the last 138px.
const MAC = { start: 78, end: 0 }
const WINDOWS = { start: 0, end: 138 }

async function overlay(page: Page, controls: { start: number; end: number }) {
	await page.addInitScript(
		([start, end, h]) => {
			const o = new EventTarget() as EventTarget & { visible: boolean; getTitlebarAreaRect(): DOMRect }
			o.visible = true
			o.getTitlebarAreaRect = () => new DOMRect(start, 0, innerWidth - start - end, h)
			Object.defineProperty(navigator, 'windowControlsOverlay', { value: o, configurable: true })
		},
		[controls.start, controls.end, STRIP_H],
	)
}

async function open(page: Page) {
	await page.goto('/')
	await page.getByTestId('welcome-private').click()
	await expect(page.locator('[data-testid="page"] .ProseMirror')).toBeVisible()
}

/** Each top row's box, its first and last buttons', and its drag regions. */
const topRows = (page: Page) =>
	page.evaluate(() =>
		[...document.querySelectorAll<HTMLElement>('[data-wco-row]')].map((row) => {
			const buttons = [...row.querySelectorAll<HTMLElement>('button')].filter((b) => b.getBoundingClientRect().width > 0)
			const region = (el: Element) => getComputedStyle(el).getPropertyValue('-webkit-app-region') || getComputedStyle(el).getPropertyValue('app-region')
			const r = row.getBoundingClientRect()
			return {
				cls: row.className,
				kind: row.getAttribute('data-wco-row'),
				left: r.left,
				right: r.right,
				top: r.top,
				height: r.height,
				region: region(row),
				buttonRegions: buttons.map(region),
				first: buttons[0] && { left: buttons[0].getBoundingClientRect().left, top: buttons[0].getBoundingClientRect().top, bottom: buttons[0].getBoundingClientRect().bottom },
				last: buttons.at(-1) && { right: buttons.at(-1)!.getBoundingClientRect().right },
			}
		}),
	)

test('with the overlay on, the sidebar header shares the traffic lights’ row', async ({ page }) => {
	await overlay(page, MAC)
	await open(page)
	await expect(page.locator('html')).toHaveAttribute('data-wco', '')
	await expect.poll(async () => (await topRows(page)).length).toBeGreaterThanOrEqual(3)
	// The sidebar's toggle comes first, just past the lights; Search and New Note end the row.
	const toggle = page.locator('.parasol-sidebar-head .parasol-sidebar-toggle')
	await expect.poll(async () => (await toggle.boundingBox())!.x).toBeGreaterThanOrEqual(MAC.start)
	const rows = await topRows(page)
	const head = rows.find((r) => r.cls.includes('parasol-sidebar-head'))!
	expect(head.kind).toBe('start')
	const box = (await toggle.boundingBox())!
	expect(box.x).toBeGreaterThanOrEqual(MAC.start)
	// Right against the lights' space: no gap of its own past theirs.
	expect(box.x).toBeLessThan(MAC.start + 4)
	expect(head.first!.left).toBe(box.x)
	const order = await page.locator('.parasol-sidebar-head button').evaluateAll((bs) => bs.map((b) => b.getAttribute('data-testid') ?? b.className))
	expect(order).toEqual([expect.stringContaining('parasol-sidebar-toggle'), 'search', 'sidebar-new-note'])
	await expect(page.getByTestId('sidebar-new-note')).toHaveAccessibleName('New Note')
	for (const r of rows) {
		// Every top row starts at the window's top edge, as tall as the strip, its buttons centered on it.
		expect(r.top).toBe(0)
		expect(r.height).toBeGreaterThanOrEqual(STRIP_H)
		const mid = (r.first!.top + r.first!.bottom) / 2
		expect(Math.abs(mid - STRIP_H / 2)).toBeLessThanOrEqual(2)
		// The row drags the window; its buttons still click.
		expect(r.region).toBe('drag')
		expect(new Set(r.buttonRegions)).toEqual(new Set(['no-drag']))
	}
	// The main area's top bar is in the same row, beside the sidebar's.
	expect(rows.some((r) => r.cls.includes('dv-bar') && r.left > head.right - 1)).toBe(true)
	await page.screenshot({ path: `${SHOTS}/wco-sidebar-shown.png` })
	await page.screenshot({ path: `${SHOTS}/wco-sidebar-shown-top.png`, clip: { x: 0, y: 0, width: 1400, height: 120 } })
})

test('with the sidebar folded, the next pane’s top bar starts past the lights', async ({ page }) => {
	await overlay(page, MAC)
	await open(page)
	await page.getByRole('button', { name: 'Collapse sidebar' }).click()
	await expect(page.getByRole('navigation', { name: 'Parasol Writer' })).toHaveAttribute('data-mode', 'rail')
	// The rail is narrower than the lights: its button goes under them.
	const nav = page.getByRole('navigation', { name: 'Parasol Writer' })
	await expect(nav.locator('.parasol-sidebar-head')).toHaveAttribute('data-wco-row', 'covered')
	await expect.poll(async () => (await nav.locator('.parasol-sidebar-toggle').boundingBox())!.y).toBeGreaterThanOrEqual(STRIP_H)
	// The notes list's header is the first top bar now.
	const notes = page.locator('.parasol-list-header').first()
	await expect(notes).toHaveAttribute('data-wco-row', 'start')
	await expect.poll(async () => (await notes.locator('button').first().boundingBox())!.x).toBeGreaterThanOrEqual(MAC.start)
	await page.screenshot({ path: `${SHOTS}/wco-sidebar-rail.png`, clip: { x: 0, y: 0, width: 1400, height: 160 } })

	// The notes list hidden too: the page's bar leads, its notes toggle just past the lights.
	await page.getByTestId('notes-toggle').click()
	const bar = page.getByTestId('page-bar')
	await expect(bar).toHaveAttribute('data-wco-row', 'start')
	await expect.poll(async () => (await page.getByTestId('notes-toggle').boundingBox())!.x).toBeGreaterThanOrEqual(MAC.start)
	await page.screenshot({ path: `${SHOTS}/wco-sidebar-rail-notes-hidden.png`, clip: { x: 0, y: 0, width: 1400, height: 160 } })
})

test('in Focus mode, the hidden sidebar leaves the page bar by the lights', async ({ page }) => {
	await overlay(page, MAC)
	await open(page)
	await page.getByTestId('focus-button').click()
	await expect(page.locator('nav.parasol-sidebar:not([aria-hidden])')).toHaveAttribute('data-mode', 'hidden')
	const bar = page.getByTestId('page-bar')
	await expect(bar).toHaveAttribute('data-wco-row', 'start')
	await expect.poll(async () => (await bar.locator('button').first().boundingBox())!.x).toBeGreaterThanOrEqual(MAC.start)
	await page.screenshot({ path: `${SHOTS}/wco-focus.png`, clip: { x: 0, y: 0, width: 1400, height: 160 } })
})

test('on Windows, the top-right row keeps clear of the window’s buttons', async ({ page }) => {
	await overlay(page, WINDOWS)
	await open(page)
	const width = page.viewportSize()!.width
	await expect.poll(async () => (await topRows(page)).filter((r) => r.kind?.includes('end')).length).toBe(1)
	const rows = await topRows(page)
	const end = rows.find((r) => r.kind?.includes('end'))!
	expect(end.right).toBe(width)
	expect(end.last!.right).toBeLessThanOrEqual(width - WINDOWS.end)
	// Nothing at the left to make room for.
	expect(rows.some((r) => r.kind?.includes('start'))).toBe(false)
	await page.screenshot({ path: `${SHOTS}/wco-windows.png`, clip: { x: 0, y: 0, width: 1400, height: 120 } })
})

// The browser paints one color (theme-color) behind its buttons at both ends: the traffic lights'
// box and the ⋯'s. With the sidebar open it's the sidebar's (the lights sit on it); with it folded
// to its rail, the pane's at the top right. A dialog's scrim dims it as it dims the panes.
test('with the overlay on, the browser’s button boxes take the color under them', async ({ page }) => {
	const MAC_MENU = { start: MAC.start, end: 44 }
	await page.addInitScript(() => localStorage.setItem('parasol-writer:theme', JSON.stringify({ choice: 'warmStudioLight' })))
	await overlay(page, MAC_MENU)
	await open(page)
	const meta = () => page.evaluate(() => document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')!.content)
	/** The painted background of `sel` (or its first ancestor with one), as rgb(). */
	const surface = (sel: string) =>
		page.evaluate((s) => {
			let bg = getComputedStyle(document.body).backgroundColor
			for (let el: Element | null = document.querySelector(s); el && el !== document.documentElement; el = el.parentElement) {
				const c = getComputedStyle(el).backgroundColor
				if (c && !/^(transparent|rgba\(.*,\s*0\))$/.test(c)) {
					bg = c
					break
				}
			}
			const ctx = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d')!
			ctx.fillStyle = bg
			ctx.fillRect(0, 0, 1, 1)
			const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data
			return `rgb(${r}, ${g}, ${b})`
		}, sel)
	const sidebar = await surface('.parasol-sidebar-head')
	await expect.poll(meta).toBe(sidebar)
	// The sidebar folded: the side pane's surface, at the top right.
	await page.locator('.parasol-sidebar-head .parasol-sidebar-toggle').click()
	await expect.poll(meta).toBe(await surface('.pw-pane-bar'))
	const pane = await meta()
	// The command palette's scrim: darker than the pane, but not black.
	await page.keyboard.press('Meta+k')
	await expect(page.getByRole('dialog')).toBeVisible()
	const lum = (c: string) => c.match(/\d+/g)!.slice(0, 3).reduce((s, n) => s + Number(n), 0)
	await expect.poll(async () => lum(await meta())).toBeLessThan(lum(pane) - 15)
	expect(lum(await meta())).toBeGreaterThan(150)
	await page.keyboard.press('Escape')
	await expect.poll(meta).toBe(pane)
	// The side pane shut too: the page's surface is at the top right now.
	await page.getByTestId('side-close').click()
	await expect.poll(meta).toBe(await surface('.dv-bar'))
})

test('without the overlay nothing changes', async ({ page }) => {
	await open(page)
	await expect(page.locator('html')).not.toHaveAttribute('data-wco')
	expect(await page.locator('[data-wco-row]').count()).toBe(0)
	const head = page.getByRole('navigation', { name: 'Parasol Writer' }).locator('.parasol-sidebar-head')
	expect((await head.boundingBox())!.height).toBe(48)
	expect(await head.evaluate((el) => getComputedStyle(el).getPropertyValue('-webkit-app-region') || 'none')).not.toBe('drag')
	// The toggle still leads the sidebar's header, at its usual place.
	const toggle = (await head.locator('.parasol-sidebar-toggle').boundingBox())!
	expect(toggle.x).toBeLessThan(MAC.start)
	await page.screenshot({ path: `${SHOTS}/wco-off.png`, clip: { x: 0, y: 0, width: 1400, height: 120 } })
})

test('turning the overlay off puts the title bar back', async ({ page }) => {
	await overlay(page, MAC)
	await open(page)
	await expect(page.locator('html')).toHaveAttribute('data-wco', '')
	await page.evaluate(() => {
		const o = (navigator as unknown as { windowControlsOverlay: EventTarget & { visible: boolean } }).windowControlsOverlay
		o.visible = false
		o.dispatchEvent(new Event('geometrychange'))
	})
	await expect(page.locator('html')).not.toHaveAttribute('data-wco')
	await expect(page.locator('[data-wco-row]')).toHaveCount(0)
})

// Installed with the browser's title bar showing: `(display-mode: standalone)`. Chromium can't
// emulate display-mode, so the page's matchMedia answers it.
async function installed(page: Page) {
	await page.addInitScript(() => {
		const real = window.matchMedia.bind(window)
		window.matchMedia = (q: string) => {
			if (!q.includes('display-mode: standalone')) return real(q)
			const quiet = () => {}
			return { matches: true, media: q, onchange: null, addEventListener: quiet, removeEventListener: quiet, addListener: quiet, removeListener: quiet, dispatchEvent: () => false } as MediaQueryList
		}
	})
}
const line = (page: Page) =>
	page.evaluate(() => {
		const after = getComputedStyle(document.querySelector('.parasol-desktop-shell')!, '::after')
		return after.content !== 'none' && after.height === '1px' ? after.backgroundColor : null
	})
const flush = (page: Page) => page.addInitScript(() => localStorage.setItem('parasol-writer:look', JSON.stringify({ layout: 'flush' })))

test('installed with the title bar showing, the flush layout has a line under it', async ({ page }) => {
	await installed(page)
	await flush(page)
	await open(page)
	await expect(page.locator('html')).toHaveAttribute('data-installed', '')
	await expect(page.locator('html')).not.toHaveAttribute('data-parasol-layout')
	const border = await page.evaluate(() => {
		const probe = document.body.appendChild(Object.assign(document.createElement('div'), { style: 'background: var(--border-subtle)' }))
		const c = getComputedStyle(probe).backgroundColor
		probe.remove()
		return c
	})
	await expect.poll(() => line(page)).toBe(border)
	await page.screenshot({ path: `${SHOTS}/wco-flush-installed-line.png`, clip: { x: 0, y: 0, width: 1400, height: 80 } })
})

test('the line shows only installed, flush and without the overlay', async ({ page }) => {
	// In a browser tab.
	await flush(page)
	await open(page)
	expect(await line(page)).toBeNull()
})

test('no line in the inset layout, installed', async ({ page }) => {
	await installed(page)
	await open(page)
	await expect(page.locator('html')).toHaveAttribute('data-parasol-layout', 'inset')
	expect(await line(page)).toBeNull()
})

test('no line with the overlay on', async ({ page }) => {
	await installed(page)
	await flush(page)
	await overlay(page, MAC)
	await open(page)
	await expect(page.locator('html')).toHaveAttribute('data-wco', '')
	expect(await line(page)).toBeNull()
})

// Flush, with the sidebar folded to its rail: the rule under the top row runs on over the rail
// to the window's left edge, at the same height and color as the page's.
test('flush, the top row’s rule runs over the folded sidebar', async ({ page }) => {
	await flush(page)
	await overlay(page, MAC)
	await open(page)
	await page.locator('.parasol-sidebar-head .parasol-sidebar-toggle').click()
	await expect(page.locator('.parasol-sidebar-head[data-wco-row="covered"]')).toHaveCount(1)
	const [rail, page_] = await page.evaluate(() => {
		const head = getComputedStyle(document.querySelector('.parasol-sidebar-head[data-wco-row="covered"]')!)
		const bar = document.querySelector<HTMLElement>('.dv-bar')!
		return [
			{ image: head.backgroundImage, y: head.backgroundPositionY },
			{ bottom: bar.getBoundingClientRect().bottom },
		]
	})
	expect(rail.image).toContain('linear-gradient')
	expect(parseFloat(rail.y) + 1).toBeCloseTo(page_.bottom, 0)
})
