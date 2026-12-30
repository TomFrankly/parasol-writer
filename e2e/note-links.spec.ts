import { expect, test, type Page } from '@playwright/test'

// Links between notes (`@`, `[[`, kept as `[[Wiki Links]]`), and files dropped in: a PDF as a link
// that opens in Writer's tab, a clip played from the notes folder (lib/editor/note-links.ts, pictures.ts).

async function start(page: Page) {
	const errors: string[] = []
	page.on('pageerror', (e) => errors.push(e.message))
	await page.goto('/')
	await page.getByTestId('welcome-private').click()
	await expect(page.locator('[data-testid="page"] .ProseMirror')).toBeVisible()
	return { errors }
}

/** Puts files in the private folder and has the app read the disk again. */
async function put(page: Page, files: Record<string, string>) {
	await page.evaluate(async (files) => {
		let dir = await (await navigator.storage.getDirectory()).getDirectoryHandle('Notes')
		for (const [name, text] of Object.entries(files)) {
			const w = await (await dir.getFileHandle(name, { create: true })).createWritable()
			await w.write(text)
			await w.close()
		}
		window.dispatchEvent(new Event('focus'))
	}, files)
}

const read = (page: Page, path: string) =>
	page.evaluate(async (path) => {
		let dir = await (await navigator.storage.getDirectory()).getDirectoryHandle('Notes')
		const parts = path.split('/')
		for (const p of parts.slice(0, -1)) dir = await dir.getDirectoryHandle(p)
		return (await (await dir.getFileHandle(parts.at(-1)!)).getFile()).text()
	}, path)

const editor = (page: Page) => page.locator('[data-testid="page"] .ProseMirror')

async function openNote(page: Page, title: string) {
	await page.getByTestId('note').filter({ has: page.locator('.parasol-list-item-title', { hasText: new RegExp(`^${title}$`) }) }).click()
	await expect(page.getByTestId('crumbs')).toContainText(title)
}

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

test('[[ and @ both link a note, kept as a [[Wiki Link]]; a click on the chip opens it', async ({ page }) => {
	const { errors } = await start(page)
	await put(page, { 'Second Note.md': '# Second Note\n\nHello.\n', 'Links.md': 'Start\n' })
	await openNote(page, 'Links')
	await editor(page).click()
	await page.keyboard.press('End')
	await page.keyboard.type(' see [[Seco')
	await expect(page.getByTestId('mention-menu').getByText('Second Note')).toBeVisible()
	await page.keyboard.press('Enter')
	await page.keyboard.type('and @Seco')
	await expect(page.getByTestId('mention-menu').getByText('Second Note')).toBeVisible()
	await page.keyboard.press('Enter')
	await expect(editor(page).locator('.ref-mention, [data-mention], .pm-mention').first()).toBeVisible()
	await expect.poll(() => read(page, 'Links.md'), { timeout: 5000 }).toContain('see [[Second Note]] and [[Second Note]]')
	expect(await read(page, 'Links.md')).not.toContain('\\[')
	// The chip opens its note.
	await editor(page).locator('.ref-mention, [data-mention], .pm-mention').first().click()
	await expect(page.getByTestId('crumbs')).toContainText('Second Note')
	expect(errors).toEqual([])
})

test('wiki links in a note read as chips and are written back as they were', async ({ page }) => {
	await start(page)
	const text = 'Read [[Second Note]], [[Second Note|the other one]] and [[Gone]], not ![[Second Note]].\n'
	await put(page, { 'Second Note.md': 'Hi\n', 'Wiki.md': text })
	await openNote(page, 'Wiki')
	const chips = editor(page).locator('.ref-mention, [data-mention], .pm-mention')
	await expect(chips).toHaveCount(3)
	await expect(chips.nth(1)).toContainText('Second Note')
	// An edit elsewhere in the line keeps every link as written.
	await editor(page).click()
	await page.keyboard.press('Control+End')
	await page.keyboard.press('End')
	await page.keyboard.type(' End')
	await expect.poll(() => read(page, 'Wiki.md'), { timeout: 5000 }).toContain('End')
	expect(await read(page, 'Wiki.md')).toBe(text.replace('.\n', '. End\n'))
})

test('a dropped PDF is kept in attachments and shown in the note; Open in Tab opens it in a tab', async ({ page }) => {
	const { errors } = await start(page)
	await put(page, { 'Doc.md': 'A note\n' })
	await openNote(page, 'Doc')
	await drop(page, 'Report.pdf', 'application/pdf', '%PDF-1.4\n%%EOF\n')
	const embed = editor(page).getByTestId('pdf-embed')
	await expect(embed).toContainText('Report.pdf')
	await expect(embed.getByTestId('pdf-embed-frame')).toHaveAttribute('src', /^blob:/)
	// The viewer starts right under its bar: no blank line between them.
	expect(await embed.evaluate((el) => el.querySelector('iframe')!.getBoundingClientRect().top - el.querySelector('.pw-embed-bar')!.getBoundingClientRect().bottom)).toBe(0)
	await expect.poll(() => read(page, 'Doc.md'), { timeout: 5000 }).toContain('![Report.pdf](attachments/Report.pdf)')
	expect(await read(page, 'attachments/Report.pdf')).toContain('%PDF')
	await embed.getByTestId('pdf-embed-open').click()
	await expect(page.locator('.parasol-dtab[data-state="on"]')).toContainText('Report.pdf')
	await expect(page.locator('[data-testid="attachment-view"] .parasol-attachment-frame:not([data-off])')).toBeVisible()
	expect(errors).toEqual([])
})

test('a PDF line in a note reads as its viewer and is written back as it was; a link to one opens in the app', async ({ page }) => {
	await start(page)
	await page.evaluate(async () => {
		const dir = await (await (await navigator.storage.getDirectory()).getDirectoryHandle('Notes')).getDirectoryHandle('attachments', { create: true })
		const w = await (await dir.getFileHandle('My Report.pdf', { create: true })).createWritable()
		await w.write('%PDF-1.4\n%%EOF\n')
		await w.close()
	})
	const text = 'Above\n\n![My Report.pdf](attachments/My%20Report.pdf)\n\nSee [the report](attachments/My%20Report.pdf).\n'
	await put(page, { 'Pdf.md': text })
	await openNote(page, 'Pdf')
	await expect(editor(page).getByTestId('pdf-embed')).toContainText('My Report.pdf')
	await expect(editor(page).getByTestId('pdf-embed-frame')).toHaveAttribute('src', /^blob:/)
	await editor(page).getByText('Above').click()
	await page.keyboard.press('End')
	await page.keyboard.type('!')
	await expect.poll(() => read(page, 'Pdf.md'), { timeout: 5000 }).toBe(text.replace('Above', 'Above!'))
	// The link's right-click Open Link opens the file in Writer, not a second copy of the app.
	await editor(page).locator('a', { hasText: 'the report' }).click({ button: 'right' })
	await page.getByTestId('editor-menu-open-link').click()
	await expect(page.locator('.parasol-dtab[data-state="on"]')).toContainText('My Report.pdf')
	expect(page.context().pages()).toHaveLength(1)
})

test('a dropped clip plays from the notes folder', async ({ page }) => {
	await start(page)
	await put(page, { 'Clip.md': 'A note\n' })
	await openNote(page, 'Clip')
	// An MP4's first box, so the upload checks see a clip (the bytes after it needn't play).
	await drop(page, 'clip.mp4', 'video/mp4', '\u0000\u0000\u0000\u0018ftypisom\u0000\u0000\u0002\u0000 not really a clip')
	const video = editor(page).locator('video')
	await expect(video).toHaveCount(1)
	await expect.poll(() => video.evaluate((v) => (v as HTMLVideoElement).src)).toMatch(/^blob:/)
	await expect.poll(() => read(page, 'Clip.md'), { timeout: 5000 }).toContain('attachments/clip.mp4')
})

test('Copy Link on an attachment, pasted into a note in another folder, shows it there by a path from that note', async ({ page, context }) => {
	await context.grantPermissions(['clipboard-read', 'clipboard-write'])
	const { errors } = await start(page)
	await page.evaluate(async () => {
		const root = await (await navigator.storage.getDirectory()).getDirectoryHandle('Notes')
		const write = async (dir: FileSystemDirectoryHandle, name: string, text: string) => {
			const w = await (await dir.getFileHandle(name, { create: true })).createWritable()
			await w.write(text)
			await w.close()
		}
		await write(await root.getDirectoryHandle('attachments', { create: true }), 'My Report.pdf', '%PDF-1.4\n%%EOF\n')
		await write(await root.getDirectoryHandle('Sub', { create: true }), 'Deep.md', 'Deep note\n')
		window.dispatchEvent(new Event('focus'))
	})
	await page.getByTestId('folder').filter({ hasText: 'attachments' }).click()
	const file = page.locator('[data-testid="attachment"]').filter({ hasText: 'My Report.pdf' })
	await file.click({ button: 'right' })
	await page.getByTestId('note-menu').getByTestId('file-menu-copy-link').click()
	await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe('![My Report.pdf](attachments/My%20Report.pdf)')
	await page.getByTestId('folder').filter({ hasText: 'Sub' }).click()
	await openNote(page, 'Deep')
	await editor(page).getByText('Deep note').click()
	await page.keyboard.press('End')
	await page.keyboard.press('Enter')
	await page.evaluate(async () => {
		const data = new DataTransfer()
		data.setData('text/plain', await navigator.clipboard.readText())
		document.querySelector('[data-testid="page"] .ProseMirror')!.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }))
	})
	await expect(editor(page).getByTestId('pdf-embed')).toContainText('My Report.pdf')
	await expect(editor(page).getByTestId('pdf-embed-frame')).toHaveAttribute('src', /^blob:/)
	await expect.poll(() => read(page, 'Sub/Deep.md'), { timeout: 5000 }).toContain('![My Report.pdf](../attachments/My%20Report.pdf)')
	expect(errors).toEqual([])
})

test("Obsidian's picture embeds show the picture they name, found by name anywhere in the folder, and a YouTube page written as a picture plays; both are written back as they were", async ({ page }) => {
	const { errors } = await start(page)
	await page.evaluate(async () => {
		const root = await (await navigator.storage.getDirectory()).getDirectoryHandle('Notes')
		// A 1×1 PNG, in a folder of its own: Obsidian links it by its name alone.
		const png = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='), (c) => c.charCodeAt(0))
		const w = await (await (await root.getDirectoryHandle('Images', { create: true })).getFileHandle('Pasted image 1.png', { create: true })).createWritable()
		await w.write(png)
		await w.close()
	})
	const text = 'Above\n\n![[Pasted image 1.png]]\n\n![](https://www.youtube.com/embed/Ey-cAHDme2s?feature=oembed)\n'
	await put(page, { 'Day.md': text })
	await openNote(page, 'Day')
	const img = editor(page).locator('img').first()
	await expect.poll(() => img.evaluate((i) => (i as HTMLImageElement).src)).toMatch(/^blob:/)
	await expect.poll(() => img.evaluate((i) => (i as HTMLImageElement).naturalWidth)).toBe(1)
	await expect(editor(page).locator('iframe[src*="youtube"]')).toHaveCount(1)
	await expect(editor(page)).not.toContainText('![[')
	await editor(page).getByText('Above').click()
	await page.keyboard.press('End')
	await page.keyboard.type('!')
	await expect.poll(() => read(page, 'Day.md'), { timeout: 5000 }).toBe(text.replace('Above', 'Above!'))
	expect(errors).toEqual([])
})
