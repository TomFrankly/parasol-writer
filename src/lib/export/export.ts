/**
 * Export: one note as its Markdown file, a folder or every note (and picture) as one zip, folders
 * kept. Works the same whether the notes live in a folder on disk or in this browser.
 *
 * On a touch screen (a phone, a tablet) the file goes to the system's share sheet when the browser
 * has one (Web Share with files), so it can be saved to Files or sent to Notes or Mail; a download
 * in an installed iPhone app only opens a preview. Elsewhere, and when sharing isn't there, it
 * downloads.
 */
import { splitId, type Workspace } from '../workspace/workspace.svelte'
import type { RootFS } from '../fs/types'
import { zip, type ZipFile } from './zip'

/** How an export left: downloaded, shared, the share sheet closed, or waiting for a tap (the browser wants a fresh one to share). */
export type Sent = 'downloaded' | 'shared' | 'cancelled' | { tap: () => Promise<Sent> }

/** Hands the browser a file to save. */
export function download(blob: Blob, name: string) {
	const url = URL.createObjectURL(blob)
	const a = document.createElement('a')
	a.href = url
	a.download = name
	document.body.append(a)
	a.click()
	a.remove()
	setTimeout(() => URL.revokeObjectURL(url), 1000)
}

const touch = () => typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches

/** Whether the share sheet can take this file. */
export function canShareFile(file: File): boolean {
	return touch() && typeof navigator.share === 'function' && typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] })
}

/**
 * Hands the file on: the share sheet on a touch screen that has one, else a download. When the
 * browser says the click is too long ago to share (the files took a while to gather), it returns
 * `tap`, to run from a button the person taps.
 */
export async function deliver(blob: Blob, name: string): Promise<Sent> {
	const file = new File([blob], name, { type: blob.type })
	if (!canShareFile(file)) {
		download(blob, name)
		return 'downloaded'
	}
	const share = async (): Promise<Sent> => {
		try {
			await navigator.share({ files: [file], title: name })
			return 'shared'
		} catch (e) {
			const why = (e as DOMException).name
			if (why === 'AbortError') return 'cancelled'
			if (why === 'NotAllowedError') return { tap: share }
			download(blob, name)
			return 'downloaded'
		}
	}
	return share()
}

const today = () => {
	const d = new Date()
	return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/** Saves a note as its .md file. */
export async function exportNote(ws: Workspace, id: string): Promise<Sent | null> {
	const note = ws.notes.find((n) => n.id === id)
	if (!note) return null
	const { text } = await ws.fsOf(id).read(note.path)
	return deliver(new Blob([text], { type: 'text/markdown' }), `${note.title || 'Untitled'}.md`)
}

/** Every file under `path` in a root, skipping the app's own (trash, versions) and hidden ones; named from `prefix`. */
async function filesUnder(fs: RootFS, path: string, prefix: string, out: ZipFile[]) {
	let entries
	try {
		entries = await fs.list(path)
	} catch {
		return
	}
	for (const e of entries) {
		if (e.name.startsWith('.') || e.name === 'node_modules') continue
		const p = path ? `${path}/${e.name}` : e.name
		const named = prefix ? `${prefix}/${e.name}` : e.name
		if (e.kind === 'directory') await filesUnder(fs, p, named, out)
		else {
			const blob = await fs.readBytes(p)
			out.push({ path: named, data: new Uint8Array(await blob.arrayBuffer()), modified: (blob as File).lastModified || undefined })
		}
	}
}

/** Every file under each folder the app has open, skipping its own (trash, versions) and hidden ones. */
export async function allFiles(ws: Workspace): Promise<ZipFile[]> {
	const out: ZipFile[] = []
	const many = ws.roots.filter((r) => r.fs).length > 1
	for (const root of ws.roots) if (root.fs) await filesUnder(root.fs, '', many ? root.name : '', out)
	return out
}

/** Saves every note as one zip. Returns how many files it holds, and how it left. */
export async function exportAll(ws: Workspace): Promise<{ count: number; sent: Sent }> {
	const files = await allFiles(ws)
	return { count: files.length, sent: await deliver(zip(files), `parasol-writer-export-${today()}.zip`) }
}

/** Saves one folder (and the folders in it) as a zip named for it. */
export async function exportFolder(ws: Workspace, folderId: string): Promise<{ count: number; sent: Sent }> {
	const folder = ws.folders.find((f) => f.id === folderId)
	const out: ZipFile[] = []
	await filesUnder(ws.fsOf(folderId), splitId(folderId).path, '', out)
	return { count: out.length, sent: await deliver(zip(out), `${folder?.name || 'Notes'}.zip`) }
}
