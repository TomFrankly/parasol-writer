import { expect, test, type Page } from '@playwright/test'

async function start(page: Page) {
	const errors: string[] = []
	page.on('pageerror', (e) => errors.push(e.message))
	await page.setViewportSize({ width: 1440, height: 900 })
	await page.goto('/')
	await page.getByTestId('welcome-private').click()
	const ed = page.locator('[data-testid="page"] .ProseMirror')
	await expect(ed).toBeVisible()
	return { errors, ed }
}
const toasts = (page: Page) => page.locator('[data-sonner-toast]')
/** The private folder's files (OPFS), as paths. */
const files = (page: Page) =>
	page.evaluate(async () => {
		const out: string[] = []
		const walk = async (d: FileSystemDirectoryHandle, p: string) => {
			for await (const [n, h] of (d as unknown as { entries(): AsyncIterable<[string, FileSystemHandle]> }).entries()) {
				out.push(p + n)
				if (h.kind === 'directory') await walk(h as FileSystemDirectoryHandle, p + n + '/')
			}
		}
		await walk(await navigator.storage.getDirectory(), '')
		return out
	})
const welcome = (page: Page) =>
	page.evaluate(async () => {
		const d = await (await navigator.storage.getDirectory()).getDirectoryHandle('Notes')
		return (await (await d.getFileHandle('Welcome.md')).getFile()).text()
	})
async function insertSamples(page: Page, ed: ReturnType<Page['locator']>) {
	await ed.getByText('Delete this note').click()
	await page.keyboard.press('End')
	await page.getByTestId('dev-menu').click()
	await page.getByTestId('dev.samples').click()
	await expect(ed.getByText('Rich text', { exact: true })).toBeVisible()
}

test('tags are set from the notes list, as one undo step', async ({ page }) => {
	const { errors } = await start(page)
	// The Tags placeholder shows with Preview at None and Empty Properties on (View Options).
	await page.getByTestId('view-options').click()
	await page.getByTestId('view-preview').click()
	await page.getByRole('option', { name: 'None' }).click()
	await page.getByTestId('view-empty').click()
	await page.keyboard.press('Escape')
	await page.getByTestId('new-note').click()
	const row = page.getByTestId('note').first()
	await row.getByTestId('tags-placeholder').click()
	await expect(page.getByTestId('tags-picker')).toBeVisible()
	await page.keyboard.type('ideas')
	await page.keyboard.press('Enter')
	await page.keyboard.press('Escape')
	await expect(row).toContainText('ideas')
	await page.keyboard.press('ControlOrMeta+z')
	await expect(row.getByTestId('tags-placeholder')).toBeVisible()
	await expect(toasts(page).filter({ hasText: 'Couldn’t' })).toHaveCount(0)
	expect(errors).toEqual([])
})

test('a tag gets an icon from its menu', async ({ page }) => {
	const { errors } = await start(page)
	await page.getByTestId('tag').first().click({ button: 'right' })
	await page.getByTestId('tag-menu-icon').click()
	const picker = page.getByRole('dialog', { name: 'Change the tag icon' })
	await expect(picker).toBeVisible()
	await picker.locator('[role="option"], [role="gridcell"] button').nth(3).click()
	await expect(page.getByTestId('tag').first().locator('[data-icon-type="icon"]')).toBeVisible()
	expect(errors).toEqual([])
})

test('a pasted picture is saved to attachments, also one pasted as data', async ({ page }) => {
	const { errors, ed } = await start(page)
	await ed.getByText('Delete this note').click()
	await page.keyboard.press('End')
	await page.keyboard.press('Enter')
	await page.evaluate(async () => {
		const c = new OffscreenCanvas(40, 30)
		const g = c.getContext('2d')!
		g.fillStyle = 'red'
		g.fillRect(0, 0, 40, 30)
		const blob = await c.convertToBlob({ type: 'image/png' })
		const url: string = await new Promise((r) => {
			const f = new FileReader()
			f.onload = () => r(String(f.result))
			f.readAsDataURL(blob)
		})
		const pm = document.querySelector('[data-testid="page"] .ProseMirror')!
		const file = new DataTransfer()
		file.items.add(new File([blob], 'image.png', { type: 'image/png' }))
		pm.dispatchEvent(new ClipboardEvent('paste', { clipboardData: file, bubbles: true, cancelable: true }))
		const md = new DataTransfer()
		md.setData('text/plain', `Before\n\n![shot](${url})\n\nAfter`)
		pm.dispatchEvent(new ClipboardEvent('paste', { clipboardData: md, bubbles: true, cancelable: true }))
	})
	await expect.poll(async () => (await files(page)).filter((f) => f.startsWith('Notes/attachments/')).length).toBe(2)
	await expect.poll(() => welcome(page)).toMatch(/!\[shot\]\(attachments\/image-[\d-]+(-2)?\.png\)/)
	expect(await welcome(page)).not.toContain('data:image')
	await expect(ed.locator('img').first()).toBeVisible()
	expect(errors).toEqual([])
})

test('numbers past 9 stay on one line', async ({ page }) => {
	const { errors, ed } = await start(page)
	await insertSamples(page, ed)
	const ten = ed.locator('.flat-list-item[data-kind="ordered"]', { hasText: /^Ten$/ })
	const one = ed.locator('.flat-list-item[data-kind="ordered"]', { hasText: /^One$/ })
	const markerHeight = (l: ReturnType<Page['locator']>) => l.evaluate((el) => parseFloat(getComputedStyle(el, '::after').height))
	expect(await markerHeight(ten)).toBeCloseTo(await markerHeight(one), 0)
	expect(errors).toEqual([])
})

test('a table row drags to a new place', async ({ page }) => {
	const { errors, ed } = await start(page)
	await insertSamples(page, ed)
	const cell = ed.locator('td', { hasText: 'Landing page' })
	await cell.scrollIntoViewIfNeeded()
	await cell.hover()
	const grip = page.locator('.pm-table-grip-row').first()
	await expect(grip).toBeVisible()
	const b = (await grip.boundingBox())!
	await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2)
	await page.mouse.down()
	await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2 + 20, { steps: 4 })
	await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2 + 90, { steps: 8 })
	await page.mouse.up()
	await expect(ed.locator('tr').last()).toContainText('Landing page')
	expect(errors).toEqual([])
})

test('Markup Mode turns on from the Dev menu', async ({ page }) => {
	const { errors } = await start(page)
	await page.getByTestId('dev-menu').click()
	await expect(page.getByTestId('dev.markup')).toHaveText('Markup Mode')
	await page.getByTestId('dev.markup').click()
	await page.getByTestId('dev-menu').click()
	await expect(page.getByTestId('dev.markup')).toHaveText('Turn Off Markup Mode')
	expect(errors).toEqual([])
})

test('the side pane comes back after it is closed', async ({ page }) => {
	const { errors } = await start(page)
	const dock = page.locator("[data-parasol-dock][data-side='end']")
	await page.getByTestId('side-close').click()
	await expect(dock).not.toHaveAttribute('data-open')
	await page.getByTestId('side-toggle').click()
	await expect(dock).toHaveAttribute('data-open')
	expect(errors).toEqual([])
})

test('the tags picker says what to do when there are no tags yet', async ({ page }) => {
	await page.setViewportSize({ width: 1400, height: 800 })
	await page.goto('/')
	await page.getByTestId('welcome-private').click()
	const ed = page.locator('[data-testid="page"] .ProseMirror')
	await ed.click()
	await page.keyboard.press('ControlOrMeta+a'); await page.keyboard.press('ControlOrMeta+a'); await page.keyboard.press('Backspace')
	await page.keyboard.type('Hello')
	await page.waitForTimeout(800)
	await page.getByTestId('side-tabs').getByRole('tab', { name: 'Info' }).click()
	// The Welcome note's own tag comes off first, so there are none.
	await page.getByTestId('note-info-tags').getByRole('button').first().click()
	await page.getByRole('option', { name: 'welcome' }).last().click()
	await page.keyboard.press('Escape')
	await expect(page.getByTestId('note-info-tags')).not.toContainText('welcome')
	await page.getByTestId('note-info-tags').getByRole('button').first().click()
	await expect(page.getByTestId('tag-picker-hint')).toBeVisible()
})
