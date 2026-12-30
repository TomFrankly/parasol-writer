import { readFileSync } from 'node:fs'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { expect, test, type Page } from '@playwright/test'
import { FACES } from '../src/lib/crt/phosphoric/screen/faces'

// CRT Mode (src/lib/crt): the open page on a monitor's glass, in every type of workspace. The page
// itself stays under the glass, so what is checked here is the page: where it is, what it is told and
// that it's put back. Most tests run without WebGL, where the page shows as a terminal with no glass
// over it: a test machine's software WebGL draws a frame or two a second.

type Kind = 'markdown' | 'database' | 'blocks'
const KINDS: Kind[] = ['markdown', 'database', 'blocks']
const NAME = { markdown: 'Markdown Files', database: 'Notes', blocks: 'Block Tree' }

async function start(page: Page, kind: Kind, { glass = false, size = { width: 1440, height: 900 } } = {}) {
	const errors: string[] = []
	page.on('pageerror', (e) => errors.push(e.message))
	await page.setViewportSize(size)
	if (!glass)
		await page.addInitScript(() => {
			const real = HTMLCanvasElement.prototype.getContext
			HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, kind: string, ...rest: unknown[]) {
				return kind === 'webgl2' ? null : (real as (...a: unknown[]) => unknown).call(this, kind, ...rest)
			} as typeof real
		})
	// Software WebGL draws on every core, which starves the tests beside this one: a rest between frames.
	else
		await page.addInitScript(() => {
			window.requestAnimationFrame = (run) => window.setTimeout(() => run(performance.now()), 400)
			window.cancelAnimationFrame = (id) => window.clearTimeout(id)
		})
	await page.goto('/')
	if (kind === 'markdown') await page.getByTestId('welcome-private').click()
	else {
		await page.getByTestId(`workspace-kind-${kind}`).click()
		await page.getByTestId('welcome-create').click()
	}
	await expect(text(page).first()).toBeVisible()
	return { errors }
}
const text = (page: Page) => page.locator('.dv-page .ProseMirror')
const crtPage = (page: Page) => page.locator('.dv-page[data-crt]')
const keys = (page: Page) => page.locator('.crt-keys button')
/** Puts the note's text in place of what it has. */
async function write(page: Page, markdown: string) {
	await text(page).locator('p').first().click()
	await page.keyboard.press('ControlOrMeta+a')
	await page.keyboard.press('ControlOrMeta+a')
	await text(page).evaluate((el, md) => {
		const data = new DataTransfer()
		data.setData('text/plain', md)
		el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }))
	}, markdown)
}
const crtOn = async (page: Page) => {
	await page.keyboard.press('ControlOrMeta+Alt+Shift+KeyC')
	await expect(crtPage(page)).toHaveCount(1)
}
const settings = (page: Page) => page.locator('.crt-panel').getByRole('dialog', { name: 'CRT Mode settings' })
/** Everything CRT Mode puts on the page or in it. */
const traces = (page: Page) =>
	page.evaluate(() => {
		const scroll = document.querySelector<HTMLElement>('.dv-page > .dv-scroll')!
		return { marks: document.querySelectorAll('[data-crt], [data-crt-phosphor], [data-crt-keys], [data-crt-screen], [data-crt-glass], [data-crt-popup], .crt-monitor').length, vars: [...document.querySelectorAll<HTMLElement>('[style*="--crt-"]')].length, translate: scroll.style.translate, inert: scroll.inert, opacity: getComputedStyle(scroll).opacity, font: getComputedStyle(scroll.querySelector('.ProseMirror')!).fontFamily }
	})

for (const kind of KINDS) {
	test(`${NAME[kind]}: the shortcut turns CRT Mode on with the caret in the text, and off puts the page back`, async ({ page }) => {
		const { errors } = await start(page, kind)
		const before = await traces(page)
		expect(before).toMatchObject({ marks: 0, vars: 0, opacity: '1' })
		await text(page).locator('p').first().click()
		const blocks = await text(page).locator(':scope > *').count()
		await page.keyboard.press('ControlOrMeta+Alt+Shift+KeyC')
		await expect(crtPage(page)).toHaveCount(1)
		expect((await traces(page)).font).toContain('VT323')
		// The caret stays where it was, and typing goes on.
		await page.keyboard.press('End')
		await page.keyboard.type(' typed on the glass')
		await expect(text(page).locator('p').first()).toContainText('typed on the glass')
		expect(await text(page).locator(':scope > *').count()).toBe(blocks)
		// A menu the page opened is on the glass.
		await page.keyboard.type(' /')
		await expect(page.locator('.pm-float[data-crt-popup]')).toBeVisible()
		// Off with it open.
		await page.keyboard.press('ControlOrMeta+Alt+Shift+KeyC')
		await expect(crtPage(page)).toHaveCount(0)
		expect(await traces(page)).toEqual(before)
		expect(errors).toEqual([])
	})

	test(`${NAME[kind]}: CRT Mode and Paper Mode turn each other off, and a reload keeps the mode`, async ({ page }) => {
		const { errors } = await start(page, kind)
		const paper = page.locator('.dv-page [data-parasol-paper]')
		const toggle = async (id: string) => {
			await page.getByTestId('page-more').click()
			await page.getByTestId(id).click()
			await page.keyboard.press('Escape')
			await expect(page.getByTestId('page-more-menu')).toHaveCount(0)
		}
		await toggle('writing-paper')
		await expect(paper).toHaveCount(1)
		await toggle('writing-crt')
		await expect(crtPage(page)).toHaveCount(1)
		await expect(paper).toHaveCount(0)
		await page.reload()
		await expect(crtPage(page)).toHaveCount(1)
		await toggle('writing-paper')
		await expect(paper).toHaveCount(1)
		await expect(crtPage(page)).toHaveCount(0)
		expect(errors).toEqual([])
	})

	test(`${NAME[kind]}: the function keys`, async ({ page }) => {
		const { errors } = await start(page, kind)
		await page.keyboard.press('ControlOrMeta+Alt+Shift+KeyC')
		await expect(crtPage(page)).toHaveCount(1)
		// A Block Tree has no notes list, and only a Markdown file has its text as it is written.
		await expect(keys(page)).toHaveText({ markdown: ['F1Commands', 'F2Notes', 'F4Plain Text', 'F10Settings'], database: ['F1Commands', 'F2Notes', 'F10Settings'], blocks: ['F1Commands', 'F10Settings'] }[kind])
		await text(page).locator('p').first().click()
		await page.keyboard.press('F1')
		await expect(page.getByPlaceholder('Search commands and notes')).toBeVisible()
		await page.keyboard.press('Escape')
		await expect(page.getByPlaceholder('Search commands and notes')).toHaveCount(0)
		if (kind !== 'blocks') {
			const list = page.getByTestId('notes-toggle').first()
			await expect(list).toHaveAttribute('aria-label', 'Hide Notes List')
			await keys(page).filter({ hasText: 'Notes' }).click()
			await expect(list).toHaveAttribute('aria-label', 'Show Notes List')
		}
		if (kind === 'markdown') {
			await keys(page).filter({ hasText: 'Plain Text' }).click()
			await expect(page.locator('.dv-page[data-crt] .cm-editor')).toBeVisible()
			await page.locator('.cm-content').click()
			await page.keyboard.press('F4')
			await expect(text(page)).toBeVisible()
			await expect(crtPage(page)).toHaveCount(1)
		}
		// The next phosphor, and the settings on the glass.
		await text(page).locator('p').first().click()
		await expect(crtPage(page)).toHaveAttribute('data-crt-phosphor', 'amber')
		await page.keyboard.press('F8')
		await expect(crtPage(page)).toHaveAttribute('data-crt-phosphor', 'green')
		await page.keyboard.press('F10')
		await expect(settings(page)).toBeVisible()
		await expect(settings(page).getByRole('spinbutton', { name: 'Preset' })).toBeFocused()
		await page.keyboard.press('ArrowDown')
		await page.keyboard.press('ArrowRight')
		await expect(crtPage(page)).toHaveAttribute('data-crt-phosphor', 'blue')
		await page.keyboard.press('Escape')
		await expect(settings(page)).toHaveCount(0)
		await expect(text(page)).toBeFocused()
		expect(errors).toEqual([])
	})

	test(`${NAME[kind]}: on the glass, the page is under the picture and moves with the pointer`, async ({ page }) => {
		const { errors } = await start(page, kind, { glass: true, size: { width: 1000, height: 640 } })
		await page.keyboard.press('ControlOrMeta+Alt+Shift+KeyC')
		await expect(page.locator('.dv-page[data-crt="tube"]')).toHaveCount(1)
		const scroll = page.locator('[data-crt-screen]')
		await expect(scroll).toHaveCSS('opacity', '0')
		const box = (await scroll.boundingBox())!
		await page.mouse.move(box.x + 30, box.y + 30)
		await expect.poll(() => scroll.evaluate((el) => el.style.translate)).not.toBe('')
		// The case's power switch turns the mode off.
		await page.getByRole('button', { name: 'Turn Off CRT Mode' }).click()
		// Software WebGL can hold the page up for seconds.
		await expect(crtPage(page)).toHaveCount(0, { timeout: 12000 })
		await expect(page.locator('.dv-page > .dv-scroll')).toHaveCSS('opacity', '1')
		expect(errors).toEqual([])
	})

	test(`${NAME[kind]}: an em dash is two letters wide, and the page stays where it is when the typeface or size changes`, async ({ page }) => {
		const { errors } = await start(page, kind)
		await write(page, `stuff\u2014the\n\n${Array.from({ length: 60 }, (_, i) => `Paragraph ${i} is long enough that it takes more than one line of the glass, so that a change in the size of its text moves what comes after it.`).join('\n\n')}`)
		await expect(text(page)).toContainText('Paragraph 59')
		await crtOn(page)
		await page.keyboard.press('F10')
		const row = (name: string) => settings(page).getByRole('spinbutton', { name, exact: true })
		/** The dash beside the letter before it. */
		const wide = () =>
			text(page).evaluate((el) => {
				const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT)
				let node = walk.nextNode() as Text
				while (!node.data.includes('\u2014')) node = walk.nextNode() as Text
				const at = (i: number) => {
					const range = document.createRange()
					range.setStart(node, i)
					range.setEnd(node, i + 1)
					return range.getBoundingClientRect().width
				}
				const i = node.data.indexOf('\u2014')
				return (at(i) / at(i - 1)).toFixed(1)
			})
		await row('Font').focus()
		for (const { id, label } of FACES) {
			await expect(row('Font')).toHaveAttribute('aria-valuetext', label)
			await expect.poll(wide, id).toBe('2.0')
			await page.keyboard.press('ArrowRight')
		}
		/** The paragraph at the top of the page. */
		const first = () =>
			page.evaluate(() => {
				const { top } = document.querySelector('[data-crt-screen]')!.getBoundingClientRect()
				return [...document.querySelectorAll('[data-crt-screen] .ProseMirror p')].find((p) => p.getBoundingClientRect().bottom > top + 2)!.textContent!.slice(0, 13)
			})
		await page.locator('[data-crt-screen]').evaluate((el) => {
			const p = [...el.querySelectorAll('.ProseMirror p')].find((p) => p.textContent!.startsWith('Paragraph 30'))!
			el.scrollTop += p.getBoundingClientRect().top - el.getBoundingClientRect().top + 10
		})
		await page.waitForTimeout(300)
		const was = await first()
		expect(was).toMatch(/Paragraph (29|30|31)/)
		for (const name of ['Phosphor', 'Font', 'Font size', 'Curve']) {
			await row(name).focus()
			for (const key of ['ArrowRight', 'ArrowLeft']) {
				await page.keyboard.press(key)
				await page.waitForTimeout(250)
				expect(await first(), `${name}, ${key}`).toBe(was)
			}
		}
		expect(errors).toEqual([])
	})

	test(`${NAME[kind]}: a video plays by a click on the glass, what didn’t load says so, and the browser’s controls come back`, async ({ page }) => {
		const clip = readFileSync(new URL('./clip.webm', import.meta.url))
		const site = createServer((request, response) => {
			if (request.headers.origin) response.setHeader('access-control-allow-origin', '*')
			if (request.url !== '/clip.webm') return void response.writeHead(404).end()
			// A player only skips about in a file it can have in parts.
			const from = Number(/bytes=(\d+)/.exec(request.headers.range ?? '')?.[1] ?? 0)
			response.writeHead(206, { 'content-type': 'video/webm', 'accept-ranges': 'bytes', 'content-range': `bytes ${from}-${clip.length - 1}/${clip.length}` }).end(clip.subarray(from))
		}).listen(0)
		try {
			// What the painter draws, as the glass can't be read.
			await page.addInitScript(() => {
				const seen = ((window as unknown as { seen: { words: string[]; videos: number } }).seen = { words: [] as string[], videos: 0 })
				const { fillText, drawImage } = CanvasRenderingContext2D.prototype
				CanvasRenderingContext2D.prototype.fillText = function (...a: Parameters<typeof fillText>) {
					seen.words.push(a[0])
					return fillText.apply(this, a)
				}
				CanvasRenderingContext2D.prototype.drawImage = function (this: CanvasRenderingContext2D, ...a: unknown[]) {
					if (a[0] instanceof HTMLVideoElement) seen.videos++
					return (drawImage as (...a: unknown[]) => void).apply(this, a)
				} as typeof drawImage
			})
			const { errors } = await start(page, kind, { glass: true, size: { width: 1200, height: 900 } })
			const from = `http://localhost:${(site.address() as AddressInfo).port}`
			await write(page, `![video](${from}/clip.webm)\n\n![Gone](${from}/gone.png)\n\nThe end`)
			const video = page.locator('.dv-page video')
			await expect(video).toHaveCount(1)
			await crtOn(page)
			const state = () => video.evaluate((v: HTMLVideoElement) => ({ paused: v.paused, controls: v.controls, at: v.currentTime }))
			const drawn = () => page.evaluate(() => (window as unknown as { seen: { words: string[]; videos: number } }).seen)
			await expect.poll(state, { timeout: 15000 }).toMatchObject({ paused: true, controls: false })
			await expect.poll(async () => (await drawn()).videos, { timeout: 15000 }).toBeGreaterThan(0)
			expect((await drawn()).words.some((w) => w.startsWith('PLAY '))).toBe(true)
			const press = (x: number, y: number) => video.evaluate((v, [x, y]) => {
				const box = v.getBoundingClientRect()
				v.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: x < 0 ? box.right + x : box.left + x, clientY: y < 0 ? box.bottom + y : box.top + y }))
			}, [x, y])
			await press(60, 60)
			await expect.poll(async () => (await state()).at, { timeout: 15000 }).toBeGreaterThan(0)
			await press(60, 60)
			await expect.poll(async () => (await state()).paused).toBe(true)
			// Near the end of the bar.
			await press(-30, -8)
			await expect.poll(async () => (await state()).at).toBeGreaterThan(3)
			// A picture that isn't there keeps room for saying so.
			const gone = page.locator('.dv-page img[data-missing]')
			await expect(gone).toHaveCount(1)
			await gone.scrollIntoViewIfNeeded()
			await expect.poll(async () => (await drawn()).words.includes('[ image didn’t load ]'), { timeout: 15000 }).toBe(true)
			// The power switch stops a video that plays, and the page is as it was.
			await press(60, 60)
			await expect.poll(async () => (await state()).paused).toBe(false)
			await page.getByRole('button', { name: 'Turn Off CRT Mode' }).click()
			await expect(crtPage(page)).toHaveCount(0, { timeout: 12000 })
			expect(await state()).toMatchObject({ paused: true, controls: true })
			await expect(page.locator('[data-missing]')).toHaveCount(0)
			expect(errors).toEqual([])
		} finally {
			site.closeAllConnections()
			site.close()
		}
	})
}

test('the settings are the same in the page’s bar and in Settings, and Print has the plain page', async ({ page }) => {
	const { errors } = await start(page, 'database')
	await page.keyboard.press('ControlOrMeta+Alt+Shift+KeyC')
	await expect(crtPage(page)).toHaveCount(1)
	await page.getByTestId('crt-options').click()
	await page.getByTestId('crt-popover').getByTestId('crt-keys').click()
	await expect(page.locator('.crt-keys')).toBeHidden()
	await page.keyboard.press('Escape')
	await page.keyboard.press('ControlOrMeta+,')
	await page.getByRole('dialog').getByText('CRT Mode', { exact: true }).first().click()
	await expect(page.getByRole('dialog').getByTestId('crt-keys')).toHaveAttribute('aria-checked', 'false')
	await page.keyboard.press('Escape')
	await page.emulateMedia({ media: 'print' })
	await expect(page.locator('.crt-monitor')).toBeHidden()
	expect(await text(page).evaluate((el) => getComputedStyle(el).fontFamily)).not.toContain('VT323')
	expect(errors).toEqual([])
})

test('the mode belongs to a note: the next one is plain, a renamed one keeps it, and a menu in a normal note beside it stays normal', async ({ page }) => {
	const { errors } = await start(page, 'markdown')
	await page.keyboard.press('ControlOrMeta+Alt+Shift+KeyC')
	await expect(crtPage(page)).toHaveCount(1)
	const title = page.getByTestId('page-title')
	await title.fill('Renamed')
	await title.press('Enter')
	await expect(page.getByTestId('crumbs')).toContainText('Renamed')
	await expect(crtPage(page)).toHaveCount(1)
	await expect.poll(() => page.evaluate(() => Object.keys(JSON.parse(localStorage['parasol-writer:crt-pages'])))).toEqual([expect.stringContaining('Renamed.md')])
	await page.keyboard.press('ControlOrMeta+k')
	await page.getByPlaceholder('Search commands and notes').fill('Split Right')
	await page.getByRole('option', { name: 'Split Right' }).first().click()
	await expect(page.locator('.dv-page')).toHaveCount(2)
	// The same note in both panes has the mode in both. A new note in one is plain.
	await expect(crtPage(page)).toHaveCount(2)
	await page.getByRole('button', { name: 'New Note' }).first().click()
	await expect(crtPage(page)).toHaveCount(1)
	const plain = page.locator('.dv-page:not([data-crt]) .ProseMirror p').first()
	await plain.click()
	await page.keyboard.type('/')
	await expect(page.locator('.pm-float').first()).toBeVisible()
	await expect(page.locator('[data-crt-popup]')).toHaveCount(0)
	expect(errors).toEqual([])
})

test('a cover on the glass is cropped where it was put in its frame', async ({ page }) => {
	const { errors } = await start(page, 'database')
	const colors = await page.evaluate(async () => {
		const file = '/src/lib/crt/phosphoric/screen/painter.ts'
		const { Painter } = (await import(file)) as typeof import('../src/lib/crt/phosphoric/screen/painter')
		const three = Object.assign(document.createElement('canvas'), { width: 100, height: 300 })
		const ctx = three.getContext('2d')!
		for (const [i, color] of ['#f00', '#0f0', '#00f'].entries()) {
			ctx.fillStyle = color
			ctx.fillRect(0, i * 100, 100, 100)
		}
		const out: string[] = []
		for (const at of ['50% 0%', '50% 50%', '50% 100%']) {
			const root = document.createElement('div')
			root.style.cssText = 'position:fixed;left:0;top:0;width:100px;height:100px'
			const img = new Image()
			img.src = three.toDataURL()
			await img.decode()
			img.style.cssText = `width:100px;height:100px;object-fit:cover;object-position:${at}`
			root.append(img)
			document.body.append(root)
			const end = new AbortController()
			const painter = new Painter(root, end.signal)
			painter.frame(1000, 1)
			out.push([...painter.canvas.getContext('2d')!.getImageData(50, 50, 1, 1).data].slice(0, 3).join())
			end.abort()
			root.remove()
		}
		return out
	})
	expect(colors).toEqual(['255,0,0', '0,255,0', '0,0,255'])
	expect(errors).toEqual([])
})
