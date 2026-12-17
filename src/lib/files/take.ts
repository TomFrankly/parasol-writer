/**
 * Files coming into a notes folder (dropped or pasted into a note, or a picture saved from pasted
 * HTML) go through the kit's uploads checks (`cleanFile`, @parasolui/uploads) with the rule below.
 *
 * - A file of a kind the kit knows has its real type read from its bytes, its size checked, an
 *   SVG cleaned with DOMPurify, a photo's location stripped, and a safe name with the extension of
 *   what it really is.
 * - A file whose name claims one of those kinds but whose bytes are something else (a page named
 *   `photo.png`) is turned away.
 * - Any other file (a CAD drawing, a program) is the person's own and is kept as it is
 *   (`others: 'keep'`), under a safe name. It is never run: showFile offers it only as a download.
 */
import type { UploadRule } from '@parasolui/uploads'

/** What a note takes. Recordings first, so an `.m4a` keeps its name. */
export const NOTE_FILES: UploadRule = {
	kinds: ['recording', 'image', 'svg', 'pdf', 'audio', 'video', 'text', 'json', 'font', 'zip', 'psd', 'document', 'photo', 'source'],
	metadata: 'location',
	others: 'keep',
}

/**
 * The file as it should be kept, checked and cleaned; rejects with a sentence to show when it
 * can't be kept. `name` overrides the file's own (a pasted picture has none worth keeping).
 */
export async function takeFile(file: Blob, name = file instanceof File ? file.name : ''): Promise<File> {
	const { cleanFile } = await import('@parasolui/uploads/take')
	const out = await cleanFile(file, name, NOTE_FILES)
	if (out instanceof File) return out
	throw new Error(out.message)
}
