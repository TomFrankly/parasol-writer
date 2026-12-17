import { expect, test, type Page } from '@playwright/test'

// Code Files (src/plugins/code): a code file in the folder opens in an editor with its language's
// colors and saves as you type, keeping its line endings; a file that isn't UTF-8 text shows as any
// other file does.

async function start(page: Page) {
	const errors: string[] = []
	page.on('pageerror', (e) => errors.push(e.message))
	await page.goto('/')
	await page.getByTestId('welcome-private').click()
	await expect(page.locator('[data-testid="page"] .ProseMirror')).toBeVisible()
	return errors
}

/** Puts files (text, or bytes as numbers) in the private folder and has the app read the disk again. */
async function put(page: Page, files: Record<string, string | number[]>) {
	await page.evaluate(async (files) => {
		const root = await (await navigator.storage.getDirectory()).getDirectoryHandle('Notes')
		for (const [name, body] of Object.entries(files)) {
			const w = await (await root.getFileHandle(name, { create: true })).createWritable()
			await w.write(typeof body === 'string' ? body : new Uint8Array(body))
			await w.close()
		}
		window.dispatchEvent(new Event('focus'))
	}, files)
}
const disk = (page: Page, name: string) =>
	page.evaluate(async (name) => {
		const root = await (await navigator.storage.getDirectory()).getDirectoryHandle('Notes')
		return (await (await root.getFileHandle(name)).getFile()).text()
	}, name)

const open = (page: Page, name: string) => page.getByTestId('attachment').filter({ hasText: name }).click()

test('a TypeScript file opens highlighted, saves as you type and keeps its CRLF line endings', async ({ page }) => {
	const errors = await start(page)
	await put(page, { 'app.ts': 'const answer: number = 42\r\n// the end\r\n' })
	await open(page, 'app.ts')
	const code = page.getByTestId('code-text')
	await expect(code.locator('.cm-content')).toContainText('const answer')
	// Its language's colors: the keyword and the comment are drawn differently from plain text.
	const color = (text: string) => code.locator('.cm-line span', { hasText: text }).first().evaluate((e) => getComputedStyle(e).color)
	expect(await color('const')).not.toBe(await color('// the end'))
	await expect(code.locator('.cm-lineNumbers')).toBeVisible()

	await code.locator('.cm-line').first().click()
	await page.keyboard.press('End')
	await page.keyboard.type(' // typed')
	await expect.poll(() => disk(page, 'app.ts')).toBe('const answer: number = 42 // typed\r\n// the end\r\n')
	expect(errors).toEqual([])
})

test('a code file’s minimap draws its text, in its colors, and renames from the path bar', async ({ page }) => {
	const errors = await start(page)
	await page.getByRole('button', { name: 'Settings', exact: true }).click()
	await page.getByRole('dialog').getByText('Plain Text Mode', { exact: true }).click()
	await page.getByTestId('settings-plain-minimap').click()
	await page.keyboard.press('Escape')
	const body = Array.from({ length: 1500 }, (_, i) => (i % 5 ? `\treturn '${i}'` : `// note ${i}`)).join('\n')
	await put(page, { 'long.ts': body })
	await open(page, 'long.ts')
	const code = page.getByTestId('code-text')
	const canvas = code.locator('.pw-minimap canvas')
	await expect(canvas).toBeVisible()
	// Line numbers in the thousands still fit their gutter.
	await code.locator('.cm-content').click()
	await page.keyboard.press('Meta+ArrowDown')
	await expect(code.locator('.cm-lineNumbers .cm-gutterElement', { hasText: '1500' })).toBeVisible()
	// More than one color is drawn: text, not blocks of one shade.
	await expect
		.poll(() =>
			canvas.evaluate((c: HTMLCanvasElement) => {
				const d = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data
				const seen = new Set<string>()
				for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 40) seen.add(`${d[i] >> 4},${d[i + 1] >> 4},${d[i + 2] >> 4}`)
				return seen.size
			}),
		)
		.toBeGreaterThan(2)
	// The map stays put as the page scrolls, in the same frame (sticky, not moved after each scroll),
	// and stops at the editor's end.
	const map = code.locator('.pw-minimap')
	const tops = await map.evaluate(async (m) => {
		let n = m.parentElement!
		while (!/(auto|scroll)/.test(getComputedStyle(n).overflowY)) n = n.parentElement!
		const out: number[] = []
		for (const top of [3000, 9000, 15000]) {
			n.scrollTop = top
			out.push(Math.round(m.getBoundingClientRect().top - n.getBoundingClientRect().top))
		}
		n.scrollTop = n.scrollHeight
		await new Promise((r) => requestAnimationFrame(r))
		out.push(Math.round(m.getBoundingClientRect().bottom - m.parentElement!.getBoundingClientRect().bottom))
		return out
	})
	expect(tops).toEqual([12, 12, 12, 0])
	await page.getByTestId('crumbs-item').filter({ hasText: 'long.ts' }).click()
	await page.getByTestId('crumbs-rename').fill('short.ts')
	await page.keyboard.press('Enter')
	await expect(page.getByTestId('crumbs-item').filter({ hasText: 'short.ts' })).toBeVisible()
	await expect.poll(() => disk(page, 'short.ts')).toBe(body)
	expect(errors).toEqual([])
})

test('an HTML file opens as its text in the editor, and nothing in it runs', async ({ page }) => {
	const errors = await start(page)
	await page.evaluate(() => ((window as unknown as { ran: number }).ran = 0))
	await put(page, { 'Invoice.html': '<!doctype html><h1>Pay now</h1><img src=x onerror="parent.ran=1"><script>parent.ran=1</script>' })
	await open(page, 'Invoice.html')
	await expect(page.getByTestId('code-text').locator('.cm-content')).toContainText('<h1>Pay now</h1>')
	await expect(page.getByTestId('code-page').locator('h1', { hasText: 'Pay now' })).toHaveCount(0)
	expect(await page.evaluate(() => (window as unknown as { ran: number }).ran)).toBe(0)
	expect(errors).toEqual([])
})

test('a binary file or one that isn’t UTF-8 shows as a file, not in the editor', async ({ page }) => {
	await start(page)
	await put(page, { 'data.json': [0x7b, 0x00, 0x7d], 'latin.txt': [0x63, 0x61, 0x66, 0xe9] })
	for (const name of ['data.json', 'latin.txt']) {
		await open(page, name)
		await expect(page.getByTestId('attachment-view')).toBeVisible()
		await expect(page.getByTestId('code-text')).toHaveCount(0)
	}
})

test('turning Code Files off shows code as a preview; an added extension opens as code', async ({ page }) => {
	await start(page)
	await put(page, { 'notes.astro': '---\nconst a = 1\n---\n', 'run.py': 'print("hi")\n' })
	await open(page, 'notes.astro')
	await expect(page.getByTestId('attachment-view')).toBeVisible()

	await page.getByRole('button', { name: 'Settings', exact: true }).click()
	await page.getByRole('dialog').getByText('Plugins', { exact: true }).click()
	const extra = page.getByTestId('code-setting-extra')
	await extra.fill('.Astro, gql')
	await extra.press('Enter')
	await extra.blur()
	await expect(extra).toHaveValue('astro, gql')
	await page.keyboard.press('Escape')
	await expect(page.getByTestId('code-text')).toBeVisible()

	await open(page, 'run.py')
	await expect(page.getByTestId('code-text').locator('.cm-content')).toContainText('print')
	await page.getByRole('button', { name: 'Settings', exact: true }).click()
	await page.getByRole('dialog').getByText('Plugins', { exact: true }).click()
	await page.getByTestId('plugin-code').click()
	await page.keyboard.press('Escape')
	await expect(page.locator('[data-testid="attachment-view"] .parasol-attachment-text')).toContainText('print("hi")')
})
