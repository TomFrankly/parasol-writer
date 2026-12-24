/**
 * Import: Markdown files, or zips of them (an Export, another app's), into a folder. A zip's
 * folders come along as folders, and its pictures and other files beside the notes. Nothing is
 * overwritten: a name already taken gets a number ("Trip 2.md"), as a new note's does. A .txt
 * file comes in as a note (.md). Hidden files and a Mac zip's __MACOSX folder are left out.
 *
 * This is how notes get onto a phone, which can't open a folder.
 */
import { freeName, safeName } from '../fs/names'
import { baseName, join, parentOf, type RootFS } from '../fs/types'
import { splitId, type Workspace } from '../workspace/workspace.svelte'

/** What the file picker takes. */
export const IMPORT_ACCEPT = '.md,.markdown,.txt,.zip,text/markdown,text/plain,application/zip'

export type Imported = { notes: number; files: number }

type Incoming = { path: string; data: Uint8Array | string }

const MIME: Record<string, string> = {
	png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', avif: 'image/avif', svg: 'image/svg+xml', heic: 'image/heic',
	mp3: 'audio/mpeg', m4a: 'audio/mp4', wav: 'audio/wav', ogg: 'audio/ogg', webm: 'audio/webm', mp4: 'video/mp4', mov: 'video/quicktime', pdf: 'application/pdf',
}
/** A file's type by its name: a zip doesn't say. */
export const mimeOf = (path: string): string => MIME[path.slice(path.lastIndexOf('.') + 1).toLowerCase()] ?? 'application/octet-stream'

const skipped = (path: string) => path.split('/').some((p) => !p || p.startsWith('.') || p === '__MACOSX')
const isZip = (f: File) => /\.zip$/i.test(f.name) || f.type === 'application/zip' || f.type === 'application/x-zip-compressed'
const noteExt = (name: string) => /\.(md|markdown|txt)$/i.exec(name)?.[0].toLowerCase() ?? null

/** The files picked, with a zip's opened into its own files. */
export async function incoming(picked: File[]): Promise<Incoming[]> {
	const out: Incoming[] = []
	for (const f of picked) {
		if (isZip(f)) {
			// The zip reader loads with the first zip.
			const { unzip } = await import('./unzip')
			for (const e of await unzip(f)) if (!skipped(e.path)) out.push(e)
		} else if (!skipped(f.name)) out.push({ path: f.name, data: new Uint8Array(await f.arrayBuffer()) })
	}
	return out
}

/** Writes the files under `folderId` (its root's path), each under a free name. */
export async function importInto(ws: Workspace, folderId: string, picked: File[]): Promise<Imported> {
	const { root, path: base } = splitId(folderId)
	const fs = ws.fsOf(folderId)
	const files = await incoming(picked)
	const names = new Map<string, Set<string>>()
	const taken = async (dir: string) => {
		let set = names.get(dir)
		if (!set) {
			set = new Set((await fs.list(dir).catch((): { name: string }[] => [])).map((e) => e.name.toLowerCase()))
			names.set(dir, set)
		}
		return set
	}
	/** A zip's folder names, made safe, and kept when they're there already (a second import merges into them). */
	const dirOf = (path: string) =>
		join(
			base,
			...parentOf(path)
				.split('/')
				.filter(Boolean)
				.map((p) => safeName(p, 'Folder')),
		)
	const out: Imported = { notes: 0, files: 0 }
	const text = new TextDecoder()
	for (const f of files) {
		const dir = dirOf(f.path)
		const name = baseName(f.path)
		const ext = noteExt(name)
		const stem = ext ? name.slice(0, -ext.length) : name.includes('.') ? name.slice(0, name.lastIndexOf('.')) : name
		const keepExt = ext ? (ext === '.txt' ? '.md' : ext) : name.includes('.') ? name.slice(name.lastIndexOf('.')) : ''
		const used = await taken(dir)
		const free = freeName(safeName(stem), keepExt, (n) => used.has(n))
		used.add(free.toLowerCase())
		const path = join(dir, free)
		if (ext) {
			await fs.write(path, typeof f.data === 'string' ? f.data : text.decode(f.data))
			out.notes++
		} else {
			await writeBytes(fs, path, f.data)
			out.files++
		}
	}
	await ws.refresh(root)
	return out
}

function writeBytes(fs: RootFS, path: string, data: Uint8Array | string) {
	return fs.writeBytes(path, new Blob([data as BlobPart]))
}

/** Asks for files with the browser's own picker (a phone's Files, Photos and the rest). Resolves with none when it's closed. */
export function pickFiles(accept = IMPORT_ACCEPT): Promise<File[]> {
	return new Promise((resolve) => {
		const input = document.createElement('input')
		input.type = 'file'
		input.multiple = true
		input.accept = accept
		input.hidden = true
		input.dataset.testid = 'import-input'
		const done = (files: File[]) => {
			input.remove()
			resolve(files)
		}
		input.addEventListener('change', () => done([...(input.files ?? [])]))
		input.addEventListener('cancel', () => done([]))
		document.body.append(input)
		input.click()
	})
}
