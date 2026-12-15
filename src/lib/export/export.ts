/**
 * Export: one note as its Markdown file, or every note (and picture) in every folder as one zip,
 * folders kept. Works the same whether the notes live in a folder on disk or in this browser.
 */
import type { Workspace } from '../workspace/workspace.svelte'
import { zip, type ZipFile } from './zip'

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

const today = () => {
	const d = new Date()
	return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/** Saves a note as its .md file. */
export async function exportNote(ws: Workspace, id: string) {
	const note = ws.notes.find((n) => n.id === id)
	if (!note) return
	const { text } = await ws.fsOf(id).read(note.path)
	download(new Blob([text], { type: 'text/markdown' }), `${note.title || 'Untitled'}.md`)
}

/** Every file under each folder the app has open, skipping its own (trash, versions) and hidden ones. */
export async function allFiles(ws: Workspace): Promise<ZipFile[]> {
	const out: ZipFile[] = []
	const many = ws.roots.filter((r) => r.fs).length > 1
	for (const root of ws.roots) {
		const fs = root.fs
		if (!fs) continue
		const walk = async (path: string) => {
			let entries
			try {
				entries = await fs.list(path)
			} catch {
				return
			}
			for (const e of entries) {
				if (e.name.startsWith('.') || e.name === 'node_modules') continue
				const p = path ? `${path}/${e.name}` : e.name
				if (e.kind === 'directory') await walk(p)
				else {
					const blob = await fs.readBytes(p)
					out.push({ path: many ? `${root.name}/${p}` : p, data: new Uint8Array(await blob.arrayBuffer()), modified: (blob as File).lastModified || undefined })
				}
			}
		}
		await walk('')
	}
	return out
}

/** Saves every note as one zip. Returns how many files it holds. */
export async function exportAll(ws: Workspace): Promise<number> {
	const files = await allFiles(ws)
	download(zip(files), `parasol-writer-export-${today()}.zip`)
	return files.length
}
