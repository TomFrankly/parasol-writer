import { readFileSync, writeFileSync } from 'node:fs'
import { expect, test, type Page } from '@playwright/test'

// The production build (vite preview), with its service worker.

async function start(page: Page) {
	const errors: string[] = []
	page.on('pageerror', (e) => errors.push(e.message))
	await page.goto('/')
	await page.getByTestId('welcome-private').click()
	await expect(page.locator('[data-testid="page"] .ProseMirror')).toBeVisible()
	return errors
}
/** Waits until the service worker has installed and controls the page. */
async function controlled(page: Page) {
	await page.evaluate(() => navigator.serviceWorker.ready)
	await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true)
}

test('the manifest names the app, its icons and the files it opens', async ({ page }) => {
	await page.goto('/')
	const href = await page.locator('link[rel="manifest"]').getAttribute('href')
	const manifest = await (await page.request.get(href!)).json()
	expect(manifest.name).toBe('Parasol Writer')
	expect(manifest.display).toBe('standalone')
	expect(manifest.icons.map((i: { sizes: string }) => i.sizes)).toEqual(expect.arrayContaining(['192x192', '512x512']))
	expect(manifest.file_handlers[0].accept['text/markdown']).toEqual(['.md', '.markdown'])
})

test('once opened, the app opens with no network', async ({ page, context }) => {
	const errors = await start(page)
	await controlled(page)
	await context.setOffline(true)
	await page.reload()
	await expect(page.locator('[data-testid="page"] .ProseMirror')).toContainText('Your notes are plain Markdown files')
	await context.setOffline(false)
	expect(errors).toEqual([])
})

test('a new version waits, then Reload switches to it', async ({ page }) => {
	await start(page)
	await controlled(page)
	// A new build: the same worker with another version, as a deploy would make.
	const file = 'dist-e2e/sw.js'
	const original = readFileSync(file, 'utf8')
	const version = /"version":"([0-9a-f]+)"/.exec(original)![1]
	writeFileSync(file, original.replace(`"version":"${version}"`, `"version":"${version}-next"`))
	try {
		await page.evaluate(() => navigator.serviceWorker.getRegistration().then((r) => r!.update()))
		await expect(page.getByText('A new version is ready', { exact: true })).toBeVisible({ timeout: 10_000 })
		await Promise.all([page.waitForEvent('load'), page.getByRole('button', { name: 'Reload' }).click()])
		await expect.poll(() => page.evaluate(() => caches.keys().then((k) => k.filter((n) => !n.endsWith(':used')))), { timeout: 10_000 }).toEqual([expect.stringMatching(/-next$/)])
		await expect(page.locator('[data-testid="page"] .ProseMirror')).toBeVisible()
	} finally {
		writeFileSync(file, original)
	}
})

test('what Writer’s own older service worker saved goes once this one runs the app', async ({ page }) => {
	await start(page)
	await controlled(page)
	await page.evaluate(async () => {
		await (await caches.open('parasol-writer-0123456789ab')).put('/', new Response('old'))
		await (await caches.open('parasol-writer-dictionaries')).put('/dictionaries/en_US/en_US-large.aff', new Response('old'))
	})
	await page.reload()
	// The dictionary that was used is saved again before the old copy goes.
	await expect.poll(() => page.evaluate(() => caches.keys().then((k) => k.map((n) => n.replace(/:[0-9a-f]+$/, ':version')).sort())), { timeout: 10_000 }).toEqual(['parasol-offline:/:used', 'parasol-offline:/:version'])
})

test('the Install App button shows when the browser offers it', async ({ page }) => {
	await start(page)
	await expect(page.getByTestId('install')).toHaveCount(0)
	await page.evaluate(() => {
		const e = Object.assign(new Event('beforeinstallprompt', { cancelable: true }), {
			prompt: async (): Promise<void> => void ((window as unknown as { prompted: boolean }).prompted = true),
			userChoice: Promise.resolve({ outcome: 'accepted' }),
		})
		dispatchEvent(e)
	})
	await page.getByTestId('install').click()
	await expect(page.getByTestId('install')).toHaveCount(0)
	expect(await page.evaluate(() => (window as unknown as { prompted: boolean }).prompted)).toBe(true)
})

test('a note opened from Finder shows when it’s in an open folder, and says why when it isn’t', async ({ page }) => {
	// launchQueue, as Chrome gives an installed app that a file was opened with.
	await page.addInitScript(() => {
		const w = window as unknown as { launch: (files: unknown[]) => void }
		let consumer: ((p: { files: unknown[] }) => void) | null = null
		const waiting: unknown[][] = []
		// Chrome has its own launchQueue, which assigning wouldn't replace.
		Object.defineProperty(window, 'launchQueue', {
			configurable: true,
			value: { setConsumer: (c: typeof consumer) => ((consumer = c), waiting.splice(0).forEach((files) => c!({ files }))) },
		})
		w.launch = (files) => (consumer ? consumer({ files }) : waiting.push(files))
	})
	await start(page)
	await page.evaluate(async () => {
		const opfs = await navigator.storage.getDirectory()
		const notes = await opfs.getDirectoryHandle('Notes')
		const w = await (await notes.getFileHandle('Trip.md', { create: true })).createWritable()
		await w.write('Pack the tent.\n')
		await w.close()
		const outside = await opfs.getFileHandle('Elsewhere.md', { create: true })
		;(window as unknown as { launch: (f: unknown[]) => void }).launch([await notes.getFileHandle('Trip.md'), outside])
	})
	await expect(page.locator('[data-testid="page"] .ProseMirror')).toContainText('Pack the tent.')
	await expect(page.getByText('“Elsewhere.md” isn’t in a folder you’ve opened')).toBeVisible()
})

test('installing caches the app and its later chunks, not the share images in brand/', async ({ page }) => {
	await page.goto('/')
	const sw = await (await page.request.get('/sw.js')).text()
	const saved: { files: Record<string, string>; onUse: Record<string, string> } = JSON.parse(/\((\{"version".*\})\)\s*$/.exec(sw)![1])
	const files = Object.keys(saved.files)
	expect(files.filter((f) => f.startsWith('brand/'))).toEqual([])
	expect(files.some((f) => f.startsWith('dictionaries/'))).toBe(false)
	expect(Object.keys(saved.onUse).filter((f) => f.endsWith('.dic')).length).toBe(4)
	// Settings, the Teleprompter, Gallery and Table load later, but open offline too.
	for (const chunk of ['Settings', 'teleprompter', 'NotesGallery', 'NotesTable']) expect(files.some((f) => f.startsWith(`assets/${chunk}-`) && f.endsWith('.js'))).toBe(true)
	// The share images are still there for link previews, just not cached.
	expect((await page.request.get('/brand/og.png')).ok()).toBe(true)
})

test('Settings opens offline, from its cached chunk', async ({ page, context }) => {
	const errors = await start(page)
	await controlled(page)
	await context.setOffline(true)
	await page.reload()
	await expect(page.locator('[data-testid="page"] .ProseMirror')).toBeVisible()
	await page.keyboard.press('ControlOrMeta+,')
	await expect(page.locator('.parasol-settings-list')).toBeVisible()
	await context.setOffline(false)
	expect(errors).toEqual([])
})

test('with no network: a note saves and is there after a reload, and Gallery and Table open', async ({ page, context }) => {
	const errors = await start(page)
	await controlled(page)
	await context.setOffline(true)
	await page.reload()
	const editor = page.locator('[data-testid="page"] .ProseMirror')
	await expect(editor).toBeVisible()
	await editor.click()
	await page.keyboard.press('ControlOrMeta+End')
	await page.keyboard.type(' Written with no network.')
	// Past the save's wait, then a reload, still offline: the words came from the file.
	await page.waitForTimeout(1500)
	await page.reload()
	await expect(page.locator('[data-testid="page"] .ProseMirror')).toContainText('Written with no network.')
	for (const [name, id] of [['Gallery', 'notes-gallery'], ['Table', 'notes-table']] as const) {
		await page.getByTestId('view-options').click()
		await expect(page.getByTestId('view-options-panel')).toBeVisible()
		await page.waitForTimeout(300) // past its opening motion
		await page.getByTestId('view-layout').getByRole('radio', { name }).click()
		await page.keyboard.press('Escape')
		await expect(page.getByTestId(id)).toBeVisible()
	}
	await context.setOffline(false)
	expect(errors).toEqual([])
})
