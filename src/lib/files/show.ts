/**
 * Showing a file safely: the one place a file's bytes become something the page shows (a blob
 * URL for a picture, a player, the PDF viewer, a text preview, or a link to open in a new tab).
 *
 * A file in a notes folder can be anything, and can come from anyone (a shared folder, a download,
 * a synced drive). A blob URL takes this page's origin, so a file the browser would run as a page
 * (HTML, XHTML, XML, or an SVG opened on its own) would run with Writer's access to every note and
 * folder. So nothing here trusts the file's name or the type the browser reports:
 *
 * 1. The real type is read from the bytes (`sniffType`, from the kit's uploads checks).
 * 2. The file is shown as that type only if it is one the browser draws without running it: a
 *    raster picture, PDF, audio, video, or plain text. An SVG is cleaned with DOMPurify first,
 *    so even opened on its own it runs nothing.
 * 3. Every blob URL is made from a blob typed by step 2. Anything else (HTML, scripts, office
 *    files, unknown bytes) is typed `application/octet-stream`, which a browser downloads rather
 *    than opens, and is offered only as a download.
 *
 * `showFile` is the only way to turn a file's bytes into something shown; `INERT_TYPES` lists
 * every type a blob it makes can have.
 */

/** How a file shows. `file`: it doesn't; it can only be downloaded. */
export type ShowAs = 'image' | 'svg' | 'pdf' | 'audio' | 'video' | 'text' | 'file'

export type Shown = {
	as: ShowAs
	/** The bytes to show, typed so the browser draws them and runs nothing. */
	blob: Blob
}

/** Every type a blob from `showFile` can have. None of them runs as a page. */
export const INERT_TYPES = [
	'image/png',
	'image/jpeg',
	'image/gif',
	'image/webp',
	'image/avif',
	'image/bmp',
	'image/x-icon',
	'image/svg+xml',
	'application/pdf',
	'audio/mpeg',
	'audio/wav',
	'audio/ogg',
	'audio/flac',
	'audio/mp4',
	'audio/webm',
	'video/mp4',
	'video/quicktime',
	'video/webm',
	'video/ogg',
	'text/plain;charset=utf-8',
	'application/octet-stream',
] as const

const PICTURES = new Set(['image/png', 'image/jpeg', 'image/gif', 'image/webp', 'image/avif', 'image/bmp', 'image/x-icon'])
const AUDIO = new Set(['audio/mpeg', 'audio/wav', 'audio/ogg', 'audio/flac', 'audio/mp4'])
const VIDEO = new Set(['video/mp4', 'video/quicktime', 'video/webm'])
/** Extensions that say a WebM or Ogg file is sound only, or that an Ogg file is a video. */
const AUDIO_EXT = new Set(['weba', 'oga', 'opus', 'ogg', 'm4a', 'aac'])
const VIDEO_EXT = new Set(['ogv'])

const BINARY = 'application/octet-stream'
const TEXT = 'text/plain;charset=utf-8'

const extOf = (name: string) => {
	const base = name.split(/[\\/]/).pop() ?? ''
	const dot = base.lastIndexOf('.')
	return dot > 0 ? base.slice(dot + 1).toLowerCase() : ''
}

/** The kit's checks, loaded with the first file shown (they bring DOMPurify, for SVG). */
const checks = () => import('@parasolui/uploads')

const retype = (raw: Blob, type: string) => (raw.type === type ? raw : new Blob([raw], { type }))

/**
 * How `raw` (a file named `name`) shows, and its bytes typed for that. Never throws for what the
 * file holds: bytes it can't vouch for show as `file`.
 */
export async function showFile(raw: Blob, name: string): Promise<Shown> {
	const { sniffType, looksLikeSvg, sanitizeSvg, SNIFF_BYTES } = await checks()
	const head = new Uint8Array(await raw.slice(0, SNIFF_BYTES).arrayBuffer())
	let type: string | null = sniffType(head)
	const ext = extOf(name)
	// An SVG can open with a long comment or doctype: look at all of it.
	if ((type === 'text/plain' || type === null) && ext === 'svg' && raw.size > SNIFF_BYTES && looksLikeSvg(await raw.text())) type = 'image/svg+xml'

	if (type && PICTURES.has(type)) return { as: 'image', blob: retype(raw, type) }
	if (type === 'image/svg+xml') {
		let clean: string | null = null
		try {
			clean = sanitizeSvg(await raw.text())
		} catch {
			clean = null
		}
		return clean ? { as: 'svg', blob: new Blob([clean], { type }) } : { as: 'file', blob: retype(raw, BINARY) }
	}
	if (type === 'application/pdf') return { as: 'pdf', blob: retype(raw, type) }
	if (type === 'audio/ogg' && VIDEO_EXT.has(ext)) return { as: 'video', blob: retype(raw, 'video/ogg') }
	if (type && AUDIO.has(type)) return { as: 'audio', blob: retype(raw, type) }
	if (type === 'video/webm' && AUDIO_EXT.has(ext)) return { as: 'audio', blob: retype(raw, 'audio/webm') }
	if (type && VIDEO.has(type)) return { as: 'video', blob: retype(raw, type) }
	// Text of any sort (a CSV, a log, an HTML page's source) shows as text, never as a page.
	if (type === 'text/plain' || type === 'application/json') return { as: 'text', blob: retype(raw, TEXT) }
	return { as: 'file', blob: retype(raw, BINARY) }
}

/** Whether a file shown this way can open in a browser tab of its own (anything but `file`). */
export const opensInTab = (as: ShowAs) => as !== 'file'

/** The most of a text file its preview shows. */
export const TEXT_PREVIEW_BYTES = 256 * 1024

/** A text file's preview: its first `TEXT_PREVIEW_BYTES`, and whether there's more. */
export async function textPreview(blob: Blob): Promise<{ text: string; more: boolean }> {
	const more = blob.size > TEXT_PREVIEW_BYTES
	const text = new TextDecoder('utf-8').decode(await blob.slice(0, TEXT_PREVIEW_BYTES).arrayBuffer())
	return { text: more ? text.replace(/[^\n]*$/, '') : text, more }
}
