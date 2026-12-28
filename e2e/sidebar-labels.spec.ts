import { expect, test, type Page } from '@playwright/test'

// Every label in the sidebar starts at the same place, whether its icon is on a tile (folders, tags)
// or plain (Open Folder…, Trash, Theme), and so does the workspace's name under them.

async function start(page: Page, kind: 'private' | 'database' | 'blocks') {
	await page.setViewportSize({ width: 1440, height: 900 })
	await page.goto('/')
	if (kind === 'private') await page.getByTestId('welcome-private').click()
	else {
		await page.getByTestId(`workspace-kind-${kind}`).click()
		await page.getByTestId('welcome-create').click()
	}
	await expect(page.getByTestId('trash')).toBeVisible({ timeout: 15000 })
}
/** Each top-level row's label and icon, from the sidebar's left edge: a label's start, an icon's center. */
const rows = (page: Page) =>
	page.evaluate(() => {
		const side = document.querySelector('.parasol-sidebar:has([data-testid="trash"])')!
		const x0 = side.getBoundingClientRect().left
		return [...side.querySelectorAll('.parasol-sidebar-item, .pw-ws-trigger')].flatMap((row) => {
			if (!row.getBoundingClientRect().width || row.closest('.parasol-sidebar-sub')) return []
			const icon = row.querySelector('.parasol-sidebar-icon, .pw-ws-mark')
			const texts = document.createTreeWalker(row, NodeFilter.SHOW_TEXT)
			let label: Node | null = null
			while (!label && texts.nextNode()) if (texts.currentNode.textContent!.trim() && !icon?.contains(texts.currentNode)) label = texts.currentNode
			if (!label || !icon) return []
			const at = document.createRange()
			at.selectNodeContents(label)
			const box = icon.getBoundingClientRect()
			return [{ name: label.textContent!.trim(), text: Math.round(at.getBoundingClientRect().left - x0), icon: Math.round(box.left + box.width / 2 - x0) }]
		})
	})
async function lined(page: Page) {
	await expect.poll(async () => (await rows(page)).filter((r) => r.text !== 48 || r.icon !== 28)).toEqual([])
	const names = (await rows(page)).map((r) => r.name)
	expect(names).toEqual(expect.arrayContaining(['Trash', 'Theme', 'GitHub']))
	return names
}

for (const kind of ['private', 'database', 'blocks'] as const)
	test(`the sidebar’s labels line up (${kind})`, async ({ page }) => {
		await start(page, kind)
		expect((await lined(page)).length).toBeGreaterThan(4)
	})

// A Notes workspace has no sidebar on a phone: it opens on Home.
for (const kind of ['private', 'blocks'] as const)
	test(`the sidebar’s labels line up on a phone (${kind})`, async ({ page }) => {
		await start(page, kind)
		await page.setViewportSize({ width: 390, height: 844 })
		await lined(page)
	})
