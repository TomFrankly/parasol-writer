import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";

// Databases in a Notes workspace are put away by default; these tests still cover them.
test.beforeEach(async ({ context }) => {
	await context.addInitScript(() => localStorage.setItem('parasol-writer:notes-databases', '1'))
})

// Workspaces: New Workspace makes one with its own notes, and the switcher at the bottom of the
// sidebar goes back and forth between them. My Notes keeps the notes it had.

const activePage = (page: Page) =>
  page.locator('[data-dgroup][data-active] [data-testid="page"] .ProseMirror');
const titles = (page: Page) =>
  page.getByTestId("note").locator(".parasol-list-item-title");

async function writeFile(page: Page, dir: string, name: string, text: string) {
  await page.evaluate(
    async ([d, n, t]) => {
      const folder = await (
        await navigator.storage.getDirectory()
      ).getDirectoryHandle(d);
      const w = await (
        await folder.getFileHandle(n, { create: true })
      ).createWritable();
      await w.write(t);
      await w.close();
    },
    [dir, name, text],
  );
}
async function switchTo(page: Page, name: string) {
  await page.getByTestId("workspace-switcher").click();
  await page.getByTestId("workspace-item").filter({ hasText: name }).click();
}

test("a new workspace has its own notes, and the switcher goes back to My Notes", async ({
  page,
}) => {
  // Six loads of the app in one test: about 11 s alone, too near the usual 20 in a full run.
  test.slow();
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await page.getByTestId("welcome-private").click();
  await expect(activePage(page)).toBeVisible();
  await writeFile(page, "Notes", "Groceries.md", "Milk.\n");
  await page.reload();
  await expect(titles(page).filter({ hasText: "Groceries" })).toBeVisible();
  await expect(page.getByTestId("workspace-switcher")).toContainText(
    "My Notes",
  );

  // New Workspace: a name and a kind (Markdown Files, the first).
  await page.getByTestId("workspace-switcher").click();
  await expect(page.getByTestId("workspace-remove")).toBeDisabled();
  await page.getByTestId("workspace-new").click();
  const dialog = page.getByTestId("workspace-dialog");
  await expect(dialog.getByTestId("workspace-kind-markdown")).toHaveAttribute(
    "aria-checked",
    "true",
  );
  await dialog.getByTestId("workspace-name").fill("Work");
  await dialog.getByTestId("workspace-done").click();

  // The new workspace starts empty, on its first screen, with a way back.
  await expect(page.getByTestId("welcome")).toContainText("Work");
  await expect(page.getByTestId("workspace-switcher")).toContainText("Work");
  await page.getByTestId("welcome-private").click();
  await expect(activePage(page)).toBeVisible();
  await expect(titles(page).filter({ hasText: "Groceries" })).toHaveCount(0);
  const dir = await page.evaluate(async () => {
    for await (const k of (await navigator.storage.getDirectory()).keys())
      if (k.startsWith("Notes-")) return k;
    return null;
  });
  expect(dir).toBeTruthy();
  await writeFile(page, dir!, "Standup.md", "Notes.\n");
  await page.reload();
  await expect(titles(page).filter({ hasText: "Standup" })).toBeVisible();

  await switchTo(page, "My Notes");
  await expect(page.getByTestId("workspace-switcher")).toContainText(
    "My Notes",
  );
  await expect(titles(page).filter({ hasText: "Groceries" })).toBeVisible();
  await expect(titles(page).filter({ hasText: "Standup" })).toHaveCount(0);

  await switchTo(page, "Work");
  await expect(titles(page).filter({ hasText: "Standup" })).toBeVisible();

  // Remove Workspace takes Work off the list; its notes stay in this browser's storage.
  await page.getByTestId("workspace-switcher").click();
  await page.getByTestId("workspace-remove").click();
  await page.getByTestId("workspace-remove-go").click();
  await expect(page.getByTestId("workspace-switcher")).toContainText(
    "My Notes",
  );
  await expect(titles(page).filter({ hasText: "Groceries" })).toBeVisible();
  await page.getByTestId("workspace-switcher").click();
  await expect(page.getByTestId("workspace-item")).toHaveCount(1);
  expect(errors).toEqual([]);
});

/** The open note in a Notes workspace, and the rows of its notes list pane. */
const openNote = (page: Page) => page.getByTestId('row-page').locator('.ProseMirror').last()
const listed = (page: Page) => page.getByTestId('notes-list').locator('[data-row-id]')

test('a Notes workspace keeps notes as records in folders: a notes list pane beside the open note, New Note, All Notes, and a Tasks database', async ({ page, context }) => {
	test.setTimeout(60_000)
	const errors: string[] = []
	page.on('pageerror', (e) => errors.push(e.message))
	await page.setViewportSize({ width: 1440, height: 900 })
	await page.goto('/')
	await page.getByTestId('welcome-private').click()
	await expect(activePage(page)).toBeVisible()

	await page.getByTestId('workspace-switcher').click()
	await page.getByTestId('workspace-new').click()
	const dialog = page.getByTestId('workspace-dialog')
	await dialog.getByTestId('workspace-name').fill('Journal')
	await dialog.getByTestId('workspace-kind-database').click()
	await dialog.getByTestId('workspace-done').click()

	// It opens on its first folder in the list pane, with the welcome note open as the page.
	await expect(page.getByTestId('workspace-switcher')).toContainText('Journal')
	await expect(page.getByTestId('notes-list')).toContainText('Notes')
	await expect(openNote(page)).toContainText('kept in a database in this browser')
	await expect(listed(page)).toHaveCount(1)

	// What's typed is kept in the note's record, and the note is open again after a reload.
	await openNote(page).click()
	await page.keyboard.press('ControlOrMeta+End')
	await page.keyboard.type('\nDear diary.')
	await expect(openNote(page)).toContainText('Dear diary.')
	await page.waitForTimeout(1500)
	await page.reload()
	await expect(openNote(page)).toContainText('Dear diary.')

	// New Note adds a note to the folder the list shows and opens it.
	await page.getByTestId('new-note').click()
	await expect(listed(page)).toHaveCount(2)
	await expect(page.getByTestId('row-page')).not.toContainText('Dear diary.')
	await page.keyboard.type('Shopping')
	await page.keyboard.press('Enter')
	await expect(listed(page).filter({ hasText: 'Shopping' })).toHaveCount(1)

	// A second folder, and All Notes lists every folder's notes.
	await page.getByTestId('folder-add').click()
	await page.getByRole('textbox', { name: /^Name of/ }).fill('Ideas')
	await page.keyboard.press('Enter')
	await expect(page.getByTestId('page-tree').getByText('Ideas')).toBeVisible()
	await page.getByTestId('page-tree').getByText('Ideas').click()
	await expect(listed(page)).toHaveCount(0)
	await page.getByTestId('notes-all').click()
	await expect(listed(page)).toHaveCount(2)
	await listed(page).filter({ hasText: 'Welcome' }).click()
	await expect(openNote(page)).toContainText('Dear diary.')

	// A note's bar has Bookmark and Focus Mode (no Previous and Next), and its properties aren't under its title.
	await expect(page.getByTestId('focus-button')).toBeVisible()
	await expect(page.getByTestId('row-page').getByTestId('page-properties')).toHaveCount(0)
	await expect(page.getByTestId('row-page').getByRole('button', { name: 'Next' })).toHaveCount(0)
	await page.getByTestId('bookmark').click()
	await page.getByTestId('notes-bookmarks').click()
	await expect(listed(page)).toHaveCount(1)
	await expect(listed(page)).toContainText('Welcome')

	// The sidebar lists the notes' tags; one shows its notes. The list has Sort.
	await page.getByTestId('notes-tag').filter({ hasText: 'welcome' }).click()
	await expect(listed(page)).toHaveCount(1)
	await expect(page.getByTestId('notes-list').getByTestId('sort-notes')).toBeVisible()

	// Move to: the note goes to another folder with its text and tags, and its tab and bookmark follow.
	await listed(page).first().click({ button: 'right' })
	await page.getByTestId('row-menu-move').click()
	await page.getByTestId('row-menu-move-to').filter({ hasText: 'Ideas' }).click()
	await page.getByTestId('page-tree').getByText('Ideas').click()
	await expect(listed(page)).toHaveCount(1)
	await expect(listed(page)).toContainText('welcome')
	await expect(openNote(page)).toContainText('Dear diary.')
	await page.getByTestId('notes-bookmarks').click()
	await expect(listed(page)).toHaveCount(1)

	// A folder inside a folder.
	await page.getByTestId('page-tree').getByText('Ideas').click({ button: 'right' })
	await page.getByTestId('page-menu-folder-inside').click()
	await page.getByRole('textbox', { name: /^Name of/ }).fill('Later')
	await page.keyboard.press('Enter')
	await expect(page.getByTestId('page-tree').getByText('Later')).toBeVisible()

	// Focus Mode: the notes list steps away with the sidebar, and comes back.
	await page.getByTestId('focus-button').click()
	// (A shut pane keeps what's in it, inert, at no width.)
	await expect(page.locator('[inert] [data-testid="notes-list"]')).toHaveCount(1)
	await page.keyboard.press('ControlOrMeta+Shift+M')
	await expect(page.locator('[inert] [data-testid="notes-list"]')).toHaveCount(0)
	await expect(page.getByTestId('notes-list')).toBeInViewport()

	// The note's bar hides and shows the notes list (where a Block Tree has Back and Forward).
	await expect(page.getByTestId('page-back')).toHaveCount(0)
	await page.getByTestId('notes-toggle').click()
	await expect(page.locator('[inert] [data-testid="notes-list"]')).toHaveCount(1)
	await page.getByTestId('notes-toggle').click()
	await expect(page.locator('[inert] [data-testid="notes-list"]')).toHaveCount(0)

	// A database is a folder set up for something else: Tasks comes with Status, a board and a calendar.
	// It shows in the list pane as a folder does, with its views as tabs, and a row opens beside it.
	await page.getByTestId('page-add').click()
	await page.getByTestId('database-add-tasks').click()
	await expect(page.getByTestId('notes-list')).toContainText('Tasks')
	await expect(page.getByTestId('notes-list').getByTestId('view-tabs')).toBeVisible()
	await expect(page.getByTestId('database-page')).toHaveCount(0)
	await expect(openNote(page)).toContainText('Dear diary.')
	await page.getByTestId('new-note').click()
	await expect(page.getByTestId('row-page')).toBeVisible()
	await expect(page.getByTestId('row-page').getByTestId('bookmark')).toHaveCount(0)
	// Expand Pane: this list gets the wide pane, and a folder keeps the narrow one.
	const paneWidth = async () => (await page.locator('[data-parasol-dock][data-side="start"] > div').first().boundingBox())!.width
	expect(await paneWidth()).toBeLessThan(400)
	await page.getByTestId('list-wide').click()
	await expect.poll(paneWidth).toBeGreaterThan(600)
	// (A new row's name is still being typed in the table: a press elsewhere would only end that.)
	await page.keyboard.press('Escape')
	await page.getByTestId('page-tree').getByText('Ideas').click()
	await expect.poll(paneWidth).toBeLessThan(400)

	// Search Notes (⌘P) finds a note by its name and opens it; the note has a status bar with its word count.
	await page.keyboard.press('ControlOrMeta+p')
	await page.keyboard.type('welc')
	await page.getByRole('option').filter({ hasText: 'Welcome' }).first().click()
	const note = page.getByTestId('row-page')
	await expect(note.getByTestId('page-title')).toHaveValue('Welcome')
	await expect(note.getByText(/\d+ words/)).toBeVisible()
	// By its text too, with the line it's in beside the list.
	await page.keyboard.press('ControlOrMeta+p')
	await page.keyboard.type('dear di')
	await expect(page.getByRole('option')).toHaveCount(1)
	await expect(page.getByRole('option')).toContainText('Welcome')
	await expect(page.locator('.parasol-palette')).toContainText('Dear diary.')
	await page.keyboard.press('Enter')
	await expect(page.getByRole('option')).toHaveCount(0)
	await expect(note.getByTestId('page-title')).toHaveValue('Welcome')
	// Paper Mode's desk, right-clicked beside the sheet, has the desk's menu, as a Markdown note's.
	await page.keyboard.press('ControlOrMeta+Alt+p')
	await expect(note.locator('.dv-desk')).toHaveCount(1)
	const sheet = (await note.locator('.dv-page').boundingBox())!
	await page.mouse.click(sheet.x + 10, sheet.y + 300, { button: 'right' })
	await expect(page.getByTestId('desk-menu-background')).toBeVisible()
	await page.getByTestId('desk-menu-off').click()
	await expect(note.locator('.dv-desk')).toHaveCount(0)

	// A second tab has the same vault, through the first.
	await page.waitForTimeout(1000)
	const other = await context.newPage()
	other.on('pageerror', (e) => errors.push(e.message))
	await other.setViewportSize({ width: 1440, height: 900 })
	await other.goto('/')
	await other.getByTestId('notes-all').click()
	await expect(listed(other)).toHaveCount(2)

	// My Notes is still there, as it was.
	await other.getByTestId('workspace-switcher').click()
	await other.getByTestId('workspace-item').filter({ hasText: 'My Notes' }).click()
	await expect(other.getByTestId('workspace-switcher')).toContainText('My Notes')
	await expect(activePage(other)).toContainText('plain Markdown files')
	// The writing timer starts from the status bar, as in a Markdown workspace (last: a running timer asks a tab opened after it whether to continue).
	await note.getByTestId('status-timer-start').click()
	await expect(note.getByTestId('status-timer-start')).toHaveCount(0)
	await expect(note.getByTestId('status-timer')).toBeVisible()
	expect(errors).toEqual([])
})

test('Download Backup saves a database workspace as a .parasol file, and Restore from Backup brings it back as a new one', async ({ page }) => {
	test.setTimeout(60_000)
	const errors: string[] = []
	page.on('pageerror', (e) => errors.push(e.message))
	await page.setViewportSize({ width: 1440, height: 900 })
	await page.goto('/')
	await page.getByTestId('welcome-private').click()
	await expect(activePage(page)).toBeVisible()

	await page.getByTestId('workspace-switcher').click()
	await page.getByTestId('workspace-new').click()
	const dialog = page.getByTestId('workspace-dialog')
	await dialog.getByTestId('workspace-name').fill('Journal')
	await dialog.getByTestId('workspace-kind-database').click()
	await dialog.getByTestId('workspace-done').click()
	await expect(openNote(page)).toContainText('kept in a database in this browser')
	await openNote(page).click()
	await page.keyboard.press('ControlOrMeta+End')
	await page.keyboard.type('\nKept in the backup.')
	// The workspace's sources (Settings › Sources) are its own, so the backup has them too.
	await page.keyboard.press('Meta+,')
	await page.getByRole('dialog').getByText('Sources', { exact: true }).first().click()
	await page.getByTestId('source-tabler').click()
	await page.keyboard.press('Escape')
	await page.waitForTimeout(1000)

	// Download Backup: one file, named for the workspace and the day.
	await page.getByTestId('workspace-switcher').click()
	const saving = page.waitForEvent('download')
	await page.getByTestId('workspace-backup').click()
	const download = await saving
	expect(download.suggestedFilename()).toMatch(/^Journal \d{4}-\d{2}-\d{2}\.parasol$/)
	const backup = { name: download.suggestedFilename(), mimeType: 'application/octet-stream', buffer: readFileSync(await download.path()) }

	// A file that isn't a backup is refused, and nothing is added.
	await page.getByTestId('workspace-restore-file').setInputFiles({ name: 'Notes.parasol', mimeType: 'application/octet-stream', buffer: Buffer.from('not a database') })
	await expect(page.locator('[data-toast-title]', { hasText: 'isn’t a Parasol Writer backup' })).toBeVisible()
	await page.getByTestId('workspace-switcher').click()
	await expect(page.getByTestId('workspace-item')).toHaveCount(2)
	await page.keyboard.press('Escape')

	// Restore from Backup: a new workspace beside the first, with its notes.
	await page.getByTestId('workspace-restore-file').setInputFiles(backup)
	await expect(page.getByTestId('workspace-switcher')).toContainText('Journal 2')
	await listed(page).filter({ hasText: 'Welcome' }).click()
	await expect(openNote(page)).toContainText('Kept in the backup.')
	await page.keyboard.press('Meta+,')
	await page.getByRole('dialog').getByText('Sources', { exact: true }).first().click()
	await expect(page.getByTestId('source-tabler')).toBeChecked()
	await page.keyboard.press('Escape')

	// Removing a database workspace deletes its notes; the one it came from keeps its own.
	await page.getByTestId('workspace-switcher').click()
	await page.getByTestId('workspace-remove').click()
	await expect(page.getByTestId('workspace-remove-ask')).toContainText('deleted from this browser')
	await page.getByTestId('workspace-remove-go').click()
	await expect(page.getByTestId('workspace-switcher')).not.toContainText('Journal 2')
	await switchTo(page, 'Journal')
	await expect(openNote(page)).toContainText('Kept in the backup.')
	expect(errors).toEqual([])
})

test('a first visit picks what the workspace is built on: Notes is made in this browser, with no second step', async ({ page }) => {
	await page.setViewportSize({ width: 1280, height: 800 })
	await page.goto('/')
	// Markdown Files is picked to start, with its two ways to keep notes under the cards.
	await expect(page.getByTestId('welcome-first')).toBeVisible()
	await expect(page.getByTestId('workspace-kind-markdown')).toHaveAttribute('aria-checked', 'true')
	await expect(page.getByTestId('welcome-private')).toBeVisible()
	await page.getByTestId('workspace-kind-database').click()
	await expect(page.getByTestId('welcome-private')).toHaveCount(0)
	await page.getByTestId('welcome-create').click()
	// The one workspace is now a Notes workspace: its list pane and welcome note.
	await expect(page.getByTestId('notes-list')).toBeVisible({ timeout: 15000 })
	await expect(page.getByTestId('workspace-switcher')).toContainText('My Notes')
})

test('a folder that can’t be read says so, and nothing is written over what it has', async ({ page }) => {
	// Asked to, the vault's worker answers a folder's read with an error.
	await page.addInitScript(() => {
		const post = Worker.prototype.postMessage
		Worker.prototype.postMessage = function (this: Worker, m: { type?: string; id?: number; call?: { op: string; args: unknown[] } }, ...rest: unknown[]) {
			if (sessionStorage.getItem('fail-reads') && m?.type === 'call' && m.call?.op === 'openDb')
				return void queueMicrotask(() => this.onmessage?.(new MessageEvent('message', { data: { type: 'result', id: m.id, ok: false, message: 'Can’t be read' } })))
			return (post as (...all: unknown[]) => void).call(this, m, ...rest)
		} as typeof post
	})
	await page.goto('/')
	await page.getByTestId('workspace-kind-database').click()
	await page.getByTestId('welcome-create').click()
	await expect(openNote(page)).toContainText('kept in a database in this browser', { timeout: 15000 })
	await openNote(page).click()
	await page.keyboard.press('ControlOrMeta+End')
	await page.keyboard.type(' Still here.')
	await page.waitForTimeout(1500)

	await page.evaluate(() => sessionStorage.setItem('fail-reads', '1'))
	await page.reload()
	const said = page.locator('[data-parasol-toast]').filter({ hasText: 'Couldn’t open “Notes”' })
	await expect(said).toBeVisible({ timeout: 15000 })
	// A new note there would have been saved over the folder.
	await page.getByTestId('new-note').first().click({ timeout: 3000 }).catch(() => {})
	await page.waitForTimeout(1500)

	await page.evaluate(() => sessionStorage.removeItem('fail-reads'))
	page.on('dialog', (d) => void d.accept())
	await said.getByRole('button', { name: 'Reload' }).click()
	await expect(listed(page)).toHaveCount(1, { timeout: 15000 })
	await listed(page).first().click()
	await expect(openNote(page)).toContainText('Still here.')
})
