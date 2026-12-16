/** Whether the PDF viewer starts with the note or when it's near (a check, not a timing). */
import { test } from '@playwright/test'
import { INIT, row, seed } from './harness'

test('pdf', async ({ browser }) => {
	const context = await browser.newContext()
	const page = await context.newPage()
	await page.addInitScript(INIT)
	await page.goto('/')
	await page.getByTestId('welcome-private').click()
	await page.locator('[data-testid="page"] .ProseMirror').waitFor()
	await seed(page)
	await page.waitForTimeout(800)
	await page.reload()
	await page.locator('[data-testid="page"] .ProseMirror').waitFor()
	await row(page, 'Long note').click()
	await page.waitForTimeout(1500)
	const state = () => page.evaluate(() => [...document.querySelectorAll('[data-testid="pdf-embed"]')].map((b) => ({ frame: !!b.querySelector('iframe'), embed: !!(b.querySelector('iframe') as HTMLIFrameElement | null)?.contentDocument?.querySelector('embed'), top: Math.round(b.getBoundingClientRect().top) })))
	console.log('opened', JSON.stringify(state && (await state())), 'frames in page', page.frames().length)
	await page.getByTestId('pdf-embed').scrollIntoViewIfNeeded()
	await page.waitForTimeout(1500)
	console.log('scrolled', JSON.stringify(await state()), 'frames in page', page.frames().length)
	await context.close()
})
