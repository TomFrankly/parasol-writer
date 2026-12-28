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

/** The title strip's box, its search field's, and their drag regions. */
const strip = (page: Page) =>
	page.evaluate(() => {
		const bar = document.querySelector<HTMLElement>('.parasol-titlebar')!
		const field = bar.querySelector<HTMLElement>('[data-testid="titlebar-search"]')!
		const region = (el: Element) => getComputedStyle(el).getPropertyValue('-webkit-app-region') || getComputedStyle(el).getPropertyValue('app-region')
		const box = (el: Element) => {
			const r = el.getBoundingClientRect()
			return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, height: r.height, width: r.width }
		}
		const panes = [...document.querySelectorAll<HTMLElement>('.parasol-sidebar, .parasol-desktop-main')].map((el) => el.getBoundingClientRect().top)
		return { bar: box(bar), field: box(field), region: region(bar), fieldRegion: region(field), panesTop: Math.max(...panes) }
	})

test('with the overlay on, a title strip runs across the window with the search field in its middle', async ({ page }) => {
	await page.setViewportSize({ width: 1400, height: 800 })
	await overlay(page, MAC)
	await open(page)
	await expect(page.locator('html')).toHaveAttribute('data-wco', '')
	const s = await strip(page)
	// Across the whole window, from the top, at least as tall as the overlay's strip.
	expect(s.bar.top).toBe(0)
	expect(s.bar.left).toBe(0)
	expect(s.bar.right).toBe(1400)
	expect(s.bar.height).toBeGreaterThanOrEqual(STRIP_H)
	expect(s.region).toBe('drag')
	expect(s.fieldRegion).toBe('no-drag')
	// Every pane starts under it.
	expect(s.panesTop).toBeGreaterThanOrEqual(s.bar.bottom)
	// The field has the same room above it as below it, to where the panes start (the inset
	// layout's gap doesn't add to it).
	expect(Math.abs((s.field.top - s.bar.top) - (s.panesTop - s.field.bottom))).toBeLessThan(1)
	// The field is centered in the window, clear of the lights.
	expect(Math.abs((s.field.left + s.field.right) / 2 - 700)).toBeLessThan(2)
	expect(s.field.left).toBeGreaterThan(MAC.start)
	await expect(page.getByTestId('titlebar-search')).toContainText('Search')
	// The sidebar's own Search button goes: the strip's field searches.
	await expect(page.locator('.parasol-sidebar-head').getByTestId('search')).toHaveCount(0)
	// It opens the command bar.
	await page.getByTestId('titlebar-search').click()
	await expect(page.locator('.parasol-palette')).toBeVisible()
	await page.screenshot({ path: `${SHOTS}/wco-strip-mac.png`, clip: { x: 0, y: 0, width: 1400, height: 120 } })
})

/** What a press at each point of the strip does: Chromium goes through the page in document order, a drag box adding to what moves the window and a no-drag box taking from it, seen or not. */
const presses = (page: Page, xs: number[]) =>
	page.evaluate((xs) => {
		const regions = [...document.querySelectorAll('*')].flatMap((el) => {
			const region = getComputedStyle(el).getPropertyValue('-webkit-app-region') || getComputedStyle(el).getPropertyValue('app-region')
			return region === 'drag' || region === 'no-drag' ? [{ region, box: el.getBoundingClientRect() }] : []
		})
		return xs.map((x) => regions.filter(({ box }) => box.left <= x && x < box.right && box.top <= 16 && 16 < box.bottom).at(-1)?.region ?? 'none')
	}, xs)

for (const kind of ['markdown', 'database', 'blocks'] as const)
	test(`${kind}: the strip moves the window on both sides of the search field, except under an open dialog`, async ({ page }) => {
		await page.setViewportSize({ width: 1400, height: 800 })
		await overlay(page, MAC)
		await page.goto('/')
		if (kind === 'markdown') await page.getByTestId('welcome-private').click()
		else {
			await page.getByTestId(`workspace-kind-${kind}`).click()
			await page.getByTestId('welcome-create').click()
		}
		await expect(page.locator('.ProseMirror').first()).toBeVisible()
		const at = [120, 300, 700, 1100, 1390]
		// The dialogs the app keeps ready are in the page by now.
		await expect(page.locator('[data-slot="dialog-card-box"]').first()).toBeAttached()
		expect(await presses(page, at)).toEqual(['drag', 'drag', 'no-drag', 'drag', 'drag'])
		await page.keyboard.press('ControlOrMeta+,')
		await expect(page.getByRole('dialog')).toBeVisible()
		expect(await presses(page, at)).toEqual(at.map(() => 'no-drag'))
		await page.keyboard.press('Escape')
		await expect(page.getByRole('dialog')).toHaveCount(0)
		await expect.poll(() => presses(page, at)).toEqual(['drag', 'drag', 'no-drag', 'drag', 'drag'])
	})

test('on Windows, the strip keeps clear of the window’s buttons', async ({ page }) => {
	await page.setViewportSize({ width: 800, height: 700 })
	await overlay(page, WINDOWS)
	await open(page)
	const s = await strip(page)
	// The field never runs under the buttons at the top right, even in a narrow window.
	expect(s.field.right).toBeLessThanOrEqual(800 - WINDOWS.end)
	expect(s.field.width).toBeGreaterThan(100)
	await page.screenshot({ path: `${SHOTS}/wco-strip-windows.png`, clip: { x: 0, y: 0, width: 800, height: 100 } })
})

test('in Focus mode the strip stays, with no line under it', async ({ page }) => {
	await overlay(page, MAC)
	await open(page)
	await page.keyboard.press('Meta+Shift+M')
	await expect(page.locator('article.dv-page.focus')).toBeVisible()
	await expect(page.getByTestId('titlebar-search')).toBeInViewport()
	// No line under it: the page runs up to the strip.
	expect(await page.locator('.parasol-titlebar').evaluate((el) => getComputedStyle(el).boxShadow)).toBe('none')
})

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
	// Both boxes sit on the title strip: its color, whatever is open below it.
	const stripColor = () => surface('.parasol-titlebar')
	await expect.poll(meta).toBe(await stripColor())
	const before = await meta()
	await page.locator('.parasol-sidebar-head .parasol-sidebar-toggle').click()
	await page.getByTestId('side-close').click()
	await page.waitForTimeout(600)
	expect(await meta()).toBe(before)
	// The command palette's scrim: darker than the strip, but not black.
	await page.keyboard.press('Meta+k')
	await expect(page.getByRole('dialog')).toBeVisible()
	const lum = (c: string) => c.match(/\d+/g)!.slice(0, 3).reduce((s, n) => s + Number(n), 0)
	await expect.poll(async () => lum(await meta())).toBeLessThan(lum(before) - 15)
	expect(lum(await meta())).toBeGreaterThan(150)
	await page.keyboard.press('Escape')
	await expect.poll(meta).toBe(before)
})

test('without the overlay nothing changes', async ({ page }) => {
	await open(page)
	await expect(page.locator('html')).not.toHaveAttribute('data-wco')
	await expect(page.locator('.parasol-titlebar')).toHaveCount(0)
	await expect(page.locator('.parasol-sidebar-head').getByTestId('search')).toBeVisible()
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
	await expect(page.locator('.parasol-titlebar')).toHaveCount(0)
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

// Flush: a line under the strip, where it meets the panes.
test('flush, a line runs under the title strip', async ({ page }) => {
	await flush(page)
	await overlay(page, MAC)
	await open(page)
	const shadow = await page.locator('.parasol-titlebar').evaluate((el) => getComputedStyle(el).boxShadow)
	expect(shadow).toContain('inset')
})

test('in the one-hue themes every sidebar icon keeps the theme’s hue, with the window in front or not', async ({ page }) => {
	await page.addInitScript(() => localStorage.setItem('parasol-writer:theme', JSON.stringify({ choice: 'hacker' })))
	await overlay(page, MAC)
	await open(page)
	/** Sidebar icons drawn gray: a color with no hue, or a grayscale filter. */
	const gray = () =>
		page.evaluate(() =>
			[...document.querySelectorAll<SVGElement>('.parasol-sidebar svg')].filter((el) => {
				if (el.getBoundingClientRect().width < 4) return false
				const [r, g, b] = (getComputedStyle(el).color.match(/[\d.]+/g) ?? []).map(Number)
				const gray = Math.max(r, g, b) - Math.min(r, g, b) < 25
				return gray || /grayscale/.test(getComputedStyle(el).filter)
			}).length,
		)
	expect(await gray()).toBe(0)
	await page.evaluate(() => {
		document.hasFocus = () => false
		window.dispatchEvent(new Event('blur'))
	})
	await expect(page.locator('.parasol-desktop-shell[data-inactive]')).toHaveCount(1)
	expect(await gray()).toBe(0)
})

test('with the overlay on, the Teleprompter’s toolbar over the title strip clicks instead of dragging the window', async ({ page }) => {
	await overlay(page, MAC)
	await open(page)
	await page.keyboard.press('Meta+k')
	await page.keyboard.type('Teleprompter')
	await page.keyboard.press('Enter')
	const tp = page.locator('.parasol-teleprompter')
	await expect(tp).toBeVisible()
	const region = await tp.evaluate((el) => getComputedStyle(el).getPropertyValue('-webkit-app-region') || getComputedStyle(el).getPropertyValue('app-region'))
	expect(region).toBe('no-drag')
})
