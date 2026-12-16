/** The speed runs' shared parts: the page's timer, the slower machine, the seeded notes. */
import type { BrowserContext, Page } from '@playwright/test'
import { longNote, makePdf } from './fixture'

export const PROFILE = process.env.PERF_PROFILE === 'slow' ? 'slow' : 'fast'
export const LABEL = process.env.PERF_LABEL ?? 'run'
export const RUNS = Number(process.env.PERF_RUNS ?? 3)
export const mod = process.platform === 'darwin' ? 'Meta' : 'Control'

export type Sample = { ms: number; longest: number; blocking: number }
export const results: Record<string, Sample[]> = {}
export const add = (name: string, s: Sample) => (results[name] ??= []).push(s)

export async function throttle(context: BrowserContext, page: Page) {
	if (PROFILE !== 'slow') return
	const cdp = await context.newCDPSession(page)
	await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 })
	await cdp.send('Network.enable')
	await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 70, downloadThroughput: 1.5 * 1024 * 1024, uploadThroughput: 512 * 1024 })
}

// In the page from the start: long tasks, and the press that starts an armed measurement.
export const INIT = () => {
	const w = window as unknown as { __pf: { armed: boolean; t0: number; lt: { start: number; d: number }[]; wait?: Promise<unknown> } }
	w.__pf = { armed: false, t0: 0, lt: [] }
	try {
		new PerformanceObserver((l) => l.getEntries().forEach((e) => w.__pf.lt.push({ start: e.startTime, d: e.duration }))).observe({ type: 'longtask', buffered: true })
	} catch {}
	const press = (e: Event) => {
		if (w.__pf.armed && !w.__pf.t0) w.__pf.t0 = e.timeStamp
	}
	addEventListener('pointerdown', press, true)
	addEventListener('keydown', press, true)
}

/** Arms a measurement: the next press starts it, `selector` showing (and a frame after) ends it. */
export async function arm(page: Page, selector: string, focused = false, text = '') {
	await page.evaluate(
		([sel, foc, txt]) => {
			const w = window as unknown as { __pf: { armed: boolean; t0: number; lt: { start: number; d: number }[]; wait?: Promise<unknown> } }
			const pf = w.__pf
			pf.armed = true
			pf.t0 = 0
			const seen = () => {
				const el = document.querySelector(sel as string) as HTMLElement | null
				if (!el) return false
				const r = el.getBoundingClientRect()
				if (!r.width || !r.height) return false
				if (txt && !((el as HTMLInputElement).value ?? el.textContent ?? '').includes(txt as string)) return false
				return !foc || document.activeElement === el || el.contains(document.activeElement)
			}
			pf.wait = new Promise((res) => {
				const check = () => {
					if (pf.t0 && seen()) {
						requestAnimationFrame(() =>
							setTimeout(() => {
								const end = performance.now()
								const lts = pf.lt.filter((t) => t.start + t.d > pf.t0 && t.start < end)
								pf.armed = false
								res({ ms: end - pf.t0, longest: Math.max(0, ...lts.map((t) => t.d)), blocking: lts.reduce((a, t) => a + Math.max(0, t.d - 50), 0) })
							}),
						)
						return
					}
					requestAnimationFrame(check)
				}
				check()
			})
		},
		[selector, focused, text] as const,
	)
}
export const done = async (page: Page) => (await page.evaluate(() => (window as unknown as { __pf: { wait: Promise<Sample> } }).__pf.wait)) as Sample

export async function timeIt(page: Page, name: string, selector: string, act: () => Promise<unknown>, focused = false, text = '') {
	await arm(page, selector, focused, text)
	await act()
	add(name, await done(page))
}

/** The time from navigation to `selector` showing. */
export async function loadTime(page: Page, selector: string) {
	await page.waitForSelector(selector, { state: 'visible', timeout: 60_000 })
	return page.evaluate(() => new Promise<number>((r) => requestAnimationFrame(() => setTimeout(() => r(performance.now())))))
}

export async function seed(page: Page) {
	const pdf = makePdf(6)
	await page.evaluate(
		async ([md, pdfText]) => {
			const root = await (await navigator.storage.getDirectory()).getDirectoryHandle('Notes', { create: true })
			const put = async (dir: FileSystemDirectoryHandle, name: string, data: Blob | string) => {
				const w = await (await dir.getFileHandle(name, { create: true })).createWritable()
				await w.write(data)
				await w.close()
			}
			const att = await root.getDirectoryHandle('attachments', { create: true })
			for (let i = 1; i <= 4; i++) {
				const c = new OffscreenCanvas(1600, 1000)
				const x = c.getContext('2d')!
				const g = x.createLinearGradient(0, 0, 1600, 1000)
				g.addColorStop(0, `hsl(${i * 70} 60% 50%)`)
				g.addColorStop(1, `hsl(${i * 70 + 120} 60% 30%)`)
				x.fillStyle = g
				x.fillRect(0, 0, 1600, 1000)
				for (let k = 0; k < 400; k++) {
					x.fillStyle = `hsla(${(k * 37) % 360} 70% 60% / .5)`
					x.beginPath()
					x.arc((k * 97) % 1600, (k * 53) % 1000, 10 + (k % 40), 0, 7)
					x.fill()
				}
				await put(att, `picture-${i}.png`, await c.convertToBlob({ type: 'image/png' }))
			}
			await put(att, 'Report.pdf', new Blob([pdfText], { type: 'application/pdf' }))
			await put(root, 'Long note.md', md)
		},
		[longNote(), pdf] as const,
	)
}

export const row = (page: Page, title: string) => page.getByTestId('note').filter({ hasText: title }).first()


/** The slowest frame and the long tasks over the next `ms` (what loads after something opened). */
export async function framesFor(page: Page, ms: number): Promise<Sample> {
	return page.evaluate(
		(span) =>
			new Promise<Sample>((res) => {
				const w = window as unknown as { __pf: { lt: { start: number; d: number }[] } }
				const t0 = performance.now()
				let last = t0
				let worst = 0
				const tick = (t: number) => {
					worst = Math.max(worst, t - last)
					last = t
					if (t - t0 < span) return void requestAnimationFrame(tick)
					const lts = w.__pf.lt.filter((x) => x.start + x.d > t0)
					res({ ms: Math.round(worst), longest: Math.max(0, ...lts.map((x) => x.d)), blocking: lts.reduce((a, x) => a + Math.max(0, x.d - 50), 0) })
				}
				requestAnimationFrame(tick)
			}),
		ms,
	)
}
