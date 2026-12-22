import { expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test'
import sqlite3InitModule from '@sqlite.org/sqlite-wasm'
import { TestCloud } from '../server/test-cloud'

// Sync between two browsers (docs/sync-plan.md): each is a context of its own, with its own
// storage. The private copy's code answers in this process, from memory. SYNC_URL runs the same
// tests against a real Worker instead: the stand-in for Access in front of wrangler dev
// (server/dev-access.mjs), at http://localhost:5495.

const REAL = process.env.SYNC_URL
test.describe.configure({ timeout: 90_000 })

let cloud: TestCloud
test.beforeEach(async () => {
	cloud = new TestCloud(await sqlite3InitModule())
})
const made: BrowserContext[] = []
test.afterEach(async () => {
	for (const c of made.splice(0)) await c.close()
})

/** A browser signed in to the private copy. */
async function device(browser: Browser, baseURL: string | undefined): Promise<{ page: Page; context: BrowserContext; errors: string[] }> {
	const context = await browser.newContext({ baseURL: REAL ?? baseURL, viewport: { width: 1440, height: 900 }, serviceWorkers: REAL ? 'allow' : 'block' })
	made.push(context)
	const page = await context.newPage()
	const errors: string[] = []
	page.on('pageerror', (e) => errors.push(e.message))
	if (REAL) await page.goto('/cdn-cgi/access/sign-in')
	else {
		await context.addCookies([{ name: 'private-copy', value: '1', url: baseURL! }])
		await context.route('**/api/**', async (route) => {
			const r = route.request()
			const answer = await cloud.ask(r.method(), r.url().split('/api/')[1]!, r.postDataBuffer() ?? undefined)
			await route.fulfill({ status: answer.status, headers: Object.fromEntries(answer.headers), body: Buffer.from(await answer.arrayBuffer()) })
		})
		await context.routeWebSocket('**/api/**', (ws) => {
			const line = cloud.connect(ws.url().split('/api/')[1]!, { message: (text) => ws.send(text), close: (code) => void ws.close({ code }) })
			ws.onMessage((m) => line.send(String(m)))
			ws.onClose(() => line.close())
		})
		await page.goto('/')
	}
	return { page, context, errors }
}
const note = (page: Page) => page.getByTestId('row-page').locator('.ProseMirror').last()
const listed = (page: Page) => page.getByTestId('notes-list').locator('[data-row-id]')
async function begin(page: Page) {
	await page.getByTestId('workspace-kind-database').click()
	await page.getByTestId('welcome-create').click()
	await expect(note(page)).toBeVisible({ timeout: 15_000 })
}
async function newNote(page: Page, name: string, text: string) {
	await page.getByTestId('new-note').click()
	await expect(page.getByTestId('notes-list').locator('.parasol-inline-edit')).toBeFocused()
	await page.keyboard.type(name)
	await page.keyboard.press('Enter')
	await expect(page.getByTestId('row-page').getByTestId('page-title')).toHaveValue(name)
	await note(page).click()
	await page.keyboard.type(text)
}
async function account(page: Page) {
	await page.getByTestId('settings').click()
	await page.getByRole('dialog').getByText('Account', { exact: true }).first().click()
	await expect(page.getByText('me@example.com')).toBeVisible()
}
const synced = (page: Page) => expect(page.getByTestId('sync-icon')).toHaveAttribute('aria-label', 'Sync: Synced', { timeout: 20_000 })

/** Two browsers with the same workspace, both on the note “Shared”. */
async function pair(browser: Browser, baseURL: string | undefined, name: string) {
	const a = await device(browser, baseURL)
	await begin(a.page)
	await newNote(a.page, 'Shared', 'First line')
	await a.page.keyboard.press('Enter')
	await a.page.keyboard.type('Second line')
	await account(a.page)
	await a.page.getByRole('dialog').getByText('Workspace', { exact: true }).first().click()
	await a.page.getByTestId('settings-workspace-name').fill(name)
	await a.page.keyboard.press('Tab')
	await a.page.getByRole('dialog').getByText('Account', { exact: true }).first().click()
	await a.page.getByTestId('sync-switch').click()
	await expect(a.page.getByRole('dialog').getByText('Synced', { exact: true })).toBeVisible({ timeout: 20_000 })
	await a.page.keyboard.press('Escape')
	// The button takes the focus back a moment after the window closes.
	await expect(a.page.getByTestId('settings')).toBeFocused()
	await synced(a.page)

	const b = await device(browser, baseURL)
	await begin(b.page)
	await account(b.page)
	const row = b.page.getByRole('dialog').getByText(name, { exact: true }).locator('xpath=ancestor::*[.//button][1]')
	await row.getByTestId('account-download').click()
	await b.page.getByRole('button', { name: 'Open', exact: true }).last().click()
	await expect(listed(b.page).filter({ hasText: 'Shared' })).toHaveCount(1, { timeout: 20_000 })
	await listed(b.page).filter({ hasText: 'Shared' }).click()
	await expect(note(b.page)).toContainText('Second line')
	await synced(b.page)
	return { a, b }
}
const lines = (page: Page) => note(page).locator('> *').allInnerTexts()

test('a workspace syncs to another browser, and what’s typed shows there in an open note', async ({ browser, baseURL }) => {
	const { a, b } = await pair(browser, baseURL, `Journal ${crypto.randomUUID().slice(0, 8)}`)
	await note(a.page).locator('p').last().click()
	await a.page.keyboard.press('End')
	await a.page.keyboard.type(', typed on A')
	await expect(note(b.page)).toContainText('Second line, typed on A', { timeout: 15_000 })
	// A new note, with its name and text.
	await newNote(b.page, 'From B', 'Hello from B')
	await expect(listed(a.page).filter({ hasText: 'From B' })).toHaveCount(1, { timeout: 15_000 })
	// The Trash.
	await listed(a.page).filter({ hasText: 'From B' }).click()
	await expect(note(a.page)).toContainText('Hello from B')
	await a.page.getByTestId('block-page-menu').click()
	await a.page.getByTestId('row-delete').click()
	await expect(listed(b.page).filter({ hasText: 'From B' })).toHaveCount(0, { timeout: 15_000 })
	expect([a.errors, b.errors]).toEqual([[], []])
})

test('a pasted picture reaches the other browser', async ({ browser, baseURL }) => {
	const { a, b } = await pair(browser, baseURL, `Files ${crypto.randomUUID().slice(0, 8)}`)
	await note(a.page).locator('p').last().click()
	await a.page.keyboard.press('End')
	await a.page.keyboard.press('Enter')
	await a.page.evaluate(async () => {
		const c = document.createElement('canvas')
		;[c.width, c.height] = [600, 300]
		const g = c.getContext('2d')!
		g.fillStyle = '#c0392b'
		g.fillRect(0, 0, 600, 300)
		const picture = await new Promise<Blob>((r) => c.toBlob((x) => r(x!), 'image/png'))
		const data = new DataTransfer()
		data.items.add(new File([picture], 'red.png', { type: 'image/png' }))
		document.activeElement!.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }))
	})
	await expect(note(a.page).locator('img').first()).toBeVisible()
	const shown = note(b.page).locator('img').first()
	await expect(shown).toBeVisible({ timeout: 20_000 })
	await expect.poll(() => shown.evaluate((i: HTMLImageElement) => i.naturalWidth)).toBeGreaterThan(0)
	await b.page.reload()
	await expect.poll(() => shown.evaluate((i: HTMLImageElement) => i.naturalWidth), { timeout: 15_000 }).toBeGreaterThan(0)
	if (!REAL) expect(cloud.files.size).toBe(1)
	expect([a.errors, b.errors]).toEqual([[], []])
})

test('both type in the same note at once, and neither loses a word or the caret', async ({ browser, baseURL }) => {
	const { a, b } = await pair(browser, baseURL, `Both ${crypto.randomUUID().slice(0, 8)}`)
	await note(a.page).locator('p').first().click()
	await a.page.keyboard.press('End')
	await note(b.page).locator('p').last().click()
	await b.page.keyboard.press('End')
	const words = (who: string) => Array.from({ length: 12 }, (_, i) => ` ${who}${i}`)
	const type = async (page: Page, who: string) => {
		for (const w of words(who)) {
			await page.keyboard.type(w, { delay: 40 })
			await page.waitForTimeout(500)
		}
	}
	await Promise.all([type(a.page, 'a'), type(b.page, 'b')])
	const want = [`First line${words('a').join('')}`, `Second line${words('b').join('')}`]
	await expect.poll(() => lines(a.page), { timeout: 20_000 }).toEqual(want)
	await expect.poll(() => lines(b.page), { timeout: 20_000 }).toEqual(want)
	// Kept, not only shown.
	await a.page.reload()
	await b.page.reload()
	await expect.poll(() => lines(a.page), { timeout: 20_000 }).toEqual(want)
	await expect.poll(() => lines(b.page), { timeout: 20_000 }).toEqual(want)
	expect([a.errors, b.errors]).toEqual([[], []])
})

test('edits made offline on both sides come together once they’re back', async ({ browser, baseURL }) => {
	test.skip(!REAL, 'Playwright’s routes answer offline too: only a real server can be cut off')
	const { a, b } = await pair(browser, baseURL, `Offline ${crypto.randomUUID().slice(0, 8)}`)
	await a.context.setOffline(true)
	await b.context.setOffline(true)
	await note(a.page).locator('p').first().click()
	await a.page.keyboard.press('End')
	await a.page.keyboard.type(' (offline A)')
	await note(b.page).locator('p').last().click()
	await b.page.keyboard.press('End')
	await b.page.keyboard.type(' (offline B)')
	await expect(a.page.getByTestId('sync-icon')).toHaveAttribute('aria-label', 'Sync: Offline', { timeout: 20_000 })
	await a.context.setOffline(false)
	await b.context.setOffline(false)
	for (const d of [a, b]) await expect.poll(() => lines(d.page), { timeout: 30_000 }).toEqual(['First line (offline A)', 'Second line (offline B)'])
})

test('a second tab types and shows the state, and a workspace deleted from the account stays on both', async ({ browser, baseURL }) => {
	const { a, b } = await pair(browser, baseURL, `Tabs ${crypto.randomUUID().slice(0, 8)}`)
	const tab = await a.context.newPage()
	await tab.goto('/')
	await listed(tab).filter({ hasText: 'Shared' }).click()
	await synced(tab)
	await note(tab).locator('p').last().click()
	await tab.keyboard.press('End')
	await tab.keyboard.type(' from another tab')
	await expect(note(b.page)).toContainText('Second line from another tab', { timeout: 15_000 })
	// The first tab closes: the other takes over.
	await a.page.close()
	await tab.keyboard.type(', and again')
	await expect(note(b.page)).toContainText('from another tab, and again', { timeout: 20_000 })

	await account(tab)
	const own = tab.getByRole('dialog').getByText('Open now.', { exact: true }).locator('xpath=ancestor::*[.//button][1]')
	await own.getByTestId('account-delete').click()
	await tab.getByTestId('account-delete-go').click()
	await expect(tab.getByTestId('sync-switch')).not.toBeChecked({ timeout: 10_000 })
	await expect(b.page.getByTestId('sync-icon')).toHaveAttribute('aria-label', 'Sync: Not on your account', { timeout: 20_000 })
	await expect(note(b.page)).toContainText('and again')
	await tab.reload()
	await expect(listed(tab).filter({ hasText: 'Shared' })).toHaveCount(1, { timeout: 15_000 })
})

test('the public site has no Account page and asks for nothing', async ({ page }) => {
	test.skip(!!REAL)
	const asked: string[] = []
	page.on('request', (r) => r.url().includes('/api/') && asked.push(r.url()))
	await page.goto('/')
	await begin(page)
	await page.getByTestId('settings').click()
	await expect(page.getByRole('dialog').getByText('Backups', { exact: true }).first()).toBeVisible()
	await expect(page.getByRole('dialog').getByText('Account', { exact: true })).toHaveCount(0)
	expect(asked.filter((u) => new URL(u).origin === new URL(page.url()).origin)).toEqual([])
})
