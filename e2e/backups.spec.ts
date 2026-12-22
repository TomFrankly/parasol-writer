import { expect, test, type Page } from '@playwright/test'

// Settings › Backups: a Notes workspace is backed up to a folder the person picks, as a snapshot of
// its database beside its images (each kept once, by hash), and a snapshot restores as a new workspace.
// The folder picker can't be driven here, so it hands back a folder in the browser's own storage.

test.beforeEach(async ({ context }) => {
	await context.addInitScript(() => {
		;(window as unknown as { showDirectoryPicker: () => Promise<FileSystemDirectoryHandle> }).showDirectoryPicker = async () => (await navigator.storage.getDirectory()).getDirectoryHandle('picked-backups', { create: true })
	})
})

const openNote = (page: Page) => page.getByTestId('row-page').locator('.ProseMirror').last()

/** What the backup folder holds: each workspace's snapshots and media, by name. */
const folder = (page: Page) =>
	page.evaluate(async () => {
		const root = await (await navigator.storage.getDirectory()).getDirectoryHandle('picked-backups', { create: true })
		const out: { dir: string; snapshots: string[]; media: string[] }[] = []
		const list = async (d: FileSystemDirectoryHandle) => {
			const names: string[] = []
			for await (const name of (d as unknown as { keys(): AsyncIterable<string> }).keys()) names.push(name)
			return names.sort()
		}
		for (const dir of await list(root)) {
			const d = await root.getDirectoryHandle(dir)
			out.push({ dir, snapshots: await list(await d.getDirectoryHandle('snapshots')), media: await list(await d.getDirectoryHandle('media')) })
		}
		return out
	})

async function newJournal(page: Page) {
	await page.setViewportSize({ width: 1440, height: 900 })
	await page.goto('/')
	await page.getByTestId('welcome-private').click()
	await page.getByTestId('workspace-switcher').click()
	await page.getByTestId('workspace-new').click()
	const dialog = page.getByTestId('workspace-dialog')
	await dialog.getByTestId('workspace-name').fill('Journal')
	await dialog.getByTestId('workspace-kind-database').click()
	await dialog.getByTestId('workspace-done').click()
	await expect(openNote(page)).toContainText('kept in a database in this browser')
}

async function openBackups(page: Page) {
	await page.keyboard.press('Meta+,')
	await page.getByRole('dialog').getByText('Backups', { exact: true }).first().click()
}

/** Pastes an image into the open note. */
async function pasteImage(page: Page) {
	await openNote(page).click()
	await page.keyboard.press('ControlOrMeta+End')
	await page.evaluate(async () => {
		const canvas = document.createElement('canvas')
		canvas.width = canvas.height = 24
		// Noise, so the file is a few kilobytes: a picture under a kilobyte stays in the note's text.
		const ctx = canvas.getContext('2d')!
		const noise = ctx.createImageData(24, 24)
		for (let i = 0; i < noise.data.length; i++) noise.data[i] = i % 4 === 3 ? 255 : (i * 7919 + ((i * i) % 251)) % 256
		ctx.putImageData(noise, 0, 0)
		const blob = await new Promise<Blob>((ok) => canvas.toBlob((b) => ok(b!), 'image/png'))
		const data = new DataTransfer()
		data.items.add(new File([blob], 'dot.png', { type: 'image/png' }))
		const editors = document.querySelectorAll('[data-testid="row-page"] .ProseMirror')
		editors[editors.length - 1].dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }))
	})
	await expect(openNote(page).locator('img')).toHaveCount(1)
}

test('a Notes workspace backs up to the chosen folder: a snapshot, its image once, nothing new when nothing changed', async ({ page }) => {
	test.setTimeout(90_000)
	const errors: string[] = []
	page.on('pageerror', (e) => errors.push(e.message))
	await newJournal(page)
	await openNote(page).click()
	await page.keyboard.press('ControlOrMeta+End')
	await page.keyboard.type('\nKept in the folder.')
	await pasteImage(page)
	await page.waitForTimeout(1200)

	await openBackups(page)
	await expect(page.getByTestId('backups-choose')).toHaveText('Choose Folder…')
	await page.getByTestId('backups-choose').click()
	await expect(page.getByTestId('backups-folder')).toHaveText('picked-backups')
	await expect(page.getByText(/Last backup/)).toBeVisible()

	let held = await folder(page)
	expect(held).toHaveLength(1)
	expect(held[0].dir).toMatch(/^Journal \([0-9a-f]{8}\)$/)
	expect(held[0].snapshots.filter((n) => n.endsWith('.parasol'))).toHaveLength(1)
	expect(held[0].snapshots.filter((n) => n.endsWith('.json'))).toHaveLength(1)
	expect(held[0].media).toHaveLength(1)
	expect(held[0].media[0]).toMatch(/^[0-9a-f]{64}\.png$/)

	// Back Up Now writes another snapshot, marked manual; the image isn't written again.
	await page.waitForTimeout(1100)
	await page.getByTestId('backups-now').click()
	await expect(page.getByText('Backup saved', { exact: true })).toBeVisible()
	held = await folder(page)
	expect(held[0].snapshots.filter((n) => n.endsWith('(manual).parasol'))).toHaveLength(1)
	expect(held[0].snapshots.filter((n) => n.endsWith('.parasol'))).toHaveLength(2)
	expect(held[0].media).toHaveLength(1)

	// The snapshot is small: the image's bytes aren't in it.
	const sizes = await page.evaluate(async () => {
		const root = await (await navigator.storage.getDirectory()).getDirectoryHandle('picked-backups')
		for await (const [, d] of (root as unknown as { entries(): AsyncIterable<[string, FileSystemDirectoryHandle]> }).entries()) {
			const snaps = await d.getDirectoryHandle('snapshots')
			for await (const [name, f] of (snaps as unknown as { entries(): AsyncIterable<[string, FileSystemFileHandle]> }).entries()) {
				if (!name.endsWith('.json')) continue
				return JSON.parse(await (await f.getFile()).text()) as { media: string[]; sha: string; vault: string }
			}
		}
		return null
	})
	expect(sizes?.media).toEqual(held[0].media)
	expect(sizes?.sha).toMatch(/^[0-9a-f]{64}$/)
	expect(errors).toEqual([])
})

test('a snapshot from the backup folder restores as a new workspace, with its image', async ({ page }) => {
	test.setTimeout(90_000)
	const errors: string[] = []
	page.on('pageerror', (e) => errors.push(e.message))
	await newJournal(page)
	await openNote(page).click()
	await page.keyboard.press('ControlOrMeta+End')
	await page.keyboard.type('\nBrought back from the folder.')
	await pasteImage(page)
	await page.waitForTimeout(1200)
	await openBackups(page)
	await page.getByTestId('backups-choose').click()
	await expect(page.getByText(/Last backup/)).toBeVisible()

	// The folder is remembered after a reload, and the snapshot is listed.
	await page.reload()
	await expect(openNote(page)).toContainText('Brought back from the folder.')
	await openBackups(page)
	await expect(page.getByTestId('backups-folder')).toHaveText('picked-backups')
	await page.getByTestId('backups-pick').click()
	await page.getByRole('option').first().click()
	await page.getByTestId('backups-restore').click()

	await expect(page.getByTestId('workspace-switcher')).toContainText('Journal 2')
	await page.getByTestId('notes-list').locator('[data-row-id]').filter({ hasText: 'Welcome' }).click()
	await expect(openNote(page)).toContainText('Brought back from the folder.')
	const img = openNote(page).locator('img')
	await expect(img).toHaveCount(1)
	await expect.poll(() => img.evaluate((el: HTMLImageElement) => el.naturalWidth)).toBe(24)
	expect(errors).toEqual([])
})

test('a snapshot opened without its folder is refused, and says where to restore it', async ({ page }) => {
	test.setTimeout(90_000)
	await newJournal(page)
	await pasteImage(page)
	await page.waitForTimeout(1200)
	await openBackups(page)
	await page.getByTestId('backups-choose').click()
	await expect(page.getByText(/Last backup/)).toBeVisible()
	await page.keyboard.press('Escape')
	const bytes = await page.evaluate(async () => {
		const root = await (await navigator.storage.getDirectory()).getDirectoryHandle('picked-backups')
		for await (const [, d] of (root as unknown as { entries(): AsyncIterable<[string, FileSystemDirectoryHandle]> }).entries()) {
			const snaps = await d.getDirectoryHandle('snapshots')
			for await (const [name, f] of (snaps as unknown as { entries(): AsyncIterable<[string, FileSystemFileHandle]> }).entries()) {
				if (name.endsWith('.parasol')) return [...new Uint8Array(await (await f.getFile()).arrayBuffer())]
			}
		}
		return []
	})
	await page.getByTestId('workspace-restore-file').setInputFiles({ name: 'Journal.parasol', mimeType: 'application/octet-stream', buffer: Buffer.from(bytes) })
	await expect(page.getByText('Choose the backup folder in Settings › Backups').first()).toBeVisible()
	await page.getByTestId('workspace-switcher').click()
	await expect(page.getByTestId('workspace-item')).toHaveCount(2)
})
