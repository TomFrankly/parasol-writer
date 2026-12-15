/**
 * Commands an app sends to a page on screen, for what the page itself offers from its header: open
 * its icon's picker ("Add icon", "Change icon"), its cover's picker ("Add cover", "Change cover"),
 * or its cover's framing editor ("Reposition"), or put the caret in its title ('title': a page just
 * made, Notion's "Add a page inside", is named first). An app's menus and command bar run them as
 * actions (Notion's words) and the page (PageShell) answers as if its own control had been pressed.
 *
 *   sendPageCommand('icon', rowId)      // the page of row `rowId`, else the page on screen
 *
 * True when a page took it (it has that control and it can be changed there).
 */
export type PageCommand = 'icon' | 'cover' | 'reposition' | 'title'

/** The event a page listens for on its own element. */
export const PAGE_COMMAND = 'parasol-page-command'

export type PageCommandDetail = { command: PageCommand; taken: boolean }

/** The page shown for `page` (a row id; PageShell's `page`), else the last page on screen. */
export function pageElement(page?: string, root: ParentNode = document): HTMLElement | null {
	const all = [...root.querySelectorAll<HTMLElement>('article.dv-page')]
	if (page !== undefined) {
		const hit = all.find((el) => el.dataset.page === page)
		if (hit) return hit
	}
	return all.at(-1) ?? null
}

/** Sends a command to a page; true when it took it. */
export function sendPageCommand(command: PageCommand, page?: string, root: ParentNode = document): boolean {
	const el = pageElement(page, root)
	if (!el) return false
	const detail: PageCommandDetail = { command, taken: false }
	el.dispatchEvent(new CustomEvent(PAGE_COMMAND, { detail }))
	return detail.taken
}
