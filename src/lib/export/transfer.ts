/**
 * Import and Export as the app runs them (the command bar, Settings, a folder's menu): the work in
 * import.ts and export.ts, then a toast that says what happened. An export the browser wants a
 * fresh tap to share (the files took a while to gather) gets a Share button on its toast.
 */
import { toaster } from '../../toaster'
import type { Workspace } from '../workspace/workspace.svelte'
import { exportAll, exportFolder, exportNote, type Sent } from './export'
import { importInto, pickFiles } from './import'
import { keptHere } from '../place'

const plural = (n: number, one: string) => `${n} ${n === 1 ? one : `${one}s`}`

/** Where Import puts notes when no folder is named: the folder shown, else the first that can be written. */
export function importTarget(ws: Workspace): string | null {
	const can = (id: string | null | undefined) => !!id && !!ws.rootOf(id)?.fs
	if (ws.inFolder && can(ws.folder)) return ws.folder
	return ws.folders.find((f) => f.parent === null && can(f.id))?.id ?? null
}

/** Says how an export went: done, or a Share… button when the browser needs a tap first. */
export function sent(s: Sent | null, done: string) {
	if (!s || s === 'cancelled') return
	if (typeof s === 'object') {
		toaster.show({ id: 'export-share', status: 'info', title: 'Your export is ready', duration: Infinity, action: { label: 'Share…', onClick: () => void s.tap().then((again) => sent(again, done)) } })
		return
	}
	toaster.success(done)
}

export async function exportNoteNow(ws: Workspace, id: string | null) {
	if (!id) return
	try {
		sent(await exportNote(ws, id), 'Exported the note')
	} catch (e) {
		toaster.error((e as Error).message)
	}
}

export async function exportAllNow(ws: Workspace) {
	try {
		const { count, sent: s } = await exportAll(ws)
		sent(s, `Exported ${plural(count, 'file')}`)
	} catch (e) {
		toaster.error((e as Error).message)
	}
}

export async function exportFolderNow(ws: Workspace, folderId: string) {
	try {
		const { count, sent: s } = await exportFolder(ws, folderId)
		sent(s, `Exported ${plural(count, 'file')}`)
	} catch (e) {
		toaster.error((e as Error).message)
	}
}

/** Asks for Markdown files or zips, and brings them into the folder (or the one Import picks). */
export async function importNow(ws: Workspace, folderId: string | null = importTarget(ws)) {
	if (!folderId) {
		toaster.error(`Open a folder or keep notes ${keptHere()} first.`)
		return
	}
	const files = await pickFiles()
	if (!files.length) return
	try {
		const { notes, files: other } = await importInto(ws, folderId, files)
		const name = ws.folders.find((f) => f.id === folderId)?.name
		if (!notes && !other) toaster.error('There were no notes in that file.')
		else toaster.success(`Imported ${plural(notes, 'note')}${other ? ` and ${plural(other, 'file')}` : ''}${name ? ` into ${name}` : ''}`)
		ws.pickFolder(folderId)
	} catch (e) {
		toaster.error((e as Error).message)
	}
}

/** Notes for this window only (a private window): said once, with Export All at hand. */
export function warnTemporary(ws: Workspace) {
	toaster.show({
		id: 'temporary-notes',
		status: 'warning',
		title: 'These notes aren’t saved',
		description: 'They’re kept in this window only. Export them before you close it.',
		duration: Infinity,
		action: { label: 'Export All', keepOpen: true, onClick: () => void exportAllNow(ws) },
	})
}
