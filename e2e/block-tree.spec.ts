import { readFileSync } from 'node:fs'
import { expect, test, type Locator, type Page } from '@playwright/test'
import { unzip } from '../src/lib/export/unzip'

/** The open page's text (the kit's PageEditor in the Block Tree's page). */
const body = (page: Page) => page.getByTestId('block-page').locator('.ProseMirror').first()
const row = (page: Page, title: string) => page.getByTestId('page-row').filter({ hasText: title }).first()

test('a Block Tree workspace keeps pages inside pages, with their text, through a reload, finds them by their text, moves them by dragging, exports them as Markdown, peeks them, and opens them in tabs and splits', async ({ page }) => {
	test.setTimeout(60_000) // a long walk: 18s alone, more beside other tests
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
	await page.getByTestId('page-add-page').click()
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
	test.slow()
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
	// A new workspace loads the page again, which takes the dev server a while with other tests beside it.
	await expect(row(page, 'Welcome')).toBeVisible({ timeout: 15_000 })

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

test('a Block Tree opens database rows in tabs, links databases with relations, rollups and formulas, keeps page history, and duplicates a page with its databases', async ({ page }) => {
	test.slow()
	test.setTimeout(60_000)
	const errors: string[] = []
	page.on('pageerror', (e) => errors.push(e.message))
	await page.setViewportSize({ width: 1500, height: 900 })
	await page.goto('/')
	await page.getByTestId('welcome-private').click()
	await page.getByTestId('workspace-switcher').click()
	await page.getByTestId('workspace-new').click()
	const dialog = page.getByTestId('workspace-dialog')
	await dialog.getByTestId('workspace-name').fill('Wiki')
	await dialog.getByTestId('workspace-kind-blocks').click()
	await dialog.getByTestId('workspace-done').click()
	// A new workspace loads the page again, which takes the dev server a while with other tests beside it.
	await expect(row(page, 'Welcome')).toBeVisible({ timeout: 15_000 })
	await page.keyboard.press('ControlOrMeta+k')
	await page.keyboard.type('Add Sample Databases')
	await page.keyboard.press('Enter')
	await expect(row(page, 'Projects')).toBeVisible()

	// Projects: its Tasks relation lists the tasks linked from the other side, and its rollups read them.
	await row(page, 'Projects').click()
	const db = page.getByTestId('database-page')
	await expect(db).toContainText('Newsletter launch')
	await expect(db).toContainText('Write the welcome email')
	const launch = db.locator('[data-row="p1"], [data-row-id="p1"], tr').filter({ hasText: 'Newsletter launch' }).first()
	await expect(launch).toContainText('5')

	// A rollup's "Edit formula…" opens its three choices; a new count shows once it's changed.
	await db.getByText('Task count', { exact: true }).first().click({ button: 'right' })
	await page.getByRole('menuitem', { name: 'Edit formula…' }).click()
	const rollup = page.getByTestId('rollup-editor')
	await expect(rollup.getByTestId('rollup-relation')).toContainText('Tasks')
	await rollup.getByTestId('rollup-calculate').click()
	await page.getByRole('option', { name: 'Count unique values' }).click()
	await rollup.getByTestId('rollup-done').click()
	await expect(rollup).toHaveCount(0)
	await expect(launch).toContainText('5')

	// A relation's picker: the related database's rows, found by name; the other side follows.
	const lisbon = db.locator('tr, [role="row"]').filter({ hasText: 'Lisbon trip' }).first()
	// A click on a linked page's chip opens the picker, which lists the linked pages first.
	await lisbon.getByText('Renew the passport').click()
	const picker = page.getByTestId('relation-picker')
	await expect(picker.getByTestId('relation-linked')).toHaveCount(2)
	await page.waitForTimeout(350)
	await page.keyboard.type('chapter')
	await expect(picker.getByTestId('relation-option')).toHaveCount(1)
	await page.keyboard.press('Enter')
	await page.keyboard.press('Tab')
	await expect(picker).toHaveCount(0)
	await expect(lisbon).toContainText('Read chapter 4')
	await expect(lisbon).toContainText('3')

	// A linked page opens from the picker, in the tab's peek.
	await lisbon.getByText('Read chapter 4').click()
	await page.waitForTimeout(350)
	await picker.getByTestId('relation-linked').filter({ hasText: 'Read chapter 4' }).click()
	await expect(page.getByTestId('side-peek-database')).toContainText('Read chapter 4')
	await page.getByTestId('side-peek-database').getByTestId('peek-close').click()

	// A rollup's value is a button to its editor.
	await launch.getByTestId('formula-value').first().click()
	await expect(rollup).toBeVisible()
	await rollup.getByRole('button', { name: 'Cancel' }).click()

	// Open as a page (the row's menu) goes to the row's page in the tab; Back comes back to the database.
	await lisbon.getByText('Planned').click({ button: 'right' })
	await page.getByRole('menuitem', { name: 'Open as a page' }).click()
	await expect(page.getByTestId('row-page').getByTestId('page-path')).toContainText('Lisbon trip')
	await page.getByTestId('row-page').getByTestId('page-back').click()
	await expect(db).toContainText('Home repairs')
	// Open in New Tab, from the same menu.
	await lisbon.getByText('Planned').click({ button: 'right' })
	await page.getByTestId('row-menu-new-tab').click()
	await expect(page.getByTestId('row-page').getByTestId('page-path')).toContainText('Lisbon trip')
	await page.keyboard.press('ControlOrMeta+w')
	await expect(db).toBeVisible()

	// A row's page in a tab of its own: ⌘-click its name in the database. One bar, its properties (the relation and the formula among them), its text.
	await row(page, 'Tasks').click()
	await expect(db).toContainText('Write the welcome email')
	await db.getByRole('gridcell').filter({ hasText: 'Outline the first three issues' }).first().click({ modifiers: ['ControlOrMeta'] })
	const rowPage = page.getByTestId('row-page')
	await expect(rowPage.getByTestId('page-path')).toContainText('Outline the first three issues')
	await expect(rowPage).toContainText('Newsletter launch')
	await expect(rowPage).toContainText('Urgent')
	await expect(rowPage.getByTestId('row-next')).toBeEnabled()
	await expect(page.getByRole('tab').filter({ hasText: /Tasks|Outline the first/ })).toHaveCount(2)
	await page.keyboard.press('ControlOrMeta+w')
	await row(page, 'Welcome').click()
	await expect(page.getByTestId('block-page')).toBeVisible()

	// Page History: the page as it was before the first change is kept, and restores.
	await body(page).click()
	await page.keyboard.press('ControlOrMeta+End')
	await page.keyboard.type('ZZZ history')
	await expect(body(page)).toContainText('ZZZ history')
	const historyTab = page.getByRole('tab', { name: 'Page History' })
	if (!(await historyTab.isVisible())) await page.keyboard.press('ControlOrMeta+Shift+Backslash')
	await historyTab.click()
	const history = page.getByTestId('page-history')
	await expect(history.getByTestId('page-version')).toHaveCount(1)
	await history.getByTestId('page-version').click()
	await page.getByTestId('page-version-restore').click()
	await expect(body(page)).not.toContainText('ZZZ history')
	await expect(history.getByTestId('page-version')).toHaveCount(2)

	// A press on a to-do's first letter is the text's, not the box's.
	await body(page).getByText('Delete these pages whenever you like.').click()
	await page.keyboard.press('End')
	await page.keyboard.press('Enter')
	await page.keyboard.type('[] Water the plants')
	const todo = body(page).locator('.flat-list-item[data-kind="todo"]').first()
	const was = await todo.getAttribute('data-checked')
	await todo.click({ position: { x: 26, y: 10 } })
	expect(await todo.getAttribute('data-checked')).toBe(was)
	await todo.click({ position: { x: 10, y: 10 } })
	expect(await todo.getAttribute('data-checked')).not.toBe(was)

	// Add (the + on Pages) › Database: one at the top level.
	await page.getByTestId('page-add').click()
	await page.getByTestId('database-add').click()
	await expect(page.getByTestId('database-page')).toBeVisible()
	await expect(page.getByTestId('page-path')).toContainText('Untitled Database')

	// Settings › Workspace: its type, and an icon that shows in the switcher.
	await page.keyboard.press('ControlOrMeta+,')
	await page.getByRole('button', { name: 'Workspace', exact: true }).click()
	await expect(page.getByTestId('settings-workspace-type')).toContainText('Block Tree')
	await page.getByTestId('settings-workspace-icon').click()
	await page.getByTestId('icon-picker-grid-tile').first().click()
	await page.keyboard.press('Escape')
	await page.keyboard.press('Escape')
	await expect(page.getByTestId('workspace-switcher').getByTestId('workspace-mark')).not.toHaveText('W')

	// Duplicate: the copy has its own databases, with their rows.
	await row(page, 'Sample Databases').click({ button: 'right' })
	await page.getByTestId('page-menu-duplicate').click()
	await expect(page.getByTestId('page-row').filter({ hasText: 'Sample Databases' })).toHaveCount(2)
	await page.getByTestId('page-row').filter({ hasText: 'Sample Databases' }).nth(1).click()
	await expect(page.locator('[data-database-block]').first()).toContainText('Write the welcome email')

	expect(errors).toEqual([])
})

test('Add icon and Add cover show over the top of the page, down to the title, not over its text', async ({ page }) => {
	await page.setViewportSize({ width: 1440, height: 900 })
	await page.goto('/')
	await page.getByTestId('welcome-private').click()
	await page.getByTestId('workspace-switcher').click()
	await page.getByTestId('workspace-new').click()
	const dialog = page.getByTestId('workspace-dialog')
	await dialog.getByTestId('workspace-name').fill('Wiki')
	await dialog.getByTestId('workspace-kind-blocks').click()
	await dialog.getByTestId('workspace-done').click()
	await expect(body(page)).toContainText('block tree')
	const shell = page.getByTestId('block-page')
	const adds = shell.locator('.dv-page-add')
	const pane = (await shell.locator('.dv-scroll').boundingBox())!
	const title = (await shell.getByTestId('page-title').boundingBox())!
	const at = async (x: number, y: number, opacity: '0' | '1') => {
		await page.mouse.move(x, y)
		await expect(adds).toHaveCSS('opacity', opacity)
	}
	const middle = title.x + title.width / 2
	const end = title.y + title.height
	await at(middle, end + 60, '0') // The text.
	await at(middle, title.y + title.height / 2, '1') // The title.
	await at(pane.x + 8, end + 60, '0') // Beside the text.
	await at(pane.x + 8, title.y + 4, '1') // Beside the title, at the pane's edge.
	await at(middle, pane.y + 3, '1') // Right under the bar.
	await at(middle, pane.y - 12, '0') // The bar.
	// The button stays while its picker is open, wherever the pointer goes.
	await page.getByTestId('page-add-cover').click()
	await expect(page.getByTestId('page-hero-picker')).toBeVisible()
	await at(pane.x + 8, pane.y + pane.height - 20, '1')
})

test('an inset cover keeps its paper all round while it collapses and expands', async ({ page }) => {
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
	await expect(body(page)).toContainText('block tree')
	await page.evaluate(() => (document.documentElement.dataset.pwCovers = 'inset'))
	await page.getByTestId('block-page-menu').click()
	await page.getByTestId('writing-paper').click()
	await page.keyboard.press('Escape')
	await page.getByTestId('block-page').locator('.dv-inner').hover()
	await page.getByTestId('page-add-cover').click()
	const picker = page.getByTestId('page-hero-picker')
	await picker.getByRole('option').first().click()
	const cover = page.getByTestId('page-hero')
	await expect(cover).toBeVisible()
	/** Whether the paper shows over the cover, beside it and under it (null: that point isn't the paper's color). */
	const paperRound = async () => {
		const box = (await cover.boundingBox())!
		const shot = (await page.screenshot()).toString('base64')
		return page.evaluate(
			async ([shot, box]) => {
				const bitmap = await createImageBitmap(await (await fetch(`data:image/png;base64,${shot}`)).blob())
				const canvas = Object.assign(document.createElement('canvas'), { width: bitmap.width, height: bitmap.height })
				const context = canvas.getContext('2d')!
				context.drawImage(bitmap, 0, 0)
				const k = bitmap.width / innerWidth
				const at = (x: number, y: number) => [...context.getImageData(Math.round(x * k), Math.round(y * k), 1, 1).data.slice(0, 3)].join()
				const { x, y, width, height } = box
				return { over: at(x + width / 2, y - 8), start: at(x - 8, y + height / 2), end: at(x + width + 8, y + height / 2), startLow: at(x - 8, y + height), corner: at(x - 8, y - 8) }
			},
			[shot, box] as const,
		)
	}
	const white = '255,255,255'
	const all = { over: white, start: white, end: white, startLow: white, corner: white }
	await expect.poll(paperRound).toEqual(all)
	for (const step of ['collapse', 'expand']) {
		await cover.hover()
		// Stopped halfway, as soon as it starts.
		const moving = await page.getByTestId('page-hero-bar-collapse').evaluate(async (button: HTMLElement) => {
			button.click()
			await new Promise((done) => requestAnimationFrame(done))
			const slides = document.getAnimations().filter((a) => (a.effect as KeyframeEffect).target === document.querySelector('[data-testid="block-page"] .dv-inner'))
			for (const a of document.getAnimations()) {
				const { duration } = a.effect!.getTiming()
				if (typeof duration !== 'number' || !slides.length) continue
				a.pause()
				a.currentTime = duration / 2
			}
			return slides.length
		})
		expect(moving, step).toBe(1)
		expect(await paperRound(), step).toEqual(all)
		await page.evaluate(() => document.getAnimations().forEach((a) => a.effect!.getTiming().iterations !== Infinity && a.finish()))
		await expect.poll(paperRound).toEqual(all)
	}
	expect(errors).toEqual([])
})
