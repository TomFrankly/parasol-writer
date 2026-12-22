import { expect, test, type Page } from '@playwright/test'
import { zip } from '../src/lib/export/zip'

// Phones and private windows: where notes are kept, Import and Export, touch, and the iPhone's
// install hint. Touch tests use a touch screen (hasTouch) at a tablet's width, and drive it with
// real touch events (CDP), since Playwright's touchscreen only taps.

const SHOTS = process.env.MOBFIX_SHOTS
const shot = (page: Page, name: string) => (SHOTS ? page.screenshot({ path: `${SHOTS}/mobfix-${name}.png` }) : Promise.resolve())

async function start(page: Page) {
	const errors: string[] = []
	page.on('pageerror', (e) => errors.push(e.message))
	await page.goto('/')
	await page.getByTestId('welcome-private').click()
	await expect(page.getByTestId('note').first()).toBeVisible()
	return errors
}
async function newFolder(page: Page, name: string) {
	await page.getByTestId('root-folder').click()
	await page.keyboard.press('Meta+Alt+Shift+N')
	const box = page.getByRole('textbox', { name: 'Folder name' })
	await box.fill(name)
	await box.press('Enter')
	await expect(page.getByTestId('folder').filter({ hasText: name })).toBeVisible()
	await page.getByTestId('root-folder').click()
}
async function openGeneral(page: Page) {
	await page.keyboard.press('ControlOrMeta+,')
	await page.locator('.parasol-settings-list').getByText('General', { exact: true }).click()
}

test.describe('a private window', () => {
	test.beforeEach(async ({ page }) => {
		// As Safari and Firefox do in a private window: the browser's file storage refuses.
		await page.addInitScript(() => {
			navigator.storage.getDirectory = () => Promise.reject(new DOMException('The operation failed for an unknown transient reason', 'UnknownError'))
		})
	})

	test('says notes can’t be kept, and offers Try Without Saving', async ({ page }) => {
		const errors: string[] = []
		page.on('pageerror', (e) => errors.push(e.message))
		await page.goto('/')
		await expect(page.getByTestId('welcome-private-window')).toContainText('can’t keep notes in a private window')
		await expect(page.getByTestId('welcome-private')).toHaveCount(0)
		await shot(page, 'private-window')
		await page.getByTestId('welcome-session').click()
		await expect(page.getByTestId('note')).toContainText(['Welcome'])
		await expect(page.getByText('These notes aren’t saved', { exact: true })).toBeVisible()
		// A note made here works as anywhere else, until the tab closes.
		await page.getByTestId('new-note').click()
		await expect(page.getByTestId('note')).toHaveCount(2)
		await shot(page, 'temporary-notes')
		await openGeneral(page)
		await expect(page.getByTestId('settings-storage-temporary')).toHaveText('Not saved')
		expect(errors).toEqual([])
	})
})

test('Keep Notes in This Browser asks the browser to keep them, and Settings says so', async ({ page }) => {
	await page.addInitScript(() => {
		const w = window as Window & { persistAsked?: number; persistGranted?: boolean }
		w.persistAsked = 0
		navigator.storage.persist = async () => {
			w.persistAsked!++
			w.persistGranted = true
			return true
		}
		navigator.storage.persisted = async () => !!w.persistGranted
	})
	const errors = await start(page)
	expect(await page.evaluate(() => (window as Window & { persistAsked?: number }).persistAsked)).toBe(1)
	await openGeneral(page)
	await expect(page.getByTestId('settings-storage')).toHaveText('Kept')
	await expect(page.getByRole('dialog')).toContainText('Kept on this device')
	await shot(page, 'settings-storage')
	expect(errors).toEqual([])
})

test('a browser that may clear them says so, with Keep to ask again', async ({ page }) => {
	await page.addInitScript(() => {
		navigator.storage.persist = async () => false
		navigator.storage.persisted = async () => false
	})
	await start(page)
	await openGeneral(page)
	await expect(page.getByTestId('settings-storage')).toHaveCount(0)
	await expect(page.getByRole('dialog')).toContainText('Not kept yet: the browser may clear these if space runs low')
	await expect(page.getByTestId('settings-storage-keep')).toBeVisible()
})

test('Import brings in Markdown files and a zip, folders and all', async ({ page }) => {
	const errors = await start(page)
	await newFolder(page, 'Trips')
	// A .md file into a folder, from the folder's menu.
	await page.getByTestId('folder').filter({ hasText: 'Trips' }).click({ button: 'right' })
	await expect(page.getByTestId('folder-menu-import')).toBeVisible()
	await shot(page, 'folder-menu')
	let chooser = page.waitForEvent('filechooser')
	await page.getByTestId('folder-menu-import').click()
	await (await chooser).setFiles([{ name: 'Lisbon.md', mimeType: 'text/markdown', buffer: Buffer.from('# Lisbon\n\nTrams.') }])
	await expect(page.getByText('Imported 1 note into Trips', { exact: true })).toBeVisible()
	await expect(page.getByTestId('note')).toContainText(['Lisbon'])
	await shot(page, 'import-md')

	// A zip (an Export, say) into the opened folder, from Settings: its folder comes along.
	const blob = zip([
		{ path: 'Recipes/Soup.md', data: '# Soup' },
		{ path: 'Ideas.md', data: '# Ideas' },
		{ path: '__MACOSX/._Ideas.md', data: 'x' },
	])
	await page.getByTestId('root-folder').click()
	await openGeneral(page)
	chooser = page.waitForEvent('filechooser')
	await page.getByTestId('settings-import').click()
	await (await chooser).setFiles([{ name: 'Notes.zip', mimeType: 'application/zip', buffer: Buffer.from(await blob.arrayBuffer()) }])
	await expect(page.getByText(/Imported 2 notes into/).first()).toBeVisible()
	await page.keyboard.press('Escape')
	await expect(page.getByTestId('folder').filter({ hasText: 'Recipes' })).toBeVisible()
	await expect(page.getByTestId('note')).toContainText(['Ideas'])
	expect(errors).toEqual([])
})

test('Export downloads the note as Markdown and everything as a zip', async ({ page }) => {
	const errors = await start(page)
	await page.getByTestId('note').first().click()
	await openGeneral(page)
	let download = page.waitForEvent('download')
	await page.getByTestId('settings-export').click()
	expect((await download).suggestedFilename()).toBe('Welcome.md')
	download = page.waitForEvent('download')
	await page.getByTestId('settings-export-all').click()
	expect((await download).suggestedFilename()).toMatch(/\.zip$/)
	await page.keyboard.press('Escape')
	// A folder on its own, from its menu.
	await newFolder(page, 'Drafts')
	await page.getByTestId('folder').filter({ hasText: 'Drafts' }).click({ button: 'right' })
	download = page.waitForEvent('download')
	await page.getByTestId('folder-menu-export').click()
	expect((await download).suggestedFilename()).toBe('Drafts.zip')
	expect(errors).toEqual([])
})

test.describe('on a touch screen', () => {
	test.use({ hasTouch: true, viewport: { width: 1024, height: 768 } })
	test.beforeEach(async ({ page }) => {
		// A phone's pointer, so Export shares rather than downloads where the browser can.
		await page.addInitScript(() => {
			const real = window.matchMedia.bind(window)
			window.matchMedia = (q: string) => (q === '(pointer: coarse)' ? ({ matches: true, media: q, addEventListener() {}, removeEventListener() {} } as unknown as MediaQueryList) : real(q))
			const w = window as Window & { shared?: string[] }
			navigator.canShare = (d?: ShareData) => !!d?.files?.length
			navigator.share = async (d?: ShareData) => {
				w.shared = (d?.files ?? []).map((f) => f.name)
			}
		})
	})

	/** Holds a finger on `at` for `ms`, then moves it along `path` and lifts it. */
	async function hold(page: Page, at: { x: number; y: number }, ms: number, path: { x: number; y: number }[] = []) {
		const cdp = await page.context().newCDPSession(page)
		const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', p?: { x: number; y: number }) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: p ? [{ x: p.x, y: p.y }] : [] })
		await touch('touchStart', at)
		await page.waitForTimeout(ms)
		for (const p of path) {
			await touch('touchMove', p)
			await page.waitForTimeout(16)
		}
		await touch('touchEnd')
	}
	const middle = async (page: Page, sel: ReturnType<Page['getByTestId']>) => {
		const b = (await sel.boundingBox())!
		return { x: b.x + b.width / 2, y: b.y + b.height / 2 }
	}

	test('Export shares the note’s file', async ({ page }) => {
		await start(page)
		await page.getByTestId('note').first().click()
		await openGeneral(page)
		await page.getByTestId('settings-export').click()
		await expect.poll(() => page.evaluate(() => (window as Window & { shared?: string[] }).shared)).toEqual(['Welcome.md'])
	})

	test('a long press opens the note’s menu, and Move to moves it', async ({ page }) => {
		const errors = await start(page)
		await newFolder(page, 'Archive')
		await hold(page, await middle(page, page.getByTestId('note').first()), 800)
		await expect(page.getByTestId('note-menu')).toBeVisible()
		await page.getByTestId('note-menu').getByText('Move to', { exact: true }).click()
		await page.getByRole('menuitem', { name: 'Archive' }).click()
		await expect(page.getByTestId('note')).toHaveCount(0)
		await page.getByTestId('folder').filter({ hasText: 'Archive' }).click()
		await expect(page.getByTestId('note')).toContainText(['Welcome'])
		expect(errors).toEqual([])
	})

	test('a held note drags onto a folder in the sidebar', async ({ page }) => {
		const errors = await start(page)
		await newFolder(page, 'Archive')
		const from = await middle(page, page.getByTestId('note').first())
		const to = await middle(page, page.getByTestId('folder').filter({ hasText: 'Archive' }))
		const steps = Array.from({ length: 12 }, (_, i) => ({ x: from.x + ((to.x - from.x) * (i + 1)) / 12, y: from.y + ((to.y - from.y) * (i + 1)) / 12 }))
		await hold(page, from, 700, steps)
		await expect(page.getByTestId('note')).toHaveCount(0)
		// The long press's menu went once the note moved.
		await expect(page.getByTestId('note-menu')).toHaveCount(0)
		await page.getByTestId('folder').filter({ hasText: 'Archive' }).click()
		await expect(page.getByTestId('note')).toContainText(['Welcome'])
		expect(errors).toEqual([])
	})

	test('a held note reorders the list (Manual)', async ({ page }) => {
		const errors = await start(page)
		for (let i = 0; i < 2; i++) {
			await page.getByTestId('new-note').click()
			await page.waitForTimeout(400)
		}
		const titles = () => page.getByTestId('note').locator('.parasol-list-item-title').allInnerTexts()
		await expect.poll(titles).toEqual(['Untitled 2', 'Untitled', 'Welcome'])
		const from = await middle(page, page.getByTestId('note').filter({ hasText: 'Welcome' }))
		const top = (await page.getByTestId('note').first().boundingBox())!
		const to = { x: from.x, y: top.y + 4 }
		await hold(page, from, 700, Array.from({ length: 10 }, (_, i) => ({ x: from.x, y: from.y + ((to.y - from.y) * (i + 1)) / 10 })))
		// The folder is sorted (newest first): asked first, then put there.
		await page.getByTestId('unsort-confirm-go').click()
		await expect.poll(titles).toEqual(['Welcome', 'Untitled 2', 'Untitled'])
		expect(errors).toEqual([])
	})

	test('a held folder drags into another in the sidebar', async ({ page }) => {
		const errors = await start(page)
		await newFolder(page, 'A')
		await newFolder(page, 'B')
		const from = await middle(page, page.getByTestId('folder').filter({ hasText: 'B' }))
		const to = await middle(page, page.getByTestId('folder').filter({ hasText: 'A' }))
		await hold(page, from, 700, Array.from({ length: 8 }, (_, i) => ({ x: from.x, y: from.y + ((to.y - from.y) * (i + 1)) / 8 })))
		await expect(page.locator('[data-tree-node$=":A/B"]')).toBeVisible()
		await expect(page.getByTestId('folder-menu')).toHaveCount(0)
		expect(errors).toEqual([])
	})

	test('a quick swipe over a note doesn’t drag it', async ({ page }) => {
		await start(page)
		await newFolder(page, 'Archive')
		const from = await middle(page, page.getByTestId('note').first())
		const to = await middle(page, page.getByTestId('folder').filter({ hasText: 'Archive' }))
		await hold(page, from, 0, [{ x: from.x, y: from.y + 30 }, to])
		await expect(page.getByTestId('note')).toHaveCount(1)
	})
})

test.describe('Safari on an iPhone', () => {
	test.use({ userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1' })

	test('shows how to add it to the Home Screen once, and not again once closed', async ({ page }) => {
		await start(page)
		const hint = page.getByText('Install Parasol Writer', { exact: true })
		await expect(hint).toBeVisible({ timeout: 5000 })
		const toast = page.locator('.parasol-toast').filter({ hasText: 'Install Parasol Writer' })
		await expect(toast.locator('.parasol-toast-description')).toContainText('Tap Share, then Add to Home Screen')
		await shot(page, 'install-hint')
		await toast.locator('[data-toast-close]').click()
		await expect(hint).toHaveCount(0)
		await page.reload()
		await expect(page.getByTestId('note').first()).toBeVisible()
		await page.waitForTimeout(2500)
		await expect(hint).toHaveCount(0)
	})
})

test('a desktop browser shows no install hint', async ({ page }) => {
	await start(page)
	await page.waitForTimeout(2500)
	await expect(page.getByText('Install Parasol Writer', { exact: true })).toHaveCount(0)
})
