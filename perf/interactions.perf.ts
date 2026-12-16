/**
 * How long Writer takes to answer, on the production build: each interaction timed in the page
 * from the press (pointerdown or keydown) to the frame after what it opens shows, the first time
 * and again. PERF_PROFILE=slow adds a slower machine and network (CPU 4x, 70 ms, 12 Mbps).
 * Writes perf/results/<PERF_LABEL>-<profile>.json; perf/report.mjs compares two of them.
 */
import { test } from '@playwright/test'
import { mkdirSync, writeFileSync } from 'node:fs'
import { INIT, LABEL, PROFILE, RUNS, add, framesFor, loadTime, mod, results, row, seed, throttle, timeIt } from './harness'

test('interactions', async ({ browser }) => {
	for (let run = 0; run < RUNS; run++) {
		const context = await browser.newContext()
		const page = await context.newPage()
		await page.addInitScript(INIT)
		if (process.env.PERF_NOLOCK) await page.addInitScript(() => ((globalThis as unknown as { __noLock: boolean }).__noLock = true))
		await throttle(context, page)

		// First visit: nothing cached.
		await page.goto('/')
		results['load: first visit, welcome screen'] ??= []
		add('load: first visit, welcome screen', { ms: await loadTime(page, '[data-testid="welcome-private"]'), longest: 0, blocking: 0 })
		await timeIt(page, 'welcome: On This Device to the note', '[data-testid="page"] .ProseMirror', () => page.getByTestId('welcome-private').click())
		await seed(page)
		await page.waitForTimeout(1500)

		// Again, as someone coming back (the service worker's cache, if it's in).
		await page.reload()
		add('load: return visit, note shown', { ms: await loadTime(page, '[data-testid="page"] .ProseMirror'), longest: 0, blocking: 0 })
		await page.waitForTimeout(1000)

		// Open the long note, then Welcome, then the long note again.
		await timeIt(page, 'open long note (first)', '[data-testid="page"] .ProseMirror', () => row(page, 'Long note').click(), false, 'Paragraph 48')
		add('long note: slowest frame in the 1.5 s after it opens', await framesFor(page, 1500))
		await timeIt(page, 'open Welcome', '[data-testid="page"] .ProseMirror', () => row(page, 'Welcome').click(), false, 'Delete this note')
		await page.waitForTimeout(500)
		await timeIt(page, 'open long note (again)', '[data-testid="page"] .ProseMirror', () => row(page, 'Long note').click(), false, 'Paragraph 48')
		await page.waitForTimeout(800)

		// Scroll it top to bottom: the frames while scrolling.
		const box = (await page.locator('[data-testid="page"]').boundingBox())!
		await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
		await page.evaluate(() => {
			const w = window as unknown as { __frames: number[]; __lt0: number }
			w.__frames = []
			w.__lt0 = performance.now()
			let last = performance.now()
			const tick = (t: number) => {
				w.__frames.push(t - last)
				last = t
				if (w.__frames.length < 100000) requestAnimationFrame(tick)
			}
			requestAnimationFrame(tick)
		})
		for (let i = 0; i < 40; i++) {
			await page.mouse.wheel(0, 250)
			await page.waitForTimeout(40)
		}
		await page.waitForTimeout(500)
		const scroll = await page.evaluate(() => {
			const w = window as unknown as { __frames: number[]; __lt0: number; __pf: { lt: { start: number; d: number }[] } }
			const f = w.__frames.slice(1).sort((a, b) => a - b)
			const lts = w.__pf.lt.filter((t) => t.start >= w.__lt0)
			return { p95: f[Math.floor(f.length * 0.95)], max: f.at(-1)!, longest: Math.max(0, ...lts.map((t) => t.d)), blocking: lts.reduce((a, t) => a + Math.max(0, t.d - 50), 0) }
		})
		add('scroll long note: slowest frame', { ms: scroll.max, longest: scroll.longest, blocking: scroll.blocking })
		add('scroll long note: 95th percentile frame', { ms: scroll.p95, longest: 0, blocking: 0 })

		// Typing in it: key to the next frame, 15 letters.
		await page.locator('[data-testid="page"] .ProseMirror p').last().click()
		await page.keyboard.press('End')
		for (let i = 0; i < 15; i++) await timeIt(page, 'typing: key to frame', '[data-testid="page"] .ProseMirror', () => page.keyboard.press('a'))

		// Settings, the command bar, the theme menu: first and second time.
		for (const n of ['first', 'again']) {
			await timeIt(page, `Settings (${n})`, '.parasol-settings-list', () => page.getByTestId('settings').click())
			await page.keyboard.press('Escape')
			await page.waitForTimeout(400)
		}
		for (const n of ['first', 'again']) {
			await timeIt(page, `command bar (${n})`, '[role="dialog"] input', () => page.keyboard.press(`${mod}+k`))
			await page.keyboard.press('Escape')
			await page.waitForTimeout(400)
		}
		for (const n of ['first', 'again']) {
			await timeIt(page, `Theme picker (${n})`, '[role="dialog"] [role="combobox"]', () => page.getByText('Theme', { exact: true }).click())
			await page.keyboard.press('Escape')
			await page.waitForTimeout(400)
		}
		// The side pane's History tab.
		await timeIt(page, 'History tab (first)', '[data-testid="snapshot-save"]', () => page.getByTestId('side-tabs').getByRole('tab', { name: 'Edit History' }).click())
		// Change Icon on a folder: the icon picker.
		await page.locator('[data-tree-node]:not([data-tree-node^="special:"])').first().click({ button: 'right' })
		await timeIt(page, 'icon picker (first)', '[data-testid="icon-picker"]', () => page.getByTestId('folder-menu-icon').click())
		await page.keyboard.press('Escape')
		await page.waitForTimeout(400)
		// Plain Text Mode (its own chunk).
		await timeIt(page, 'Plain Text Mode (first)', '[data-testid="plain-text"] .cm-content', () => page.keyboard.press(`${mod}+Alt+s`))
		await page.keyboard.press(`${mod}+Alt+s`)
		await page.waitForTimeout(400)
		// New Note: its title takes the caret.
		await timeIt(page, 'New Note to title caret', '[data-testid="page"] textarea', () => page.keyboard.press(`${mod}+Alt+n`), true)
		await context.close()

		// A first visit with nothing cached and no service worker yet (as on the live site the
		// first time): the first note, then a few seconds later the things someone tries first.
		const fresh = await browser.newContext({ serviceWorkers: 'block' })
		const first = await fresh.newPage()
		await first.addInitScript(INIT)
		await throttle(fresh, first)
		await first.goto('/')
		await first.getByTestId('welcome-private').click()
		await first.locator('[data-testid="page"] .ProseMirror').waitFor()
		await first.waitForTimeout(3000)
		await timeIt(first, 'first visit: Settings', '.parasol-settings-list', () => first.getByTestId('settings').click())
		await first.keyboard.press('Escape')
		await first.waitForTimeout(400)
		await timeIt(first, 'first visit: History tab', '[data-testid="snapshot-save"]', () => first.getByTestId('side-tabs').getByRole('tab', { name: 'Edit History' }).click())
		await timeIt(first, 'first visit: Note Info tab', '[data-testid="note-info"]', () => first.getByTestId('side-tabs').getByRole('tab', { name: 'Note Info' }).click())
		await timeIt(first, 'first visit: Plain Text Mode', '[data-testid="plain-text"] .cm-content', () => first.keyboard.press(`${mod}+Alt+s`))
		await fresh.close()
	}
	const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)]
	const out = Object.fromEntries(Object.entries(results).map(([k, v]) => [k, { ms: Math.round(median(v.map((s) => s.ms))), longest: Math.round(median(v.map((s) => s.longest))), blocking: Math.round(median(v.map((s) => s.blocking))), n: v.length }]))
	mkdirSync('results', { recursive: true })
	writeFileSync(`results/${LABEL}-${PROFILE}.json`, JSON.stringify(out, null, '\t'))
	console.log(JSON.stringify(out, null, 1))
})
