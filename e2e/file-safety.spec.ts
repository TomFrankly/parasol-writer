import { expect, test, type Page } from '@playwright/test'

// Files in a notes folder are shown by what their bytes are, never run (showFile, @parasolui/uploads/show), and
// files dropped into a note are checked and cleaned first (lib/files/take.ts).

async function start(page: Page) {
	const errors: string[] = []
	page.on('pageerror', (e) => errors.push(e.message))
	await page.goto('/')
	await page.getByTestId('welcome-private').click()
	await expect(page.locator('[data-testid="page"] .ProseMirror')).toBeVisible()
	// A page in the folder that ran would set this.
	await page.evaluate(() => ((window as unknown as { ran: number }).ran = 0))
	return { errors }
}

const RUNS = '<script>window.opener && (window.opener.ran = 1); parent.ran = 1</script>'
const PAGE = `<!doctype html><title>Invoice</title><h1>Pay now</h1>${RUNS}`
const SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="40" height="30" onload="parent.ran=1"><script>parent.ran=1</script><rect width="40" height="30" fill="#c33"/><foreignObject><iframe src="https://example.com"/></foreignObject></svg>`

/** Puts files in the private folder and has the app read the disk again. */
async function put(page: Page, files: Record<string, string>) {
	await page.evaluate(async (files) => {
		const root = await (await navigator.storage.getDirectory()).getDirectoryHandle('Notes')
		for (const [path, text] of Object.entries(files)) {
			const parts = path.split('/')
			let dir = root
			for (const p of parts.slice(0, -1)) dir = await dir.getDirectoryHandle(p, { create: true })
			const w = await (await dir.getFileHandle(parts.at(-1)!, { create: true })).createWritable()
			await w.write(text)
			await w.close()
		}
		window.dispatchEvent(new Event('focus'))
	}, files)
}

const exists = (page: Page, path: string) =>
	page.evaluate(async (path) => {
		let dir = await (await navigator.storage.getDirectory()).getDirectoryHandle('Notes')
		const parts = path.split('/')
		try {
			for (const p of parts.slice(0, -1)) dir = await dir.getDirectoryHandle(p)
			await dir.getFileHandle(parts.at(-1)!)
			return true
		} catch {
			return false
		}
	}, path)

/** A blob URL's type and text, as the page that made it sees them. */
const blobOf = (page: Page, url: string) => page.evaluate(async (u) => fetch(u).then(async (r) => ({ type: (await r.blob()).type, text: await (await fetch(u)).text() })), url)

const ran = (page: Page) => page.evaluate(() => (window as unknown as { ran: number }).ran)
const editor = (page: Page) => page.locator('[data-testid="page"] .ProseMirror')

async function openFile(page: Page, name: string) {
	await page.getByTestId('attachment').filter({ hasText: name }).click()
	await expect(page.getByTestId('attachment-view')).toBeVisible()
}

test('an HTML file shows as its source, and opened in a new tab is text that runs nothing', async ({ page, context }) => {
	// With Code Files off: on, it opens in the code editor (e2e/code-files.spec.ts).
	await page.addInitScript(() => localStorage.setItem('parasol-writer:plugins', JSON.stringify({ code: false })))
	const { errors } = await start(page)
	await put(page, { 'Invoice.html': PAGE })
	await openFile(page, 'Invoice.html')
	await expect(page.locator('[data-testid="attachment-view"] .parasol-attachment-text')).toContainText('<h1>Pay now</h1>')
	const opened = context.waitForEvent('page')
	await page.getByTestId('attachment-view').getByRole('button', { name: 'Open in New Tab' }).click()
	const tab = await opened
	await tab.waitForLoadState()
	expect(tab.url()).toMatch(/^blob:/)
	// Shown as text: no heading drawn, no script run, the markup is the text.
	await expect(tab.locator('h1')).toHaveCount(0)
	await expect(tab.locator('script')).toHaveCount(0)
	expect(await tab.evaluate(() => document.contentType)).toBe('text/plain')
	expect(await tab.evaluate(() => document.body.innerText)).toContain('<h1>Pay now</h1>')
	expect(await ran(page)).toBe(0)
	expect(errors).toEqual([])
})

test('a file the browser can’t show safely is only for downloading', async ({ page }) => {
	const { errors } = await start(page)
	await put(page, { 'Setup.exe': 'MZ\u0000\u0001\u0002 binary' })
	await openFile(page, 'Setup.exe')
	await expect(page.locator('[data-testid="attachment-view"] .parasol-attachment-file')).toBeVisible()
	await expect(page.getByTestId('attachment-view').getByRole('button', { name: 'Download' })).toBeVisible()
	await expect(page.getByTestId('attachment-view').getByRole('button', { name: 'Open in New Tab' })).toHaveCount(0)
	const download = page.waitForEvent('download')
	await page.getByTestId('attachment-view').getByRole('button', { name: 'Download' }).click()
	expect((await download).suggestedFilename()).toBe('Setup.exe')
	expect(errors).toEqual([])
})

test('a page named like a PDF or a picture isn’t shown as one', async ({ page }) => {
	const { errors } = await start(page)
	await put(page, { 'Report.pdf': PAGE, 'Photo.png': PAGE })
	await openFile(page, 'Report.pdf')
	await expect(page.locator('[data-testid="attachment-view"] .parasol-attachment-text')).toContainText('Pay now')
	await expect(page.locator('[data-testid="attachment-view"] .parasol-attachment-frame:not([data-off])')).toHaveCount(0)
	await openFile(page, 'Photo.png')
	await expect(page.locator('[data-testid="attachment-view"] .parasol-attachment-text')).toBeVisible()
	expect(await ran(page)).toBe(0)
	expect(errors).toEqual([])
})

test('an SVG with a script is cleaned before it shows, in the viewer and in a note', async ({ page }) => {
	const { errors } = await start(page)
	await put(page, { 'Drawing.svg': SVG, 'Sketch.md': '# Sketch\n\n![](Drawing.svg)\n' })
	await openFile(page, 'Drawing.svg')
	const img = page.locator('[data-testid="attachment-view"] .parasol-attachment-viewer').locator('img').first()
	await expect(img).toHaveAttribute('src', /^blob:/)
	const shown = await blobOf(page, (await img.getAttribute('src'))!)
	expect(shown.type).toBe('image/svg+xml')
	expect(shown.text).toContain('<rect')
	expect(shown.text).not.toMatch(/script|onload|foreignObject|iframe/i)
	// The same file as a picture in a note.
	await page.getByTestId('note').filter({ hasText: 'Sketch' }).click()
	const pic = editor(page).locator('img').first()
	await expect(pic).toHaveAttribute('src', /^blob:/)
	await expect.poll(() => pic.evaluate((i: HTMLImageElement) => i.naturalWidth)).toBe(40)
	expect((await blobOf(page, (await pic.getAttribute('src'))!)).text).not.toMatch(/script|onload/i)
	expect(await ran(page)).toBe(0)
	expect(errors).toEqual([])
})

/** Drops a file on the open note. */
async function drop(page: Page, name: string, type: string, text: string) {
	const box = (await editor(page).boundingBox())!
	await editor(page).evaluate(
		(el, [name, type, text, x, y]) => {
			const dt = new DataTransfer()
			dt.items.add(new File([text as string], name as string, { type: type as string }))
			el.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, clientX: x as number, clientY: y as number, bubbles: true, cancelable: true }))
		},
		[name, type, text, box.x + 40, box.y + box.height - 10] as const,
	)
}

test('a file dropped into a note is checked first: a page named .png is turned away, an SVG is kept cleaned', async ({ page }) => {
	const { errors } = await start(page)
	await put(page, { 'Drop.md': '# Drop\n\nText\n' })
	await page.getByTestId('note').filter({ hasText: 'Drop' }).click()
	await expect(page.getByTestId('crumbs')).toContainText('Drop')
	await drop(page, 'photo.png', 'image/png', PAGE)
	await expect(page.getByRole('alert').filter({ hasText: 'isn’t really a PNG file' })).toBeVisible()
	expect(await exists(page, 'attachments/photo.png')).toBe(false)
	await drop(page, 'Drawing.svg', 'image/svg+xml', SVG)
	await expect.poll(() => exists(page, 'attachments/Drawing.svg')).toBe(true)
	const kept = await page.evaluate(async () => {
		const dir = await (await (await navigator.storage.getDirectory()).getDirectoryHandle('Notes')).getDirectoryHandle('attachments')
		return (await (await dir.getFileHandle('Drawing.svg')).getFile()).text()
	})
	expect(kept).toContain('<rect')
	expect(kept).not.toMatch(/script|onload|foreignObject/i)
	expect(await ran(page)).toBe(0)
	expect(errors).toEqual([])
})
