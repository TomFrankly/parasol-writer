/**
 * What is in each menu, once for every type of workspace: a note's, a folder's or page's, a file's,
 * a tag's, and a page's ⋯ menu. Each type passes what it can do, and a row with nothing to do isn't
 * there. MenuRows.svelte draws the rows in a dropdown or a right-click menu, and the phone app's
 * card takes the same ones (native-cards.ts).
 *
 * Rows next to each other with the same `group` sit together, with a line before the next group.
 */
import type { IconValue } from '@parasolui/ui/icon-value'
import type { MenuRow } from '../phone/native-cards'

type Run = () => void
/** A folder a note can move to. */
export type MoveTo = { id: string; label: string; icon: IconValue; run: Run }
export type Bookmark = { on: boolean; toggle: Run }

/** Text for deleting a row that goes to the Trash (ViewHost's `deleteWords`). */
export const TRASH_WORDS = { label: 'Move to Trash', done: (what: string) => `Moved ${what} to the Trash` }

/** A row, or none where there is nothing to run. */
const row = (at: Omit<MenuRow, 'run'>, run: Run | undefined): MenuRow[] => (run ? [{ ...at, run }] : [])

export const bookmarkRow = (mark: Bookmark, group = 'bookmark'): MenuRow => ({ id: 'bookmark', label: mark.on ? 'Remove Bookmark' : 'Bookmark', icon: mark.on ? 'bookmark-x' : 'bookmark', group, run: mark.toggle })
export const newTabRow = (run: Run | undefined, group = 'open') => row({ id: 'new-tab', label: 'Open in New Tab', icon: 'app-window', group }, run)
export const duplicateRow = (run: Run | undefined, group: string, disabled = false) => row({ id: 'duplicate', label: 'Duplicate', icon: 'copy', group, disabled }, run)
export const trashRow = (run: Run | undefined) => row({ id: 'trash', label: 'Move to Trash', icon: 'trash-2', group: 'trash', destructive: true }, run)
export const exportRow = (run: Run | undefined, group: string) => row({ id: 'export', label: 'Export as Markdown', icon: 'download', group }, run)
/** Move to, with the folders in a submenu; off where there is only the one. */
export const moveRow = (to: MoveTo[] | undefined, group: string): MenuRow[] =>
	to ? [{ id: 'move', label: 'Move to', icon: 'folder-input', group, disabled: !to.length, items: to.map((f) => ({ id: `move:${f.id}`, label: f.label, icon: 'folder', picture: f.icon, run: f.run })) }] : []
/** Move to…, which asks where: a page can go inside any other. */
export const askMoveRow = (run: Run | undefined, group: string) => row({ id: 'move', label: 'Move to…', icon: 'corner-up-right', group }, run)

/** A note in a list or a tree. */
export function noteRows(a: { newTab?: Run; bookmark?: Bookmark; rename?: Run; duplicate?: Run; moveTo?: MoveTo[]; trash?: Run; /** Its folder can't be written yet. */ locked?: boolean }): MenuRow[] {
	return [
		...newTabRow(a.newTab),
		...(a.bookmark ? [bookmarkRow(a.bookmark, 'note')] : []),
		...row({ id: 'rename', label: 'Rename', icon: 'pencil', shortcut: 'F2', group: 'note', disabled: a.locked }, a.rename),
		...duplicateRow(a.duplicate, 'note', a.locked),
		...moveRow(a.moveTo, 'move'),
		...trashRow(a.trash),
	]
}

/** A folder, a page or a database in the sidebar. */
export function treeRows(a: {
	open?: Run
	newTab?: Run
	newFolder?: Run
	rename?: Run
	icon?: Run
	duplicate?: Run
	favorite?: Bookmark
	askMove?: Run
	importNotes?: Run
	exportNotes?: Run
	/** Rows only one type has. */
	more?: MenuRow[]
	/** Asks the browser to let a folder on disk be written. */
	unlock?: Run
	close?: Run
	trash?: Run
}): MenuRow[] {
	return [
		...row({ id: 'open', label: 'Open', icon: 'file-text', group: 'open' }, a.open),
		...newTabRow(a.newTab),
		...row({ id: 'new-folder', label: 'New Folder', icon: 'folder-plus', group: 'edit' }, a.newFolder),
		...row({ id: 'rename', label: 'Rename', icon: 'pencil', shortcut: 'F2', group: 'edit' }, a.rename),
		...row({ id: 'icon', label: 'Change Icon', icon: 'smile', group: 'edit' }, a.icon),
		...duplicateRow(a.duplicate, 'edit'),
		...(a.favorite ? [{ id: 'favorite', label: a.favorite.on ? 'Remove from Favorites' : 'Add to Favorites', icon: 'star', group: 'edit', run: a.favorite.toggle }] : []),
		...askMoveRow(a.askMove, 'edit'),
		...(a.more ?? []),
		...row({ id: 'import', label: 'Import Notes…', icon: 'file-up', group: 'files' }, a.importNotes),
		...exportRow(a.exportNotes, 'files'),
		...row({ id: 'unlock', label: 'Allow Editing…', icon: 'lock', group: 'close' }, a.unlock),
		...row({ id: 'close', label: 'Close Folder', icon: 'x', group: 'close' }, a.close),
		...trashRow(a.trash),
	]
}

/** A file that isn't a note, in a list or a tree. It has no Trash: Delete… asks first. */
export function fileRows(a: { newTab?: Run; copyLink: Run; download?: Run; remove?: Run; locked?: boolean }): MenuRow[] {
	return [
		...newTabRow(a.newTab, 'file'),
		...row({ id: 'copy-link', label: 'Copy Link', icon: 'link', group: 'file' }, a.copyLink),
		...row({ id: 'download', label: 'Download', icon: 'download', group: 'file' }, a.download),
		...row({ id: 'delete', label: 'Delete…', icon: 'trash-2', group: 'delete', destructive: true, disabled: a.locked }, a.remove),
	]
}

export const tagRows = (a: { show: Run; icon: Run }): MenuRow[] => [
	{ id: 'show', label: 'Show Notes', icon: 'hash', group: 'tag', run: a.show },
	{ id: 'icon', label: 'Change Icon', icon: 'smile', group: 'tag', run: a.icon },
]
