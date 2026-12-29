import { expect, test, type Page } from '@playwright/test'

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
