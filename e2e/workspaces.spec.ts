import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";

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

test('a database workspace keeps its notes in this browser, and every tab has it, through the first', async ({ page, context }) => {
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

	// It opens straight into its vault: no first screen to pick where notes go.
	await expect(page.getByTestId('workspace-switcher')).toContainText('Journal')
	await expect(activePage(page)).toContainText('kept in a database in this browser')

	// What's typed is kept in the database, through a reload.
	await activePage(page).click()
	await page.keyboard.press('ControlOrMeta+End')
	await page.keyboard.type('\nDear diary.')
	await expect(activePage(page)).toContainText('Dear diary.')
	await page.waitForTimeout(1500)
	await page.reload()
	await expect(activePage(page)).toContainText('Dear diary.')

	// A second tab has the same vault, through the first: what one types, the other shows.
	const other = await context.newPage()
	other.on('pageerror', (e) => errors.push(e.message))
	await other.setViewportSize({ width: 1440, height: 900 })
	await other.goto('/')
	await expect(activePage(other)).toContainText('Dear diary.')
	await activePage(other).click()
	await other.keyboard.press('ControlOrMeta+End')
	await other.keyboard.type(' Second tab.')
	await expect(activePage(page)).toContainText('Second tab.', { timeout: 10_000 })

	// The first tab closes: the second opens the database itself and goes on.
	await page.close()
	await other.keyboard.type(' After.')
	await other.waitForTimeout(1500)
	await other.reload()
	await expect(activePage(other)).toContainText('Second tab. After.')

	// My Notes is still there, as it was.
	await other.getByTestId('workspace-switcher').click()
	await other.getByTestId('workspace-item').filter({ hasText: 'My Notes' }).click()
	await expect(other.getByTestId('workspace-switcher')).toContainText('My Notes')
	await expect(activePage(other)).toContainText('plain Markdown files')
	expect(errors).toEqual([])
})

test('Download Backup saves a database workspace as a .parasol file, and Restore from Backup brings it back as a new one', async ({ page }) => {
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
	await expect(activePage(page)).toContainText('kept in a database in this browser')
	await activePage(page).click()
	await page.keyboard.press('ControlOrMeta+End')
	await page.keyboard.type('\nKept in the backup.')

	// Download Backup: one file, named for the workspace and the day.
	await page.getByTestId('workspace-switcher').click()
	const saving = page.waitForEvent('download')
	await page.getByTestId('workspace-backup').click()
	const download = await saving
	expect(download.suggestedFilename()).toMatch(/^Journal \d{4}-\d{2}-\d{2}\.parasol$/)
	const backup = { name: download.suggestedFilename(), mimeType: 'application/octet-stream', buffer: readFileSync(await download.path()) }

	// A file that isn't a backup is refused, and nothing is added.
	await page.getByTestId('workspace-restore-file').setInputFiles({ name: 'Notes.parasol', mimeType: 'application/octet-stream', buffer: Buffer.from('not a database') })
	await expect(page.getByText('isn’t a Parasol Writer backup')).toBeVisible()
	await page.getByTestId('workspace-switcher').click()
	await expect(page.getByTestId('workspace-item')).toHaveCount(2)
	await page.keyboard.press('Escape')

	// Restore from Backup: a new workspace beside the first, with its notes.
	await page.getByTestId('workspace-restore-file').setInputFiles(backup)
	await expect(page.getByTestId('workspace-switcher')).toContainText('Journal 2')
	await expect(activePage(page)).toContainText('Kept in the backup.')

	// Removing a database workspace deletes its notes; the one it came from keeps its own.
	await page.getByTestId('workspace-switcher').click()
	await page.getByTestId('workspace-remove').click()
	await expect(page.getByTestId('workspace-remove-ask')).toContainText('deleted from this browser')
	await page.getByTestId('workspace-remove-go').click()
	await expect(page.getByTestId('workspace-switcher')).not.toContainText('Journal 2')
	await switchTo(page, 'Journal')
	await expect(activePage(page)).toContainText('Kept in the backup.')
	expect(errors).toEqual([])
})
