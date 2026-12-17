import { expect, test, type Page } from '@playwright/test'

async function start(page: Page) {
	const errors: string[] = []
	page.on('pageerror', (e) => errors.push(e.message))
	await page.goto('/')
	await page.getByTestId('welcome-private').click()
	await expect(page.locator('[data-testid="page"] .ProseMirror')).toBeVisible()
	return { errors }
}

const PDF = '%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj 2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj 3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 200]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n'

/** A 40 × 30 picture, a PDF, a zip and a note that links the picture, in the private folder; then the app reads the disk again. */
async function addFiles(page: Page) {
	await page.evaluate(async (pdf) => {
		const dir = await (await navigator.storage.getDirectory()).getDirectoryHandle('Notes')
		const put = async (name: string, data: Blob | string) => {
			const w = await (await dir.getFileHandle(name, { create: true })).createWritable()
			await w.write(data)
			await w.close()
		}
		const canvas = document.createElement('canvas')
		canvas.width = 40
		canvas.height = 30
		const g = canvas.getContext('2d')!
		g.fillStyle = '#c33'
		g.fillRect(0, 0, 40, 30)
		await put('Red square.png', await new Promise<Blob>((r) => canvas.toBlob((b) => r(b!), 'image/png')))
		await put('Report.pdf', pdf)
		await put('Archive.zip', 'PK\u0003\u0004 not really a zip')
		await put('Gallery.md', '# Gallery\n\n![](Red%20square.png)\n')
		window.dispatchEvent(new Event('focus'))
	}, PDF)
}

test('a folder lists its attachments under its notes: a picture’s thumbnail, a PDF’s icon', async ({ page }) => {
	const { errors } = await start(page)
	await addFiles(page)
	await expect(page.getByTestId('list-heading')).toHaveText('Attachments')
	const rows = page.getByTestId('attachment')
	await expect(rows).toHaveCount(3)
	await expect(rows.locator('.parasol-list-item-title')).toHaveText(['Archive.zip', 'Red square.png', 'Report.pdf'])
	// The picture's own thumbnail; the PDF and the zip their kind's icon.
	const picture = page.locator('[data-testid="attachment"][data-kind="image"]')
	await expect(picture.locator('img')).toHaveAttribute('src', /^blob:/)
	await expect.poll(() => picture.locator('img').evaluate((i: HTMLImageElement) => i.naturalWidth)).toBe(40)
	await expect(page.locator('[data-testid="attachment"][data-kind="pdf"] [data-testid="attachment-icon"]')).toBeVisible()
	await expect(page.locator('[data-testid="attachment"][data-kind="pdf"]')).toContainText('PDF document')
	// The notes come first, and keep their own rows.
	await expect(page.getByTestId('note')).toHaveCount(2)
	// The list's count is everything it shows, the files too; the sidebar shows no counts.
	await expect(page.locator('.parasol-list-header-count')).toHaveText('5')
	await expect(page.locator('.parasol-sidebar .parasol-sidebar-count')).toHaveCount(0)
	expect(errors).toEqual([])
})

test('opening a picture shows it, and the side pane its size and dimensions', async ({ page }) => {
	const { errors } = await start(page)
	await addFiles(page)
	await page.locator('[data-testid="attachment"][data-kind="image"]').click()
	const img = page.locator('[data-testid="attachment-view"] .parasol-attachment-viewer')
	await expect(img).toBeVisible()
	// In the lightbox's viewer, with its bar (zoom, fit, copy, download) and no close button.
	await expect.poll(() => img.locator('img.media-lightbox-image').evaluate((i: HTMLImageElement) => i.naturalWidth)).toBe(40)
	await expect(img.locator('.media-lightbox-toolbar')).toBeVisible()
	await expect(img.locator('.media-lightbox-close-btn')).toHaveCount(0)
	await img.getByRole('button', { name: 'Zoom in' }).click()
	await expect(img.locator('.media-lightbox-zoom-readout')).not.toHaveText('100%')
	// Escape leaves it where it is (there's nothing to close).
	await page.keyboard.press('Escape')
	await expect(img.locator('.media-lightbox-image')).toBeVisible()
	// The side pane's one tab, File Info, drawn as the notes' tabs are.
	await expect(page.getByTestId('side-tabs').getByRole('tab')).toHaveCount(1)
	// It opens in the active tab, in the note's place.
	await expect(page.locator('[data-testid="page"] .ProseMirror')).toBeHidden()
	const info = page.getByTestId('attachment-info')
	await expect(info).toContainText('Red square.png')
	await expect(info).toContainText('PNG image')
	await expect(info.locator('[data-field="size"]')).toContainText('bytes')
	await expect(info.locator('[data-field="dimensions"]')).toHaveText('40 × 30')
	await expect(info.getByTestId('attachment-backlink')).toHaveText('Gallery')
	// A note picked again takes the page back.
	await page.getByTestId('note').filter({ hasText: 'Welcome' }).click()
	await expect(page.locator('[data-testid="page"] .ProseMirror')).toBeVisible()
	await expect(page.getByTestId('attachment-info')).toHaveCount(0)
	expect(errors).toEqual([])
})

test('the keys step from the notes over the heading into the attachments and back', async ({ page }) => {
	await start(page)
	await addFiles(page)
	await expect(page.getByTestId('attachment')).toHaveCount(3)
	await page.getByTestId('note').last().click()
	await page.locator('#pw-notes').focus()
	await page.keyboard.press('ArrowDown')
	await expect(page.locator('[data-testid="attachment-view"] .parasol-attachment-file')).toBeVisible()
	await expect(page.getByTestId('attachment-view').getByRole('button', { name: 'Download' })).toBeVisible()
	await page.keyboard.press('ArrowDown')
	await expect(page.locator('[data-testid="attachment-view"] .parasol-attachment-viewer')).toBeVisible()
	await page.keyboard.press('ArrowDown')
	await expect(page.locator('[data-testid="attachment-view"] .parasol-attachment-frame:not([data-off])')).toBeVisible()
	await page.keyboard.press('ArrowUp')
	await page.keyboard.press('ArrowUp')
	await page.keyboard.press('ArrowUp')
	// Past the heading, onto the last note.
	await expect(page.locator('[data-testid="page"] .ProseMirror')).toBeVisible()
})

test('an attachment opens in its own tab: ⌘-click, its name on the tab, and kept after a reload', async ({ page }) => {
	const { errors } = await start(page)
	await addFiles(page)
	await page.locator('[data-testid="attachment"][data-kind="image"]').click({ modifiers: ['ControlOrMeta'] })
	const tabs = page.getByTestId('note-tabs').getByRole('tab')
	await expect(tabs).toHaveCount(2)
	await expect(tabs.nth(1)).toContainText('Red square.png')
	await expect(tabs.nth(1)).toHaveAttribute('aria-selected', 'true')
	await expect(page.locator('[data-testid="attachment-view"] .parasol-attachment-viewer')).toBeVisible()
	// The note's tab is still there: back to it, and to the picture again.
	await tabs.nth(0).click()
	await expect(page.locator('[data-testid="page"] .ProseMirror')).toBeVisible()
	await tabs.nth(1).click()
	await expect(page.locator('[data-testid="attachment-view"] .parasol-attachment-viewer')).toBeVisible()
	await expect(page.getByTestId('attachment-info')).toContainText('Red square.png')
	// A reload brings the file's tab back, read from disk.
	await page.reload()
	await expect(tabs).toHaveCount(2)
	await expect(tabs.nth(1)).toContainText('Red square.png')
	await expect(page.locator('[data-testid="attachment-view"] .parasol-attachment-viewer')).toBeVisible()
	expect(errors).toEqual([])
})

test('an attachment’s menu (right-click or ⋯): Open in New Tab, Download, and Delete after asking', async ({ page }) => {
	const { errors } = await start(page)
	await addFiles(page)
	const zip = page.locator('[data-testid="attachment"]').filter({ hasText: 'Archive.zip' })
	await zip.click({ button: 'right' })
	const menu = page.getByTestId('note-menu')
	await expect(menu.getByTestId('file-menu-new-tab')).toBeVisible()
	const download = page.waitForEvent('download')
	await menu.getByTestId('file-menu-download').click()
	expect((await download).suggestedFilename()).toBe('Archive.zip')
	// The ⋯ on the row opens the same menu.
	await zip.hover()
	await page.locator('[role="option"]', { has: zip }).locator('.parasol-list-row-action[data-action="menu"]').click()
	await menu.getByTestId('file-menu-delete').click()
	const ask = page.getByTestId('file-delete-confirm')
	await expect(ask).toContainText('Delete “Archive.zip”?')
	await ask.getByRole('button', { name: 'Cancel' }).click()
	await expect(page.getByTestId('attachment')).toHaveCount(3)
	await zip.click({ button: 'right' })
	await menu.getByTestId('file-menu-delete').click()
	await page.getByTestId('file-delete-go').click()
	await expect(page.getByTestId('attachment')).toHaveCount(2)
	await expect(zip).toHaveCount(0)
	expect(errors).toEqual([])
})

test('a PDF’s viewer stays open while a note shows in its tab group: going back to it doesn’t load it again', async ({ page }) => {
	await start(page)
	await addFiles(page)
	await page.locator('[data-testid="attachment"][data-kind="pdf"]').click({ modifiers: [process.platform === 'darwin' ? 'Meta' : 'Control'] })
	const frame = page.locator('[data-testid="attachment-view"] .parasol-attachment-frame:not([data-off])')
	await expect(frame).toHaveAttribute('src', /^blob:/)
	await frame.evaluate((f) => ((f as HTMLIFrameElement & { kept?: boolean }).kept = true))
	// Back to the note's tab, then the PDF's again: the same viewer, not a new one at page one.
	const tabsIn = page.getByTestId('note-tabs-tabs').locator('.parasol-dtab')
	await tabsIn.first().click()
	await expect(frame).toBeHidden()
	await tabsIn.last().click()
	await expect(frame).toBeVisible()
	expect(await frame.evaluate((f) => (f as HTMLIFrameElement & { kept?: boolean }).kept)).toBe(true)
})

test('deleting an attachment that’s open in a tab leaves the list in its folder', async ({ page }) => {
	const { errors } = await start(page)
	await page.evaluate(async (pdf) => {
		const dir = await (await (await navigator.storage.getDirectory()).getDirectoryHandle('Notes')).getDirectoryHandle('attachments', { create: true })
		for (const name of ['Report.pdf', 'Other.pdf']) {
			const w = await (await dir.getFileHandle(name, { create: true })).createWritable()
			await w.write(pdf)
			await w.close()
		}
		window.dispatchEvent(new Event('focus'))
	}, PDF)
	await page.getByTestId('folder').filter({ hasText: 'attachments' }).click()
	await expect(page.locator('.parasol-list-header-title')).toHaveText('attachments')
	const report = page.locator('[data-testid="attachment"]').filter({ hasText: 'Report.pdf' })
	await report.click({ modifiers: [process.platform === 'darwin' ? 'Meta' : 'Control'] })
	await expect(page.getByTestId('note-tabs-tabs').locator('.parasol-dtab')).toHaveCount(2)
	await report.click({ button: 'right' })
	await page.getByTestId('note-menu').getByTestId('file-menu-delete').click()
	await page.getByTestId('file-delete-go').click()
	// Its tab closes and the note's tab comes forward, but the list stays with the other attachments.
	await expect(report).toHaveCount(0)
	await expect(page.getByTestId('note-tabs-tabs').locator('.parasol-dtab')).toHaveCount(0)
	await expect(page.locator('.parasol-list-header-title')).toHaveText('attachments')
	await expect(page.locator('[data-testid="attachment"]').filter({ hasText: 'Other.pdf' })).toBeVisible()
	expect(errors).toEqual([])
})

test('a PDF far down a note starts its viewer only as it comes near, keeping its room meanwhile', async ({ page }) => {
	const { errors } = await start(page)
	await page.evaluate(async (pdf) => {
		const dir = await (await navigator.storage.getDirectory()).getDirectoryHandle('Notes')
		const att = await dir.getDirectoryHandle('attachments', { create: true })
		const put = async (d: FileSystemDirectoryHandle, name: string, data: string) => {
			const w = await (await d.getFileHandle(name, { create: true })).createWritable()
			await w.write(data)
			await w.close()
		}
		await put(att, 'Far.pdf', pdf)
		const lines = Array.from({ length: 120 }, (_, i) => `Line ${i + 1} of the long note.`).join('\n\n')
		await put(dir, 'Far.md', `# Far\n\n${lines}\n\n![Far.pdf](attachments/Far.pdf)\n`)
		window.dispatchEvent(new Event('focus'))
	}, PDF)
	await page.getByTestId('note').filter({ hasText: 'Far' }).first().click()
	const embed = page.getByTestId('pdf-embed')
	await expect(embed).toHaveCount(1)
	await expect(embed.getByTestId('pdf-embed-waiting')).toHaveCount(1)
	await expect(embed.getByTestId('pdf-embed-frame')).toHaveCount(0)
	const waiting = await embed.getByTestId('pdf-embed-waiting').evaluate((el) => el.getBoundingClientRect().height)
	expect(waiting).toBeGreaterThan(200)
	await embed.scrollIntoViewIfNeeded()
	await expect(embed.getByTestId('pdf-embed-frame')).toHaveAttribute('src', /^blob:/)
	expect(await embed.getByTestId('pdf-embed-frame').evaluate((el) => el.getBoundingClientRect().height)).toBe(waiting)
	expect(errors).toEqual([])
})

test('another folder’s list comes in one step: never the last folder’s files under its notes, nor its count', async ({ page }) => {
	const { errors } = await start(page)
	await page.evaluate(async () => {
		const root = await (await navigator.storage.getDirectory()).getDirectoryHandle('Notes')
		const sub = await root.getDirectoryHandle('Sub', { create: true })
		const put = async (dir: FileSystemDirectoryHandle, name: string, data: string) => {
			const w = await (await dir.getFileHandle(name, { create: true })).createWritable()
			await w.write(data)
			await w.close()
		}
		await put(sub, 'Sub note.md', '# Sub note\n')
		await put(sub, 'Report.pdf', '%PDF-1.4\n%%EOF\n')
		await put(sub, 'Archive.zip', 'PK\u0003\u0004')
		await put(root, 'Root.pdf', '%PDF-1.4\n%%EOF\n')
		window.dispatchEvent(new Event('focus'))
	})
	const sub = page.getByTestId('folder').filter({ hasText: 'Sub' })
	const states = { sub: '3 | Sub note, Archive.zip, Report.pdf', root: '2 | Welcome, Root.pdf' }
	/** Every state the list and its count pass through on the way to `to`, from a click on `go`. */
	async function frames(go: () => Promise<void>, to: string) {
		await page.evaluate(() => {
			const w = window as unknown as { listStates: string[] }
			w.listStates = []
			const take = () => {
				const count = document.querySelector('.parasol-list-header-count')?.textContent ?? ''
				const rows = [...document.querySelectorAll('[data-testid="note"] .parasol-list-item-title, [data-testid="attachment"] .parasol-list-item-title')].map((e) => e.textContent?.trim())
				const s = `${count} | ${rows.join(', ')}`
				if (w.listStates.at(-1) !== s) w.listStates.push(s)
			}
			new MutationObserver(take).observe(document.body, { subtree: true, childList: true, characterData: true })
			take()
		})
		await go()
		await expect.poll(() => page.evaluate(() => (window as unknown as { listStates: string[] }).listStates.at(-1))).toBe(to)
		await page.waitForTimeout(300)
		return page.evaluate(() => (window as unknown as { listStates: string[] }).listStates)
	}
	await sub.click()
	await expect(page.getByTestId('attachment')).toHaveCount(2)
	// Seen before, each folder's files come with its notes, both ways.
	expect(await frames(() => page.getByTestId('root-folder').click(), states.root)).toEqual([states.sub, states.root])
	expect(await frames(() => sub.click(), states.sub)).toEqual([states.root, states.sub])
	await page.getByTestId('all-notes').click()
	await expect(page.locator('.parasol-list-header-count')).toHaveText('2')
	expect(await frames(() => sub.click(), states.sub)).toEqual(['2 | Sub note, Welcome', states.sub])
	expect(errors).toEqual([])
})
