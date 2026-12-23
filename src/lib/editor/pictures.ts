/**
 * Pictures pasted or dropped into a note are saved as files beside it, in an `attachments` folder
 * in the note's folder (Obsidian's "in subfolder under current folder"), and linked by a relative
 * path, `![](attachments/image-20261215-134502.png)`, so the Markdown shows them in any other app.
 * A picture a note links that way is read from the folder; a web address loads as usual.
 */
import type { Extension, MediaPaths, Uploads } from '@parasolui/editor'
import { Plugin } from 'prosemirror-state'
import { join, parentOf } from '../fs/types'
import { pdfNode } from './pdf-embeds.svelte'
import { audioNode } from './audio-embeds.svelte'
import { takeFile } from '../files/take'
import type { NoteSession } from './note-session.svelte'
import { embedTarget } from './obsidian-embeds'
import { findFile, resolvePath } from './find-file'
import { idOf, splitId } from '../workspace/workspace.svelte'

export const ATTACHMENTS = 'attachments'

const EXT: Record<string, string> = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/gif': 'gif', 'image/webp': 'webp', 'image/svg+xml': 'svg', 'image/avif': 'avif', 'image/heic': 'heic', 'video/mp4': 'mp4', 'video/webm': 'webm', 'video/quicktime': 'mov' }
const pad = (n: number) => String(n).padStart(2, '0')

/** A new picture's file name: its own (a dropped file), or "image-" and the time (a paste), as Typora names them. */
export function pictureName(fileName: string, type: string, now = new Date()): string {
	const ext = EXT[type] ?? (fileName.includes('.') ? fileName.split('.').pop()!.toLowerCase() : 'png')
	const own = fileName && !/^image\.\w+$/i.test(fileName) ? fileName.replace(/\.[^.]+$/, '') : ''
	const base = own
		? own.replace(/[\\/:*?"<>|#^[\]]+/g, '-').trim()
		: `image-${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`
	return `${base || 'image'}.${ext}`
}

/** A local link's path as written, its `%20`s read back. */
function relOf(src: string): string {
	try {
		return decodeURI(src.split(/[?#]/)[0])
	} catch {
		return src
	}
}

/** A link the note keeps relative to itself (not a web address, a data URL or a site path). */
export const isLocal = (src: string) => !!src && !/^([a-z][a-z0-9+.-]*:|\/|#)/i.test(src)

/** The editor's uploads and media paths for the open note. */
export function notePictures(session: () => NoteSession | null, trash?: (id: string) => Promise<boolean>): { uploads: Uploads; mediaPaths: MediaPaths } {
	// One save at a time: two pictures in the same second would both find the same free name.
	let last: Promise<unknown> = Promise.resolve()
	async function save(file: File): Promise<string> {
		const s = session()
		if (!s) throw new Error('Open a note to add a file')
		const fs = s.files
		const dir = join(parentOf(s.path), ATTACHMENTS)
		// Checked and cleaned first (lib/files/take): its real type, size, SVG and photo metadata.
		const clean = await takeFile(file, file.name)
		// A pasted picture has no name of its own (or the browser's "image.png"): it's named by the time.
		let name = pictureName(file.name ? clean.name : '', clean.type)
		for (let i = 2; await fs.stat(join(dir, name)); i++) name = name.replace(/(?:-\d+)?(\.[^.]+)$/, `-${i}$1`)
		await fs.writeBytes(join(dir, name), clean)
		return `${ATTACHMENTS}/${encodeURI(name)}`
	}
	return {
		uploads: {
			// Any other file is kept beside the pictures and linked by name; a PDF goes in as its viewer.
			files: true,
			// As it was dropped or pasted: `save` checks and cleans it itself, and names one that has no name.
			raw: true,
			fileNode: (file, src, schema) => pdfNode(file, src, schema) ?? audioNode(file, src, schema),
			upload(file) {
				const next = last.then(() => save(file))
				last = next.catch(() => {})
				return next
			},
		},
		mediaPaths: {
			url: (src) => src,
			path: (url) => url,
			blob(src) {
				const s = session()
				if (!s) return null
				const fs = s.files
				// An Obsidian embed (`![[Pasted image.png]]`) names its file as Obsidian finds it (find-file.ts).
				const target = embedTarget(src)
				if (target !== null) {
					return findFile(fs, target.split('#')[0], s.path).then((path) => {
						if (!path) throw new Error(`No file named ${target}`)
						return fs.readBytes(path)
					})
				}
				if (!isLocal(src)) return null
				const rel = relOf(src)
				const path = resolvePath(parentOf(s.path), rel)
				// The raw bytes: the editor makes every object URL through showFile (@parasolui/uploads/show),
				// typed by what the bytes really are, so an SVG is cleaned and a page never runs. A path
				// that isn't there is looked for by name, as Obsidian does for its own links.
				return fs.readBytes(path).catch(async (e) => {
					const found = await findFile(fs, rel, s.path)
					if (!found || found === path) throw e
					return fs.readBytes(found)
				})
			},
			// A picture's Delete: its file, found as it was loaded, goes to the Trash.
			...(trash && {
				async trash(src: string) {
					const s = session()
					if (!s) return false
					const fs = s.files
					const target = embedTarget(src)
					let path: string | null
					if (target !== null) path = await findFile(fs, target.split('#')[0], s.path)
					else if (!isLocal(src)) return false
					else {
						const rel = relOf(src)
						path = resolvePath(parentOf(s.path), rel)
						if (!(await fs.stat(path))) path = await findFile(fs, rel, s.path)
					}
					return !!path && trash(idOf(splitId(s.id).root, path))
				},
			}),
		},
	}
}

/** A picture whose data is in its address (`data:image/png;base64,…`). */
const isData = (src: unknown): src is string => typeof src === 'string' && /^data:image\//i.test(src)

/** A data address's picture, as a file to save. */
async function dataFile(src: string): Promise<File> {
	const blob = await (await fetch(src)).blob()
	return new File([blob], '', { type: blob.type })
}

/**
 * Pictures that come in as data (pasted HTML from a browser or another app, a note that already
 * held them) are saved to `attachments/` too, and their address becomes the file's path, so the
 * Markdown never carries a picture's bytes. One undo step with the change that brought them in.
 */
export function savePictures(uploads: Uploads): Extension {
	const saving = new Set<string>()
	return {
		name: 'save-pictures',
		plugins: () => [
			new Plugin({
				view(view) {
					const look = () => {
						const found = new Set<string>()
						view.state.doc.descendants((n) => {
							if (n.type.name === 'image' && isData(n.attrs.src) && !saving.has(n.attrs.src)) found.add(n.attrs.src)
						})
						for (const src of found) {
							saving.add(src)
							void dataFile(src)
								.then((file) => uploads.upload(file, file.type))
								.then((path) => {
									if (view.isDestroyed) return
									const tr = view.state.tr
									view.state.doc.descendants((n, pos) => {
										if (n.type.name === 'image' && n.attrs.src === src) tr.setNodeAttribute(pos, 'src', path)
									})
									if (tr.docChanged) view.dispatch(tr.setMeta('addToHistory', false))
								})
								// name-ok: a console tag naming this module (pictures.ts), not UI text.
								.catch((e) => console.warn('[pictures] Couldn’t save an image', e))
								.finally(() => saving.delete(src))
						}
					}
					// A note that already holds pictures as data is changed over as it opens.
					queueMicrotask(look)
					return { update: look }
				},
			}),
		],
	}
}
