import { test, expect } from '@playwright/test'
test.use({ launchOptions: { ignoreDefaultArgs: ['--hide-scrollbars'] } })
// Real scroll bars (headless hides them): a Masonry list that only just overflows must not flip
// between narrower tiles with a bar and wider ones without, several times a second.
test('Masonry in the background picker holds still when the list only just overflows', async ({ page }) => {
	test.setTimeout(60000)
	await page.setViewportSize({ width: 1440, height: 900 })
	await page.goto('/')
	await page.getByTestId('welcome-private').click()
	await expect(page.locator('[data-testid="page"] .ProseMirror')).toBeVisible()
	await page.addStyleTag({ content: '::-webkit-scrollbar{width:12px;background:#333}::-webkit-scrollbar-thumb{background:#888}' })
	await page.evaluate(() => localStorage.setItem('parasol:paper-picker-view', '"masonry"'))
	await page.getByTestId('note-menu-button').click()
	await page.getByTestId('writing-paper').click()
	await page.getByTestId('paper-options').click()
	await page.getByTestId('writing-paper-desk').click()
	const p = page.getByTestId('desk-picker')
	await p.getByRole('tab', { name: 'Paintings' }).click()
	await page.waitForTimeout(1500)
	const bad = await page.evaluate(async () => {
		const d = document.querySelector('[data-testid="desk-dialog"]') as HTMLElement
		const out: number[] = []
		for (let w = 900; w <= 1020; w += 3) {
			d.style.maxWidth = 'none'; d.style.width = w + 'px'
			for (let i = 0; i < 3; i++) await new Promise((r) => requestAnimationFrame(r))
			const t = () => (document.querySelector('[data-testid="desk-picker-grid-tile"]') as HTMLElement)?.getBoundingClientRect().width
			let c = 0, last = t()
			for (let i = 0; i < 20; i++) { await new Promise((r) => requestAnimationFrame(r)); const x = t(); if (x !== last) c++; last = x }
			if (c > 2) out.push(w)
		}
		return out
	})
	expect(bad).toEqual([])
})
