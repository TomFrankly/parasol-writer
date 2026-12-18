import { readFileSync } from 'node:fs'
import { expect, test, type Locator, type Page } from '@playwright/test'
import { unzip } from '../src/lib/export/unzip'

/** The open page's text (the kit's PageEditor in the Block Tree's page). */
const body = (page: Page) => page.getByTestId('block-page').locator('.ProseMirror').first()
const row = (page: Page, title: string) => page.getByTestId('page-row').filter({ hasText: title }).first()

test('a Block Tree workspace keeps pages inside pages, with their text, through a reload, finds them by their text, moves them by dragging, exports them as Markdown, peeks them, and opens them in tabs and splits', async ({ page }) => {
	const errors: string[] = []
	page.on('pageerror', (e) => errors.push(e.message))
	await page.setViewportSize({ width: 1440, height: 900 })
	await page.goto('/')
	await page.getByTestId('welcome-private').click()

	await page.getByTestId('workspace-switcher').click()
	await page.getByTestId('workspace-new').click()
	const dialog = page.getByTestId('workspace-dialog')
	await dialog.getByTestId('workspace-name').fill('Wiki')
	await dialog.getByTestId('workspace-kind-blocks').click()
	await dialog.getByTestId('workspace-done').click()

	// It opens on its first page, with the page inside it in the sidebar and as a block.
	await expect(page.getByTestId('workspace-switcher')).toContainText('Wiki')
	await expect(body(page)).toContainText('block tree')
	await expect(row(page, 'Welcome')).toBeVisible()
	await expect(body(page)).toContainText('A page inside a page')

	// Add a Page Inside, from the row: it opens, named here.
	await row(page, 'Welcome').hover()
	await page.getByTestId('page-add-inside').first().click()
	const title = page.getByTestId('block-page').getByPlaceholder('Untitled')
	await expect(title).toHaveValue('')
	await title.fill('Recipes')
	await expect(row(page, 'Recipes')).toBeVisible()
	await body(page).click()
	await page.keyboard.type('Pancakes need buttermilk.')
	await expect(body(page)).toContainText('Pancakes need buttermilk.')
	await expect(page.getByTestId('page-path')).toContainText('Welcome')

	// Kept in the vault: after a reload the page, its place and its text are there.
	await page.waitForTimeout(1200)
	await page.reload()
	await expect(row(page, 'Recipes')).toBeVisible()
	await row(page, 'Recipes').click()
	await expect(body(page)).toContainText('Pancakes need buttermilk.')

	// Its parent shows it as a page block, which opens it.
	await row(page, 'Welcome').click()
	await expect(body(page)).toContainText('Recipes')

	// Search Pages finds a page by its text, not only its title.
	await page.keyboard.press('ControlOrMeta+p')
	await page.keyboard.type('buttermilk')
	const hit = page.getByRole('option').filter({ hasText: 'Recipes' })
	await expect(hit).toBeVisible()
	await hit.click()
	await expect(body(page)).toContainText('Pancakes need buttermilk.')

	// Move to Trash takes it out of the tree; Undo puts it back, and so does the Trash's Restore.
	await page.getByTestId('block-page-menu').click()
	await page.getByTestId('block-page-trash').click()
	await expect(row(page, 'Recipes')).toHaveCount(0)
	await page.getByRole('button', { name: 'Undo' }).click()
	await expect(row(page, 'Recipes')).toBeVisible()
	await row(page, 'Recipes').click()
	await page.getByTestId('block-page-menu').click()
	await page.getByTestId('block-page-trash').click()
	await expect(row(page, 'Recipes')).toHaveCount(0)
	await page.getByTestId('trash').click()
	await expect(page.getByTestId('trash-row')).toHaveCount(1)
	await page.getByTestId('trash-restore').click()
	await expect(page.getByTestId('trash-empty')).toBeVisible()
	await page.keyboard.press('Escape')
	await expect(page.getByTestId('trash-dialog')).toBeHidden()
	await expect(row(page, 'Recipes')).toBeVisible()

	// Dragged in the sidebar: onto Welcome's top edge it goes to the top level, above Welcome, and stays there.
	await drag(page, row(page, 'Recipes'), row(page, 'Welcome'), 0.1)
	await expect(page.getByTestId('page-row').first()).toContainText('Recipes')
	await page.waitForTimeout(800)
	await page.reload()
	await expect(page.getByTestId('page-row').first()).toContainText('Recipes')
	// Onto a page's middle, it goes inside it: Welcome's path, and a block on Welcome.
	await drag(page, row(page, 'Recipes'), row(page, 'Welcome'), 0.5)
	await row(page, 'Recipes').click()
	await expect(page.getByTestId('page-path')).toContainText('Welcome')
	await row(page, 'Welcome').click()
	await expect(body(page)).toContainText('Recipes')

	// Export as Markdown: the page and the pages inside it, in folders, linked by relative paths.
	await page.getByTestId('block-page-menu').click()
	const [download] = await Promise.all([page.waitForEvent('download'), page.getByTestId('block-page-export').click()])
	expect(download.suggestedFilename()).toBe('Welcome.zip')
	const files = await unzip(readFileSync((await download.path())!))
	const text = (p: string) => new TextDecoder().decode(files.find((f) => f.path === p)?.data)
	expect(files.map((f) => f.path).sort()).toEqual(['Welcome.md', 'Welcome/A page inside a page.md', 'Welcome/Recipes.md'])
	expect(text('Welcome.md')).toContain('[Recipes](Welcome/Recipes.md)')
	expect(text('Welcome/Recipes.md')).toContain('Pancakes need buttermilk.')

	// Peek: ⌥-click a page link opens it beside the page; Esc closes it; it switches to a center peek,
	// which ⌥-click then opens in; Open as full page goes there.
	const link = body(page).locator('.pm-page').filter({ hasText: 'Recipes' })
	await link.click({ modifiers: ['Alt'] })
	const side = page.getByTestId('side-peek-page')
	await expect(side.locator('.ProseMirror')).toContainText('Pancakes need buttermilk.')
	await expect(page.getByTestId('page-path')).toContainText('Welcome')
	await side.getByTestId('peek-full').focus()
	await page.keyboard.press('Escape')
	await expect(side).toBeHidden()
	await link.click({ modifiers: ['Alt'] })
	await side.getByTestId('peek-switch').click()
	const center = page.getByTestId('center-peek')
	await expect(center.locator('.ProseMirror')).toContainText('Pancakes need buttermilk.')
	await page.keyboard.press('Escape')
	await expect(center).toBeHidden()
	await link.click({ modifiers: ['Alt'] })
	await expect(center).toBeVisible()
	await center.getByTestId('peek-full').click()
	await expect(center).toBeHidden()
	await expect(page.getByTestId('page-path')).toContainText('Recipes')
	await expect(body(page)).toContainText('Pancakes need buttermilk.')

	// Back and Forward walk the tab's pages; a favorite and the recents list in the sidebar; Move to…
	// puts a page inside another; the side pane's Page Info counts the page's words.
	await page.getByTestId('page-back').click()
	await expect(page.getByTestId('page-path')).toContainText('Welcome')
	await page.getByTestId('page-forward').click()
	await expect(page.getByTestId('page-path')).toContainText('Recipes')
	await page.getByTestId('page-favorite').click()
	await expect(page.getByTestId('favorite-row')).toContainText('Recipes')
	await expect(page.getByTestId('recent-row').first()).toBeVisible()
	await page.getByTestId('page-favorite').click()
	await expect(page.getByTestId('favorite-row')).toHaveCount(0)
	await page.getByTestId('block-page-menu').click()
	await page.getByTestId('block-page-move').click()
	await page.getByRole('option').filter({ hasText: 'A page inside a page' }).click()
	await expect(page.getByTestId('page-path')).toContainText('A page inside a page')
	await page.getByTestId('block-page-menu').click()
	await page.getByTestId('block-page-move').click()
	await page.getByRole('option').filter({ hasText: 'Top Level' }).click()
	await expect(page.getByTestId('page-path')).not.toContainText('A page inside a page')
	if (!(await page.getByTestId('page-info').isVisible())) await page.getByTestId('side-open').click()
	await expect(page.getByTestId('page-info')).toContainText('Words')
	await expect(page.getByTestId('page-info')).toContainText('Reading time')

	// Tabs: ⌘-click (Ctrl-click) a page in the sidebar opens it in a new tab; Split Right shows it twice,
	// and an edit in one shows in the other; a reload keeps the tabs and the split.
	const tabBar = page.getByTestId('page-tabs')
	await row(page, 'Welcome').click({ modifiers: [process.platform === 'darwin' ? 'Meta' : 'Control'] })
	await expect(tabBar.getByRole('tab')).toHaveCount(2)
	await expect(page.getByTestId('page-path')).toContainText('Welcome')
	await tabBar.getByRole('tab', { name: /Welcome/ }).click({ button: 'right' })
	await page.getByRole('menuitem', { name: 'Split Right' }).click()
	const both = page.getByTestId('block-page')
	await expect(both).toHaveCount(2)
	await both.nth(1).locator('.ProseMirror p').first().click()
	await page.keyboard.press('End')
	await page.keyboard.type(' Kept in step.')
	await expect(both.nth(0).locator('.ProseMirror').first()).toContainText('Kept in step.')
	await page.waitForTimeout(800)
	await page.reload()
	await expect(page.getByTestId('block-page')).toHaveCount(2)
	await expect(page.getByTestId('page-tabs').getByRole('tab')).toHaveCount(3)
	// A page open in another tab still opens in this one: the sidebar changes the tab in front.
	await page.getByTestId('page-tabs').getByRole('tab', { name: /Recipes/ }).click()
	await row(page, 'Welcome').click()
	await expect(page.getByTestId('page-tabs').getByRole('tab', { name: /Welcome/ })).toHaveCount(3)

	expect(errors).toEqual([])
})

/** Drags `from` by the mouse onto `to`, at `at` of its height (0 its top, 1 its bottom). */
async function drag(page: Page, from: Locator, to: Locator, at: number) {
	const a = (await from.boundingBox())!
	const b = (await to.boundingBox())!
	await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2)
	await page.mouse.down()
	await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2 + 8, { steps: 4 })
	await page.mouse.move(b.x + b.width / 2, b.y + b.height * at, { steps: 10 })
	await page.mouse.up()
}

test("a block's grip stays beside its first line when the block is indented, outdented or wraps", async ({ page }) => {
	await page.setViewportSize({ width: 1100, height: 900 })
	await page.goto('/')
	await page.getByTestId('welcome-private').click()
	await page.getByTestId('workspace-switcher').click()
	await page.getByTestId('workspace-new').click()
	const dialog = page.getByTestId('workspace-dialog')
	await dialog.getByTestId('workspace-name').fill('Wiki')
	await dialog.getByTestId('workspace-kind-blocks').click()
	await dialog.getByTestId('workspace-done').click()
	await expect(body(page)).toContainText('block tree')
	await page.getByTestId('page-add').click()
	await page.waitForTimeout(300)
	await body(page).click()
	const long = ' and more words, so that this row wraps onto a second line of the page'.repeat(2)
	await page.keyboard.type('- first' + long)
	await page.keyboard.press('Enter')
	await page.keyboard.type('second')
	// The grip beside the caret's row: its middle on the row's first line, 4px left of its text.
	const offBy = async () => {
		await page.waitForTimeout(150)
		const g = (await page.locator('.pm-grip').first().boundingBox())!
		const line = await page.evaluate(() => {
			const node = getSelection()!.anchorNode!
			const row = (node.nodeType === 1 ? (node as Element) : node.parentElement!).closest('.flat-list-item')!
			const range = document.createRange()
			range.setStart(row.firstChild!, 0)
			range.setEnd(row.firstChild!, 1)
			const r = range.getClientRects()[0]
			return { left: r.left, mid: r.top + r.height / 2 }
		})
		return { y: Math.round(Math.abs(g.y + g.height / 2 - line.mid)), x: Math.round(line.left - (g.x + g.width)) }
	}
	const caret = await page.evaluate(() => getSelection()!.getRangeAt(0).getBoundingClientRect())
	await page.mouse.move(caret.left - 10, caret.top + caret.height / 2)
	await page.keyboard.type(long)
	const at = await offBy()
	for (const key of ['Tab', 'Tab', 'Shift+Tab', 'Shift+Tab']) {
		await page.keyboard.press(key)
		expect(await offBy(), key).toEqual(at)
	}
	expect(at.y).toBeLessThanOrEqual(1)
})

test('a Block Tree has databases: an inline one in a page and one of its own, their rows pages, kept through a reload', async ({ page }) => {
	const errors: string[] = []
	page.on('pageerror', (e) => errors.push(e.message))
	await page.setViewportSize({ width: 1440, height: 900 })
	await page.goto('/')
	await page.getByTestId('welcome-private').click()
	await page.getByTestId('workspace-switcher').click()
	await page.getByTestId('workspace-new').click()
	const dialog = page.getByTestId('workspace-dialog')
	await dialog.getByTestId('workspace-name').fill('Wiki')
	await dialog.getByTestId('workspace-kind-blocks').click()
	await dialog.getByTestId('workspace-done').click()
	await expect(row(page, 'Welcome')).toBeVisible()

	// Add Sample Databases: a page with an inline Tasks database and a linked view of Pokémon.
	await page.keyboard.press('ControlOrMeta+k')
	await page.keyboard.type('Add Sample Databases')
	await page.keyboard.press('Enter')
	await expect(page.getByTestId('page-path')).toContainText('Sample Databases')
	const tasks = page.locator('[data-database-block]').first()
	await expect(tasks).toContainText('Write the welcome email')
	await expect(page.locator('[data-database-block]').nth(1)).toContainText('Bulbasaur')

	// A row of the inline database opens as a page in the tab's side peek, the database behind it.
	await tasks.getByText('Write the welcome email').hover()
	await tasks.getByTestId('open-row').first().click()
	const peek = page.getByTestId('side-peek-database')
	await expect(peek).toContainText('Keep it short')
	// A view of another layout, from the block's tabs.
	await peek.getByTestId('peek-close').click()
	await expect(peek).toHaveCount(0)
	await tasks.getByText('Board', { exact: true }).first().click()
	await expect(tasks).toContainText('Doing')

	// The database of its own fills its pane: no page title or margins, its views as tabs.
	await row(page, 'Pokémon').click()
	const db = page.getByTestId('database-page')
	await expect(db).toContainText('Charizard')
	await expect(db.getByText('By type', { exact: true }).first()).toBeVisible()

	// Kept: after a reload the database and the page's blocks are as they were.
	await page.waitForTimeout(800)
	await page.reload()
	await expect(page.getByTestId('database-page')).toContainText('Charizard')
	await row(page, 'Sample Databases').click()
	await expect(page.locator('[data-database-block]').first()).toContainText('Write the welcome email')
	expect(errors).toEqual([])
})
