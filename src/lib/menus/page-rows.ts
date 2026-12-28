/** The open page's ⋯ menu, the same for a Markdown file, a note, a database's row and a Block Tree's page. */
import type { PageTextStore } from '@parasolui/ui/writing'
import type { MenuRow } from '../phone/native-cards'
import { contentsRow, textRows, timerRows } from '../phone/page-card.svelte'
import { askMoveRow, bookmarkRow, duplicateRow, exportRow, moveRow, newTabRow, trashRow, type Bookmark, type MoveTo } from './rows'

/** What the app does for a page (App.svelte sets it): its writing modes' rows, the Teleprompter and Print. */
export const pageTools: { modes: (id: string, phone: boolean) => MenuRow[]; teleprompter: { run: (id: string) => void; shortcut?: string | string[] }; print: (id: string) => void; paperBackground: (id: string) => void } = {
	modes: () => [],
	teleprompter: { run: () => {} },
	print: () => {},
	paperBackground: () => {},
}

export type PageActions = {
	id: string
	/** Where the page's own font, size and width are kept (this browser when left out). */
	store?: PageTextStore
	/** Text Width is one setting for every page. */
	appWidth?: boolean
	/** A phone only: a wide window has it in the page's bar. */
	bookmark?: Bookmark
	/** Shown beside or over another page: a quick look, with no writing modes. */
	peek?: boolean
	newTab?: () => void
	duplicate?: () => void
	/** The folders it can move to, or what asks where. */
	moveTo?: MoveTo[]
	askMove?: () => void
	/** A database's row: its database. */
	openDatabase?: () => void
	exportPage?: () => void
	trash?: () => void
}

export function pageRows(a: PageActions, phone: boolean): MenuRow[] {
	return [
		...(phone && a.bookmark ? [bookmarkRow(a.bookmark)] : []),
		...newTabRow(a.newTab),
		...textRows(a.id, a.store, a.appWidth),
		...(a.peek
			? []
			: [
					...pageTools.modes(a.id, phone),
					{ id: 'teleprompter', testid: 'writing-teleprompter', label: 'Teleprompter', icon: 'presentation', group: 'timer', shortcut: pageTools.teleprompter.shortcut, run: () => pageTools.teleprompter.run(a.id) },
					...timerRows(),
				]),
		...duplicateRow(a.duplicate, 'page'),
		...moveRow(a.moveTo, 'page'),
		...askMoveRow(a.askMove, 'page'),
		...(a.openDatabase ? [{ id: 'database', label: 'Open Database', icon: 'database', group: 'page', run: a.openDatabase }] : []),
		...exportRow(a.exportPage, 'page'),
		...(a.peek ? [] : [{ id: 'print', label: 'Print…', icon: 'printer', group: 'page', run: () => pageTools.print(a.id) }]),
		contentsRow('page'),
		...trashRow(a.trash),
	]
}
