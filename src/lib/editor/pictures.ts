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
import { showFile } from '../files/show'
import { takeFile } from '../files/take'
import type { NoteSession } from './note-session.svelte'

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

/** A link the note keeps relative to itself (not a web address, a data URL or a site path). */
export const isLocal = (src: string) => !!src && !/^([a-z][a-z0-9+.-]*:|\/|#)/i.test(src)

/** The editor's uploads and media paths for the open note. */
export function notePictures(session: () => NoteSession | null): { uploads: Uploads; mediaPaths: MediaPaths } {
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
			fileNode: pdfNode,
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
				if (!s || !isLocal(src)) return null
				let rel: string
				try {
					rel = decodeURI(src.split(/[?#]/)[0])
				} catch {
					rel = src
				}
				const parts: string[] = parentOf(s.path) ? parentOf(s.path).split('/') : []
				for (const p of rel.split('/')) {
					if (p === '..') parts.pop()
					else if (p && p !== '.') parts.push(p)
				}
				const path = parts.join('/')
				// Typed by what the bytes really are (lib/files/show): an SVG cleaned, a page never a page.
				return s.files.readBytes(path).then((raw) => showFile(raw, path).then((shown) => shown.blob))
			},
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
								.catch((e) => console.warn('[pictures] Couldn’t save a picture', e))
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
