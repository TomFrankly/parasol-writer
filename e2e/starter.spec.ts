import { expect, test, type Page } from '@playwright/test'

// What a new workspace starts with (src/lib/starter): Welcome and Block Examples, in each type.
test.use({ storageState: { cookies: [], origins: [] } })

async function make(page: Page, kind: 'markdown' | 'database' | 'blocks') {
	const errors: string[] = []
	page.on('pageerror', (e) => errors.push(e.message))
	// No test loads YouTube.
	await page.route(/youtube|ytimg/, (r) => r.fulfill({ contentType: 'text/html', body: '' }))
	await page.goto('/')
	await page.getByTestId(`workspace-kind-${kind}`).click()
	await page.getByTestId(kind === 'markdown' ? 'welcome-private' : 'welcome-create').click()
	const text = page.locator('.ProseMirror').last()
	// It opens on Welcome, which warns.
	await expect(text).toContainText('This is a demo', { timeout: 15_000 })
	return { errors, text }
}

for (const kind of ['markdown', 'database', 'blocks'] as const)
	test(`${kind}: opens on Welcome, whose link opens Block Examples with its image, video and audio, and both are there after a reload`, async ({ page }) => {
		const { errors, text } = await make(page, kind)
		await text.locator('[data-mention]').filter({ hasText: 'Block Examples' }).click()
		await expect(text).toContainText('one of every block')
		const shown = async () => {
			await expect(text.locator('table')).toHaveCount(1)
			await expect(text.locator('iframe[src*="31Rp5LemYeA"]')).toHaveCount(1)
			const image = text.locator('img').first()
			await image.scrollIntoViewIfNeeded()
			await expect.poll(() => image.evaluate((i: HTMLImageElement) => i.naturalWidth)).toBe(1400)
			await expect.poll(() => text.getByTestId('audio-embed').locator('audio').evaluate((a: HTMLAudioElement) => Math.round(a.duration))).toBeGreaterThan(5)
		}
		await shown()
		// Its headings are listed, and its words counted, with audio in it.
		if (kind !== 'blocks') await expect(page.getByTestId('headings')).toContainText('Footnotes')
		await page.waitForTimeout(1500)
		await page.reload()
		await expect(text).toContainText('one of every block')
		await shown()
		expect(errors).toEqual([])
	})

test('GitHub is in the sidebar under Theme, and opens the source in a new tab', async ({ page }) => {
	await make(page, 'database')
	const link = page.getByTestId('github')
	await expect(link).toHaveAttribute('href', 'https://github.com/TomFrankly/parasol-writer')
	await expect(link).toHaveAttribute('target', '_blank')
	await expect(link.locator('svg')).toHaveCount(2)
})

test.describe('a folder you pick', () => {
	const files = (page: Page) =>
		page.evaluate(async () => {
			const names: string[] = []
			for await (const name of (await (await navigator.storage.getDirectory()).getDirectoryHandle('picked', { create: true }) as unknown as { keys(): AsyncIterable<string> }).keys()) if (!name.startsWith('.')) names.push(name)
			return names.sort()
		})
	async function pick(page: Page, has: string | null) {
		await page.addInitScript((has) => {
			;(window as unknown as { showDirectoryPicker: () => Promise<FileSystemDirectoryHandle> }).showDirectoryPicker = async () => {
				const dir = await (await navigator.storage.getDirectory()).getDirectoryHandle('picked', { create: true })
				if (has) await dir.getFileHandle(has, { create: true })
				return dir
			}
		}, has)
		await page.goto('/')
		await page.getByTestId('workspace-kind-markdown').click()
		await page.getByTestId('welcome-open-folder').click()
	}
	test('gets the first notes when it’s empty, with no warning', async ({ page }) => {
		await pick(page, null)
		const text = page.locator('.ProseMirror').last()
		await expect(text).toContainText('in the folder you picked')
		await expect(text).not.toContainText('demo')
		expect(await files(page)).toEqual(['Block Examples.md', 'Welcome.md', 'attachments'])
	})
	for (const has of ['mine.md', 'photo.jpg'])
		test(`is left as it is with ${has} in it`, async ({ page }) => {
			await pick(page, has)
			await expect(page.getByTestId('welcome-open-folder')).toHaveCount(0)
			await page.waitForTimeout(1000)
			expect(await files(page)).toEqual([has])
		})
})
