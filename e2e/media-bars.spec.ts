import { expect, test, type Page } from '@playwright/test'

// A picture's and a video page's bars (the kit's PictureBar and EmbedBar, PageEditor's
// `pictureBar`): Link, Copy image and the ⋯ menu's Delete, which moves the picture's file to
// Writer's Trash; Backspace only takes the picture out of the note. A video's caption is its title.

async function start(page: Page) {
	const errors: string[] = []
	page.on('pageerror', (e) => errors.push(e.message))
	await page.goto('/')
	await page.getByTestId('welcome-private').click()
	await expect(page.locator('[data-testid="page"] .ProseMirror')).toBeVisible()
	return { errors }
}

/** A note with a 600×300 PNG beside it (wide enough for the bar's buttons), and that note open. */
async function noteWithPicture(page: Page, text: string) {
	await page.evaluate(async (text) => {
		const root = await (await navigator.storage.getDirectory()).getDirectoryHandle('Notes')
		const c = document.createElement('canvas')
		;[c.width, c.height] = [600, 300]
		c.getContext('2d')!.fillRect(0, 0, 600, 300)
		const png = (await new Promise<Blob | null>((r) => c.toBlob(r, 'image/png')))!
		for (const [name, data] of [['dot.png', png], ['Pics.md', text]] as const) {
			const w = await (await root.getFileHandle(name, { create: true })).createWritable()
			await w.write(data)
			await w.close()
		}
		window.dispatchEvent(new Event('focus'))
	}, text)
	await page.getByTestId('note').filter({ has: page.locator('.parasol-list-item-title', { hasText: /^Pics$/ }) }).click()
	await expect(page.getByTestId('crumbs')).toContainText('Pics')
	await expect.poll(() => editor(page).locator('img').first().evaluate((i) => (i as HTMLImageElement).naturalWidth)).toBe(600)
}

const read = (page: Page, name: string) =>
	page.evaluate(async (name) => {
		const root = await (await navigator.storage.getDirectory()).getDirectoryHandle('Notes')
		return (await (await root.getFileHandle(name)).getFile()).text()
	}, name)
const exists = (page: Page, name: string) =>
	page.evaluate(async (name) => {
		const root = await (await navigator.storage.getDirectory()).getDirectoryHandle('Notes')
		return root.getFileHandle(name).then(
			() => true,
			() => false,
		)
	}, name)

const editor = (page: Page) => page.locator('[data-testid="page"] .ProseMirror')

test("a picture's bar: Expand, Add link (kept as a link around it), Copy image, and Delete moving its file to the Trash, put back from there", async ({ page, context }) => {
	await context.grantPermissions(['clipboard-read', 'clipboard-write'])
	const { errors } = await start(page)
	await noteWithPicture(page, 'Above\n\n![A dot](dot.png)\n\nBelow\n')
	const frame = editor(page).locator('.ref-picture-frame')
	const bar = page.getByTestId('picture-bar')
	await frame.hover()
	await expect(page.getByTestId('picture-bar-expand')).toBeVisible()
	expect(await bar.locator('button').evaluateAll((bs) => bs.map((b) => b.getAttribute('aria-label')))).toEqual(['Caption', 'Expand', 'Add link', 'Copy image', 'Download', 'Image actions'])

	await page.getByTestId('picture-bar-link').click()
	await page.getByTestId('picture-link-field').fill('https://example.com/a')
	await page.keyboard.press('Enter')
	await expect.poll(() => read(page, 'Pics.md'), { timeout: 5000 }).toBe('Above\n\n[![A dot](dot.png)](https://example.com/a)\n\nBelow\n')

	await frame.hover()
	await page.getByTestId('picture-bar-copy').click()
	await expect.poll(() => page.evaluate(async () => (await navigator.clipboard.read()).flatMap((i) => i.types))).toContain('image/png')

	await frame.hover()
	await page.getByTestId('picture-bar-more').click()
	await expect(page.getByTestId('picture-bar-menu')).toContainText('Open link')
	await page.getByTestId('picture-bar-delete').click()
	await expect(page.getByText('Moved dot.png to the Trash', { exact: true })).toBeVisible()
	await expect(editor(page).locator('img')).toHaveCount(0)
	await expect.poll(() => exists(page, 'dot.png')).toBe(false)
	await expect.poll(() => read(page, 'Pics.md'), { timeout: 5000 }).toBe('Above\n\nBelow\n')

	await page.getByTestId('trash').click()
	const row = page.getByTestId('trash-row').filter({ hasText: 'dot.png' })
	await expect(row).toBeVisible()
	await row.getByTestId('trash-restore').click()
	await expect.poll(() => exists(page, 'dot.png')).toBe(true)
	expect(errors).toEqual([])
})

test('a picture with no caption has the same room under it as over it', async ({ page }) => {
	const { errors } = await start(page)
	await noteWithPicture(page, '# Pics\n\nOver\n\n![dot](dot.png)\n\nUnder\n')
	const picture = editor(page).locator('.ref-picture')
	// Its bar is what left an empty line there.
	await expect(picture.getByTestId('picture-bar')).toBeAttached()
	const room = await picture.evaluate((el) => {
		const [over, img, under] = [el.previousElementSibling!, el.querySelector('img')!, el.nextElementSibling!].map((x) => x.getBoundingClientRect())
		return { over: Math.round(img.top - over.bottom), under: Math.round(under.top - img.bottom) }
	})
	expect(room.under).toBe(room.over)
	expect(errors).toEqual([])
})

test('Backspace on a selected picture takes it out of the note and keeps its file; right-click Delete moves the file to the Trash', async ({ page }) => {
	const { errors } = await start(page)
	await noteWithPicture(page, 'Above\n\n![](dot.png)\n\nMiddle\n\n![](dot.png)\n\nBelow\n')
	await editor(page).locator('.ref-picture img').first().click()
	await page.keyboard.press('Backspace')
	await expect(editor(page).locator('.ref-picture')).toHaveCount(1)
	await expect.poll(() => read(page, 'Pics.md'), { timeout: 5000 }).toBe('Above\n\nMiddle\n\n![](dot.png)\n\nBelow\n')
	expect(await exists(page, 'dot.png')).toBe(true)

	await editor(page).locator('.ref-picture img').click({ button: 'right' })
	await page.getByTestId('block-delete').click()
	await expect(editor(page).locator('.ref-picture')).toHaveCount(0)
	await expect.poll(() => exists(page, 'dot.png')).toBe(false)
	expect(errors).toEqual([])
})

test("a video page's bar: Open in YouTube, a caption kept as its title (the player stays loaded while it's typed), Copy link in its menu", async ({ page, context }) => {
	await context.grantPermissions(['clipboard-read', 'clipboard-write'])
	const { errors } = await start(page)
	await noteWithPicture(page, 'Above\n\n![](dot.png)\n\n![video](https://www.youtube.com/watch?v=dQw4w9WgXcQ)\n\nBelow\n')
	const video = editor(page).locator('.ref-embed')
	const iframe = await video.locator('iframe').elementHandle()
	await video.hover()
	const bar = page.getByTestId('embed-bar')
	expect(await bar.locator('button').evaluateAll((bs) => bs.map((b) => b.getAttribute('aria-label')))).toEqual(['Caption', 'Open in YouTube', 'Video actions'])
	await page.getByTestId('embed-bar-caption').click()
	await page.keyboard.type('A song')
	await page.keyboard.press('Enter')
	await expect.poll(() => read(page, 'Pics.md'), { timeout: 5000 }).toContain('![video](https://www.youtube.com/watch?v=dQw4w9WgXcQ "A song")\n')
	// The same player: a caption doesn't draw the block anew.
	expect(await video.locator('iframe').evaluate((f, before) => f === before, iframe)).toBe(true)
	await expect(video.locator('.ref-caption')).toHaveText('A song')

	await video.hover()
	await page.getByTestId('embed-bar-more').click()
	await page.getByTestId('embed-bar-copy-link').click()
	await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe('https://www.youtube.com/watch?v=dQw4w9WgXcQ')
	expect(errors).toEqual([])
})
