import { expect, test, type Page } from '@playwright/test'

async function start(page: Page) {
	const errors: string[] = []
	page.on('pageerror', (e) => errors.push(e.message))
	await page.setViewportSize({ width: 1440, height: 900 })
	await page.goto('/')
	await page.getByTestId('welcome-private').click()
	await expect(page.locator('[data-testid="page"] .ProseMirror')).toBeVisible()
	return { errors }
}
async function openPage(page: Page, name: string) {
	await page.keyboard.press('ControlOrMeta+,')
	await page.locator('.parasol-settings-list').getByText(name, { exact: true }).click()
}
const editor = (page: Page) => page.locator('[data-testid="page"] .ProseMirror')

test('Text Width in a note’s menu is one setting for every note', async ({ page }) => {
	const { errors } = await start(page)
	await page.getByTestId('note-menu-button').click()
	await page.getByTestId('page-text-width').click()
	await expect(page.getByTestId('page-text-width-default')).toHaveCount(0)
	await page.getByTestId('page-text-width-full').click()
	await page.keyboard.press('Escape')
	await openPage(page, 'Editor')
	await expect(page.getByRole('dialog')).toContainText('Full width')
	expect(errors).toEqual([])
})

test('the Teleprompter opens on the note and closes with Esc', async ({ page }) => {
	const { errors } = await start(page)
	await page.keyboard.press('ControlOrMeta+Alt+r')
	const prompter = page.locator('.parasol-teleprompter')
	await expect(prompter).toBeVisible()
	await expect(prompter).toContainText('Your notes are plain Markdown files')
	await page.keyboard.press('Escape')
	await expect(prompter).toHaveCount(0)
	expect(errors).toEqual([])
})

test('General settings show subfolder contents and turn tooltips off', async ({ page }) => {
	const { errors } = await start(page)
	await openPage(page, 'General')
	const subfolders = page.getByTestId('settings-subfolders')
	await expect(subfolders).not.toBeChecked()
	await subfolders.click()
	await expect(subfolders).toBeChecked()
	await page.getByTestId('settings-tooltips').click()
	await expect(page.getByTestId('settings-tooltips')).not.toBeChecked()
	await page.reload()
	await openPage(page, 'General')
	await expect(page.getByTestId('settings-subfolders')).toBeChecked()
	await expect(page.getByTestId('settings-tooltips')).not.toBeChecked()
	expect(errors).toEqual([])
})

test('Export All saves a zip of every note', async ({ page }) => {
	await start(page)
	await openPage(page, 'General')
	const [download] = await Promise.all([page.waitForEvent('download'), page.getByTestId('settings-export-all').click()])
	expect(download.suggestedFilename()).toMatch(/^parasol-writer-export-\d{4}-\d{2}-\d{2}\.zip$/)
})

test('spell check underlines a misspelling and Add to Dictionary keeps it', async ({ page }) => {
	const { errors } = await start(page)
	await editor(page).click()
	await page.keyboard.press('ControlOrMeta+End')
	await page.keyboard.press('Enter')
	await page.keyboard.type('Thsi wrod ')
	const wrong = page.locator('.pw-misspelled[data-word="wrod"]')
	await expect(wrong).toHaveCount(1, { timeout: 10_000 })
	await wrong.click({ button: 'right' })
	await expect(page.getByTestId('spell-suggestion').first()).toBeVisible({ timeout: 10_000 })
	// One menu, with the page's own items under the spellings.
	await expect(page.getByRole('menu')).toHaveCount(1)
	await expect(page.getByTestId('editor-menu').getByTestId('spell-add')).toBeVisible()
	await expect(page.getByTestId('editor-menu-cut')).toBeVisible()
	await expect(page.getByTestId('editor-menu-add-to-dictionary')).toHaveCount(0)
	// Closing it leaves nothing under it.
	await page.keyboard.press('Escape')
	await expect(page.getByRole('menu')).toHaveCount(0)
	await wrong.click({ button: 'right' })
	await page.getByTestId('spell-add').click()
	await expect(wrong).toHaveCount(0)
	await expect(page.locator('.pw-misspelled[data-word="Thsi"]')).toHaveCount(1)
	await openPage(page, 'Spelling')
	await expect(page.getByRole('dialog')).toContainText('wrod')
	expect(errors).toEqual([])
})

test('a misspelling’s menu puts a spelling in, ignores it, or opens Spelling settings, and other words have none of it', async ({ page }) => {
	const { errors } = await start(page)
	await editor(page).click()
	await page.keyboard.press('ControlOrMeta+End')
	await page.keyboard.press('Enter')
	await page.keyboard.type('Thsi wrod speling recieve ')
	const wrong = (w: string) => page.locator(`.pw-misspelled[data-word="${w}"]`)
	await expect(wrong('recieve')).toHaveCount(1, { timeout: 10_000 })
	await wrong('recieve').click({ button: 'right' })
	await page.getByTestId('spell-suggestion').getByText('receive', { exact: true }).click()
	await expect(editor(page)).toContainText('speling receive')
	await expect(editor(page)).toBeFocused()
	await wrong('speling').click({ button: 'right' })
	await page.getByTestId('spell-ignore').click()
	await expect(wrong('speling')).toHaveCount(0)
	// The keyboard's menu key, with the word selected.
	await page.keyboard.press('ControlOrMeta+End')
	for (let i = 0; i < 3; i++) await page.keyboard.press('Alt+ArrowLeft')
	await page.keyboard.press('Shift+F10')
	await expect(page.getByTestId('spell-suggestion').first()).toBeVisible()
	await page.keyboard.press('Escape')
	await wrong('wrod').click({ button: 'right' })
	await page.getByTestId('spell-settings').click()
	await expect(page.getByRole('dialog')).toContainText('Dictionary')
	await page.keyboard.press('Escape')
	await expect(page.getByRole('dialog')).toHaveCount(0)
	// A word that's right: the page's menu alone.
	await editor(page).locator('h1, h2, p').first().click({ button: 'right' })
	await expect(page.getByTestId('editor-menu')).toBeVisible()
	await expect(page.getByTestId('spell-add')).toHaveCount(0)
	expect(errors).toEqual([])
})

test('a selected word goes into your dictionary from the right-click menu', async ({ page }) => {
	const { errors } = await start(page)
	await editor(page).click()
	await page.keyboard.press('ControlOrMeta+End')
	await page.keyboard.press('Enter')
	await page.keyboard.type(' Parasolish')
	await page.keyboard.press('Alt+Shift+ArrowLeft')
	await page.keyboard.press('Shift+F10')
	const item = page.getByTestId('editor-menu-add-to-dictionary')
	await expect(item).toHaveText('Add “Parasolish” to Dictionary')
	await item.click()
	await openPage(page, 'Spelling')
	await expect(page.getByRole('dialog')).toContainText('Parasolish')
	expect(errors).toEqual([])
})

test('Import Words adds a pasted list to your dictionary', async ({ page }) => {
	const { errors } = await start(page)
	await openPage(page, 'Spelling')
	await page.getByTestId('words-import').click()
	const box = page.getByTestId('words-import-text')
	await expect(box).toBeFocused()
	await page.keyboard.type('Parasolish')
	await page.keyboard.press('Enter')
	await page.keyboard.type('Bifurcade, Zentangly')
	await expect(page.getByTestId('words-import-go')).toHaveText('Add 3 Words')
	await page.getByTestId('words-import-go').click()
	await expect(page.getByTestId('words-import-dialog')).toHaveCount(0)
	const table = page.getByTestId('custom-words')
	for (const w of ['Parasolish', 'Bifurcade', 'Zentangly']) await expect(table).toContainText(w)
	expect(errors).toEqual([])
})

test('Default Paper Background is picked in the picture picker; a note can pick its own', async ({ page }) => {
	const { errors } = await start(page)
	await openPage(page, 'Paper Mode')
	const field = page.getByTestId('writing-paper-desk')
	await expect(field).toContainText('Warm gray')
	await field.click()
	const picker = page.getByTestId('writing-paper-desk-body')
	await expect(picker.getByRole('option', { name: 'Warm gray', exact: true })).toHaveAttribute('aria-selected', 'true')
	await picker.getByRole('option', { name: 'Sage', exact: true }).click()
	await expect(field).toContainText('Sage')
	await field.click()
	await picker.getByRole('tab', { name: 'Paintings' }).click()
	await picker.getByRole('option').first().click()
	await expect(field).not.toContainText('Sage')
	expect(await page.evaluate(() => JSON.parse(localStorage.getItem('parasol:writing') ?? '{}').paper?.image)).toBeTruthy()
	expect(errors).toEqual([])
})

test('a note picks its own Paper Background from the ⋯ menu', async ({ page }) => {
	const { errors } = await start(page)
	// Paper Mode on, then ⋯ › Paper Mode Options › Paper Background.
	await page.getByTestId('note-menu-button').click()
	await page.getByTestId('writing-paper').click()
	await page.getByTestId('paper-options').click()
	await expect(page.getByTestId('writing-paper-desk')).toContainText('Default')
	// Paper Background… opens the picture picker (Settings' and a cover's).
	await page.getByTestId('writing-paper-desk').click()
	await expect(page.getByTestId('desk-dialog')).toBeVisible()
	await expect(page.getByTestId('desk-default')).toHaveCount(0)
	await page.getByTestId('desk-picker').getByRole('option', { name: 'Slate', exact: true }).click()
	await expect(page.locator('[data-parasol-paper-desk]')).toHaveAttribute('style', /#384a5c/)
	expect(Object.values(await page.evaluate(() => JSON.parse(localStorage.getItem('parasol:writing-page-desk') ?? '{}')))).toEqual([{ color: '#384a5c', image: null }])
	// Again: it shows the pick, and Use Default.
	await page.getByTestId('note-menu-button').click()
	await page.getByTestId('paper-options').click()
	await expect(page.getByTestId('writing-paper-desk')).toContainText('Slate')
	await page.getByTestId('writing-paper-desk').click()
	await expect(page.getByTestId('desk-picker').getByRole('option', { name: 'Slate', exact: true })).toHaveAttribute('aria-selected', 'true')
	// Paintings show their pictures (the app's own files, over http in dev).
	await page.getByTestId('desk-picker').getByRole('tab', { name: 'Paintings' }).click()
	await expect.poll(() => page.getByTestId('desk-picker').locator('[role=option] img').first().evaluate((i) => (i as HTMLImageElement).naturalWidth)).toBeGreaterThan(0)
	await page.getByTestId('desk-picker').getByRole('tab', { name: 'Colors' }).click()
	await page.getByTestId('desk-picker').getByRole('option', { name: 'Sky', exact: true }).click()
	await expect(page.getByTestId('desk-dialog')).toHaveCount(0)
	expect(Object.values(await page.evaluate(() => JSON.parse(localStorage.getItem('parasol:writing-page-desk') ?? '{}')))).toEqual([{ color: '#a8bcd4', image: null }])
	await page.getByTestId('note-menu-button').click()
	await page.getByTestId('paper-options').click()
	await page.getByTestId('writing-paper-desk').click()
	await page.getByTestId('desk-default').click()
	expect(await page.evaluate(() => JSON.parse(localStorage.getItem('parasol:writing-page-desk') ?? '{}'))).toEqual({})
	expect(errors).toEqual([])
})

/** Answers Unsplash for the test (the playwright config gives the dev build a made-up key): six photos, and their downloads counted. */
async function fakeUnsplash(page: Page) {
	const downloads: string[] = []
	const photos = Array.from({ length: 6 }, (_, i) => ({
		id: `p${i}`,
		width: 4000,
		height: 3000,
		alt_description: `a quiet desk ${i}`,
		urls: { raw: `https://images.unsplash.com/photo-${i}?ixid=t` },
		links: { html: `https://unsplash.com/photos/p${i}`, download_location: `https://api.unsplash.com/photos/p${i}/download?ixid=t` },
		user: { name: `Ada Lens ${i}`, username: `ada${i}`, links: { html: `https://unsplash.com/@ada${i}` } },
	}))
	const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAFklEQVR4nGP8z8DAwMDAxMDAwMDAAAANHQEDK+mmyAAAAABJRU5ErkJggg==', 'base64')
	await page.route('https://images.unsplash.com/**', (r) => r.fulfill({ contentType: 'image/png', body: png, headers: { 'access-control-allow-origin': '*' } }))
	await page.route('https://api.unsplash.com/**', (r) => {
		const url = new URL(r.request().url())
		const json = (body: unknown) => r.fulfill({ json: body, headers: { 'access-control-allow-origin': '*' } })
		if (url.pathname.endsWith('/download')) {
			downloads.push(url.href)
			return json({ url: 'https://images.unsplash.com/photo-0?ixid=t' })
		}
		return json(url.pathname === '/photos' ? photos : { total: 0, total_pages: 0, results: [] })
	})
	return downloads
}

test('Unsplash photos are three to a row, credited on each card, and a pick is reported to Unsplash', async ({ page }) => {
	const { errors } = await start(page)
	const downloads = await fakeUnsplash(page)
	await page.getByTestId('note-menu-button').click()
	await page.getByTestId('writing-paper').click()
	await page.getByTestId('paper-options').click()
	await page.getByTestId('writing-paper-desk').click()
	const picker = page.getByTestId('desk-picker')
	// Colors: three to a row, no credit lines (the app's own swatches).
	const across = async () => {
		const tops = await picker.getByRole('option').evaluateAll((els) => els.slice(0, 4).map((e) => Math.round(e.getBoundingClientRect().top)))
		return [tops[0] === tops[1] && tops[1] === tops[2], tops[3] > tops[0]]
	}
	await expect.poll(across).toEqual([true, true])
	await expect(picker.getByTestId('desk-picker-grid-caption')).toHaveCount(0)
	await picker.getByRole('tab', { name: 'Unsplash' }).click()
	await expect(picker.getByRole('option')).toHaveCount(6)
	await expect.poll(across).toEqual([true, true])
	// Each card: "Name on Unsplash", both linked with the app's referral parameters; read out as the card's description.
	const caption = picker.getByTestId('desk-picker-grid-caption').first()
	await expect(caption).toHaveText('Ada Lens 0 on Unsplash')
	await expect(caption.getByRole('link', { name: 'Ada Lens 0', includeHidden: true })).toHaveAttribute('href', 'https://unsplash.com/@ada0?utm_source=parasol_writer&utm_medium=referral')
	await expect(caption.getByRole('link', { name: 'Unsplash', includeHidden: true })).toHaveAttribute('href', 'https://unsplash.com/?utm_source=parasol_writer&utm_medium=referral')
	await expect(picker.getByRole('option').first()).toHaveAccessibleDescription('Ada Lens 0 on Unsplash')
	expect(downloads).toEqual([])
	// A pick: Unsplash hears it once, and the desk shows the photo from Unsplash's own address.
	await picker.getByRole('option').first().click()
	await expect(page.getByTestId('desk-dialog')).toHaveCount(0)
	await expect.poll(() => downloads.length).toBe(1)
	expect(downloads[0]).toBe('https://api.unsplash.com/photos/p0/download?ixid=t')
	const desk = Object.values(await page.evaluate(() => JSON.parse(localStorage.getItem('parasol:writing-page-desk') ?? '{}'))) as { image: string | null }[]
	expect(desk[0].image).toMatch(/^https:\/\/images\.unsplash\.com\/photo-0\?/)
	await expect(page.locator('[data-parasol-paper-desk] [data-active=true]')).toHaveAttribute('style', /images\.unsplash\.com\/photo-0/)
	await page.waitForTimeout(300)
	expect(downloads).toHaveLength(1)
	expect(errors).toEqual([])
})

test('an uploaded Paper Background is kept on the device, and lasts a reload', async ({ page }) => {
	const { errors } = await start(page)
	await page.getByTestId('note-menu-button').click()
	await page.getByTestId('writing-paper').click()
	await page.getByTestId('paper-options').click()
	await page.getByTestId('writing-paper-desk').click()
	const picker = page.getByTestId('desk-picker')
	await picker.getByRole('tab', { name: 'Upload' }).click()
	await expect(picker).not.toContainText('Commons file page')
	const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAFklEQVR4nGP8z8DAwMDAxMDAwMDAAAANHQEDK+mmyAAAAABJRU5ErkJggg==', 'base64')
	await picker.locator('input[type=file]').setInputFiles({ name: 'My desk.png', mimeType: 'image/png', buffer: png })
	await expect(page.getByTestId('desk-dialog')).toHaveCount(0)
	const saved = () => page.evaluate(() => Object.values(JSON.parse(localStorage.getItem('parasol:writing-page-desk') ?? '{}')) as { image: string | null }[])
	await expect.poll(async () => (await saved())[0]?.image ?? '').toMatch(/^upload:/)
	await page.reload()
	await expect(page.locator('[data-parasol-paper-desk] [data-active=true]')).toHaveAttribute('style', /blob:/)
	await page.getByTestId('note-menu-button').click()
	await page.getByTestId('paper-options').click()
	await expect(page.getByTestId('writing-paper-desk')).toContainText('My desk')
	// It's picked again from Uploads (where the picker opens, the desk being an upload), not Paintings.
	await page.getByTestId('writing-paper-desk').click()
	const again = page.getByTestId('desk-picker')
	await expect(again.getByRole('tab', { name: 'Uploads' })).toHaveAttribute('aria-selected', 'true')
	await expect(again.getByRole('option', { name: /My desk/ })).toBeVisible()
	await again.getByRole('tab', { name: 'Paintings' }).click()
	await expect(again.getByRole('option').first()).toBeVisible()
	await expect(again.getByRole('option', { name: /My desk/ })).toHaveCount(0)
	expect(errors).toEqual([])
})

test('the Teleprompter’s Settings drawer changes it as it plays', async ({ page }) => {
	const { errors } = await start(page)
	await page.keyboard.press('ControlOrMeta+Alt+r')
	const prompter = page.locator('.parasol-teleprompter')
	await expect(prompter).toBeVisible()
	const drawer = page.getByTestId('teleprompter-drawer')
	await expect(drawer).not.toHaveClass(/open/)
	await page.getByTestId('teleprompter-settings').click()
	await expect(drawer).toHaveClass(/open/)
	// Opening it changes nothing (a slider snapping Reading Line's third to its step).
	await expect(drawer.getByText('Default', { exact: true })).toBeVisible()
	expect(await page.evaluate(() => JSON.parse(localStorage.getItem('parasol:writing') ?? '{}').teleprompter?.readingLine)).toBeCloseTo(100 / 3)
	// A slider takes the arrow keys while it has focus (they don't change the speed or step).
	const size = drawer.getByTestId('teleprompter-size-slider').getByRole('slider')
	await size.focus()
	await page.keyboard.press('ArrowRight')
	await expect(prompter).toHaveAttribute('style', /--tp-size: 52px/)
	await drawer.getByRole('radio', { name: 'Manual' }).click()
	await expect(prompter).toHaveClass(/manual/)
	await drawer.getByTestId('teleprompter-mirror').click()
	await expect(prompter).toHaveClass(/mirror/)
	// Esc closes the drawer first, then the Teleprompter.
	await page.keyboard.press('Escape')
	await expect(drawer).not.toHaveClass(/open/)
	await expect(prompter).toBeVisible()
	await page.keyboard.press('Escape')
	await expect(prompter).toHaveCount(0)
	const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('parasol:writing') ?? '{}').teleprompter)
	expect(saved).toMatchObject({ fontSize: 52, mode: 'manual', mirror: true })
	expect(errors).toEqual([])
})

test('a source clicked in the Paper Background picker has its search ready to type in', async ({ page }) => {
	const { errors } = await start(page)
	await page.getByTestId('note-menu-button').click()
	await page.getByTestId('writing-paper').click()
	await page.getByTestId('paper-options').click()
	await page.getByTestId('writing-paper-desk').click()
	const picker = page.getByTestId('desk-picker')
	const focused = () => page.evaluate(() => document.activeElement?.getAttribute('data-testid'))
	await expect.poll(focused).toBe('desk-picker-grid-search')
	await picker.getByRole('tab', { name: 'Commons' }).click()
	await expect.poll(focused).toBe('desk-picker-grid-search')
	await expect(picker.getByTestId('desk-picker-grid-search')).toHaveAttribute('placeholder', /Commons|Search/)
	await picker.getByRole('tab', { name: 'Paintings' }).click()
	await expect.poll(focused).toBe('desk-picker-grid-search')
	await page.keyboard.type('sea')
	await expect(picker.getByTestId('desk-picker-grid-search')).toHaveValue('sea')
	// The arrow keys move along the rail and leave focus there.
	await picker.getByRole('tab', { name: 'Paintings' }).focus()
	await page.keyboard.press('ArrowDown')
	await expect.poll(focused).toMatch(/^desk-picker-source-|desk-picker-tab-upload/)
	expect(errors).toEqual([])
})

test('Space runs Look closer from a picture’s ⋯ menu, wherever the pointer is', async ({ page }) => {
	await start(page)
	await page.getByTestId('note-menu-button').click()
	await page.getByTestId('writing-paper').click()
	await page.getByTestId('paper-options').click()
	await page.getByTestId('writing-paper-desk').click()
	const p = page.getByTestId('desk-picker')
	await p.getByRole('tab', { name: 'Paintings' }).click()
	const tile = p.locator('[data-testid="desk-picker-grid-tile"]').first()
	await tile.hover()
	await tile.locator('..').getByTestId('desk-picker-more').click()
	await expect(page.getByTestId('desk-picker-menu')).toBeVisible()
	await page.mouse.move(5, 5)
	await page.keyboard.press(' ')
	await expect(page.locator('.media-lightbox')).toBeVisible()
	await expect(page.getByTestId('desk-picker-menu')).toHaveCount(0)
})

test('Paper Mode’s desk has a right-click menu: Change Background, Reposition, Turn Off', async ({ page }) => {
	const { errors } = await start(page)
	await page.getByTestId('note-menu-button').click()
	await page.getByTestId('writing-paper').click()
	await page.keyboard.press('Escape')
	await expect(page.locator('[role="menu"]')).toHaveCount(0)
	const desk = page.locator('[data-testid="page"] [data-parasol-paper]')
	const sheet = page.locator('[data-testid="page"] [data-parasol-paper-sheet]')
	const box = (await sheet.boundingBox())!
	const at = { x: box.x - 15, y: box.y + 200 }
	// The sheet keeps the editor's own menu.
	await sheet.click({ button: 'right', position: { x: 100, y: 200 } })
	await expect(page.locator('[role="menu"]')).toBeVisible()
	await expect(page.getByTestId('desk-menu')).toHaveCount(0)
	await page.keyboard.press('Escape')
	await expect(page.locator('[role="menu"]')).toHaveCount(0)
	await expect(page.locator('body')).not.toHaveCSS('pointer-events', 'none')

	await page.mouse.click(at.x, at.y, { button: 'right' })
	await expect(page.getByTestId('desk-menu')).toBeVisible()
	// The default desk is a color: nothing to reposition.
	await expect(page.getByTestId('desk-menu-reposition')).toHaveAttribute('data-disabled', '')
	await page.getByTestId('desk-menu-background').click()
	const p = page.getByTestId('desk-picker')
	await p.getByRole('tab', { name: 'Paintings' }).click()
	await p.locator('[data-testid="desk-picker-grid-tile"]').first().click()
	await expect(page.getByTestId('desk-dialog')).toHaveCount(0)
	await expect(page.locator('body')).not.toHaveCSS('pointer-events', 'none')

	const layer = page.locator('[data-testid="page"] .dv-desk .parasol-paper-desk-layer[style*="background-image"]').last()
	await expect(layer).toHaveCSS('background-position', '50% 50%')
	await page.mouse.click(at.x, at.y, { button: 'right' })
	await page.getByTestId('desk-menu-reposition').click()
	await expect(page.getByTestId('desk-reposition-editor')).toBeFocused()
	await page.keyboard.press('Shift+ArrowUp')
	await page.keyboard.press('Shift+ArrowUp')
	await expect(layer).toHaveCSS('background-position', '50% 30%')
	// Escape puts it back.
	await page.keyboard.press('Escape')
	await expect(page.getByTestId('desk-reposition')).toHaveCount(0)
	await expect(layer).toHaveCSS('background-position', '50% 50%')
	// The menu that opened Reposition finishes closing first.
	await page.waitForTimeout(250)
	// Saved, it stays, and is kept for the picture after a reload.
	await page.mouse.click(at.x, at.y, { button: 'right' })
	await page.getByTestId('desk-menu-reposition').click()
	await page.keyboard.press('Shift+ArrowDown')
	await page.getByTestId('desk-reposition-save').click()
	await expect(layer).toHaveCSS('background-position', '50% 60%')
	expect(await page.evaluate(() => localStorage.getItem('parasol:paper-focus'))).toContain('0.6')

	await page.mouse.click(at.x, at.y, { button: 'right' })
	await page.getByTestId('desk-menu-off').click()
	await expect(desk).toHaveCount(0)
	expect(errors).toEqual([])
})

test('The background picker’s View Options lay the pictures out as cards of a shape, or Masonry', async ({ page }) => {
	const { errors } = await start(page)
	await page.getByTestId('note-menu-button').click()
	await page.getByTestId('writing-paper').click()
	await page.getByTestId('paper-options').click()
	await page.getByTestId('writing-paper-desk').click()
	const p = page.getByTestId('desk-picker')
	await p.getByRole('tab', { name: 'Paintings' }).click()
	const tiles = p.locator('[data-testid="desk-picker-grid-tile"]')
	const shape = async (i: number) => {
		const b = (await tiles.nth(i).boundingBox({ timeout: 3000 }))!
		return Math.round((b.width / b.height) * 100) / 100
	}
	expect(await shape(0)).toBeCloseTo(4 / 3, 1)
	await p.getByTestId('desk-picker-views').click()
	await page.getByTestId('desk-picker-view-square').click()
	expect(await shape(0)).toBeCloseTo(1, 1)
	await p.getByTestId('desk-picker-views').click()
	await page.getByTestId('desk-picker-view-masonry').click()
	// Each painting at its own shape: they aren't all one.
	const shapes = await Promise.all([0, 1, 2, 3, 4, 5].map(shape))
	expect(new Set(shapes).size).toBeGreaterThan(1)
	await page.screenshot({ path: 'test-results/picker-masonry.png' })
	// Kept for the next time it opens.
	await page.keyboard.press('Escape')
	await expect(page.getByTestId('desk-dialog')).toHaveCount(0)
	await page.getByTestId('note-menu-button').click()
	await page.getByTestId('paper-options').click()
	await page.getByTestId('writing-paper-desk').click()
	await p.getByRole('tab', { name: 'Paintings' }).click()
	await expect.poll(async () => new Set(await Promise.all([0, 1, 2, 3, 4, 5].map(shape))).size).toBeGreaterThan(1)
	expect(errors).toEqual([])
})
