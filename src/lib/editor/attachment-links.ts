/**
 * Copy Link on an attachment (its menu in the notes list), then paste into a note: the same file
 * shows in that note too, linked by a path relative to the note, as a dropped one is. A PDF or a
 * picture goes in as itself (`![name](…)`), any other file as a link named after it.
 *
 * The clipboard gets that Markdown with the path from the opened folder, so a paste into another
 * app still says where the file is. Pasted into a note in the same opened folder, the path is
 * worked out again from that note's folder.
 */
import type { Extension } from '@parasolui/editor'
import { fromMarkdown } from '@parasolui/editor/markdown'
import { Slice } from 'prosemirror-model'
import { parentOf } from '../fs/types'
import type { Attachment } from '../workspace/attachments.svelte'
import { splitId } from '../workspace/workspace.svelte'
import type { NoteSession } from './note-session.svelte'

/** The attachment last copied, and the text that went on the clipboard for it. */
let copied: { a: Attachment; text: string } | null = null

const label = (name: string) => name.replace(/([\\[\]])/g, '\\$1')
const shows = (a: Attachment) => a.kind === 'image' || a.kind === 'pdf' || a.kind === 'video'
const encode = (path: string) => path.split('/').map(encodeURIComponent).join('/')

/** The Markdown for an attachment, linked by `path`. */
export function attachmentMarkdown(a: Attachment, path: string): string {
	return `${shows(a) ? '!' : ''}[${label(a.name)}](${encode(path)})`
}

/** `to` (a path in the opened folder) as seen from the folder `from`. */
export function relativePath(from: string, to: string): string {
	const a = from ? from.split('/') : []
	const b = to.split('/')
	let i = 0
	while (i < a.length && i < b.length - 1 && a[i] === b[i]) i++
	return [...a.slice(i).map(() => '..'), ...b.slice(i)].join('/')
}

/** Copy Link: puts the attachment on the clipboard. */
export async function copyAttachmentLink(a: Attachment): Promise<void> {
	const text = attachmentMarkdown(a, a.path)
	await navigator.clipboard.writeText(text)
	copied = { a, text }
}

/** Pasting a copied attachment into a note links it from there. */
export function attachmentPaste(session: () => NoteSession | null): Extension {
	return {
		name: 'attachment-paste',
		paste: () => [
			{
				name: 'attachment-link',
				priority: 975,
				handlePaste(view, event) {
					const text = event.clipboardData?.getData('text/plain')
					const s = session()
					if (!copied || !s || text?.trim() !== copied.text) return false
					const note = splitId(s.id)
					if (note.root !== copied.a.root) return false
					const doc = fromMarkdown(attachmentMarkdown(copied.a, relativePath(parentOf(note.path), copied.a.path)), view.state.schema)
					view.dispatch(view.state.tr.replaceSelection(Slice.maxOpen(doc.content)).scrollIntoView())
					return true
				},
			},
		],
	}
}
