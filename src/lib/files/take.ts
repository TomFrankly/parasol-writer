/**
 * Files coming into a notes folder (dropped or pasted into a note, or a picture saved from pasted
 * HTML): the one check they all go through before they're written, on top of the kit's uploads
 * checks (`cleanFile`, @parasolui/uploads).
 *
 * - A file of a kind the kit knows (pictures, SVG, PDF, audio, video, text, fonts, zips, and the
 *   document kinds below) has its real type read from its bytes, its size checked, an SVG cleaned
 *   with DOMPurify, a photo's location and comments stripped, and a safe name with the extension
 *   of what it really is.
 * - A file whose name claims one of those kinds but whose bytes are something else (a page named
 *   `photo.png`) is turned away.
 * - Any other file (a Keynote deck, a CAD drawing, an HTML page) is the person's own and is kept
 *   as it is, under a safe name. It is never run: `show.ts` offers it only as a download.
 */
import type { UploadKind, UploadRule } from '@parasolui/uploads'

const MB = 1024 * 1024

/** Documents that are zips inside (office files, e-books, design files). */
const DOCUMENT: UploadKind = {
	id: 'document',
	label: 'Documents',
	types: ['application/zip'],
	extensions: ['docx', 'xlsx', 'pptx', 'odt', 'ods', 'odp', 'epub', 'pages', 'numbers', 'key', 'sketch', 'fig', 'xd'],
	maxBytes: 2048 * MB,
}
/** Photos the browser may not draw (iPhone photos, scans): kept and stripped where the kit can. */
const PHOTO: UploadKind = { id: 'photo', label: 'Photos', types: ['image/heic', 'image/tiff'], maxBytes: 100 * MB }
/** Text files beyond the kit's own (code, logs, pages' source): kept as text. */
const SOURCE: UploadKind = {
	id: 'source',
	label: 'Text files',
	types: ['text/plain', 'application/json'],
	extensions: ['log', 'html', 'htm', 'xml', 'css', 'js', 'mjs', 'ts', 'py', 'rb', 'sh', 'yaml', 'yml', 'toml', 'ini', 'csv', 'tsv', 'srt', 'vtt', 'tex', 'rtf'],
	maxBytes: 20 * MB,
}

/**
 * Recordings whose extension is more exact than their bytes (an `.m4a` is often an MP4 inside, an
 * `.opus` an Ogg): checked like the kit's audio and video, but keeping their own extension.
 */
const RECORDING: UploadKind = {
	id: 'recording',
	label: 'Recordings',
	types: ['audio/mp4', 'video/mp4', 'audio/ogg', 'video/webm'],
	extensions: ['m4a', 'm4b', 'opus', 'oga', 'ogv', 'weba', 'mkv'],
	maxBytes: 2048 * MB,
}

/** What a note takes. */
export const NOTE_FILES: UploadRule = {
	kinds: [RECORDING, 'image', 'svg', 'pdf', 'audio', 'video', 'text', 'json', 'font', 'zip', 'psd', DOCUMENT, PHOTO, SOURCE],
	metadata: 'location',
}

/** The largest file of any other kind a note keeps. */
export const MAX_OTHER_BYTES = 2048 * MB

/** Extensions whose name says the file is a kind the checks know: such a file must really be one. */
const CLAIMS = new Set([
	...['png', 'jpg', 'jpeg', 'jpe', 'jfif', 'gif', 'webp', 'avif', 'bmp', 'ico', 'svg', 'heic', 'heif', 'tif', 'tiff', 'psd'],
	...['pdf', 'mp3', 'm4a', 'wav', 'ogg', 'oga', 'opus', 'flac', 'weba', 'mp4', 'm4v', 'webm', 'mov', 'ogv', 'mkv'],
	...['woff', 'woff2', 'ttf', 'otf', 'zip', 'json'],
	...(DOCUMENT.extensions ?? []),
])

const extOf = (name: string) => {
	const base = name.split(/[\\/]/).pop() ?? ''
	const dot = base.lastIndexOf('.')
	return dot > 0 ? base.slice(dot + 1).toLowerCase() : ''
}

/**
 * The file as it should be kept, checked and cleaned; rejects with a sentence to show when it
 * can't be kept. `name` overrides the file's own (a pasted picture has none worth keeping).
 */
export async function takeFile(file: Blob, name = file instanceof File ? file.name : ''): Promise<File> {
	const { cleanFile, safeName, formatBytes } = await import('@parasolui/uploads')
	const out = await cleanFile(file, name, NOTE_FILES)
	if (out instanceof File) return out
	const label = name ? `“${name}”` : 'That file'
	if (out.reason !== 'type') throw new Error(out.message)
	// Its name says it's a picture, a PDF, a recording…: it must be one.
	if (CLAIMS.has(extOf(name))) throw new Error(`${label} isn’t really a ${extOf(name).toUpperCase()} file`)
	if (file.size > MAX_OTHER_BYTES) throw new Error(`${label} is over ${formatBytes(MAX_OTHER_BYTES)}`)
	return new File([file], safeName(name, null), { type: 'application/octet-stream', lastModified: file instanceof File ? file.lastModified : Date.now() })
}
