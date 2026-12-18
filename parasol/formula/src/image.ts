/**
 * Image values: reading an image's file type and size from its first bytes,
 * and asking for details that are not known yet.
 *
 * Pure. Loading an image over the network, taking a screenshot, or drawing
 * it to check transparency is the host's job (`image-probe.ts`, the capture).
 */
import type { FormulaCallContext, FormulaImage, FormulaImageInfo } from './types'

/** Thrown when an image function needs details nobody has loaded yet. */
export class FormulaImagePending extends Error {
	readonly image: FormulaImage

	constructor(image: FormulaImage) {
		super('This formula needs image details that are still loading.')
		this.name = 'FormulaImagePending'
		this.image = image
	}
}

export const BROKEN_IMAGE: FormulaImageInfo = {
	format: '',
	width: 0,
	height: 0,
	transparent: false,
	broken: true,
}

/** One key per image, for caches. A screenshot is one image per capture. */
export function imageKey(image: FormulaImage): string {
	return `${image.source}|${image.url ?? ''}`
}

/**
 * The details an image function needs. Uses what the value carries, then
 * what a `data:` address says in its header, then the host. Throws
 * `FormulaImagePending` when none of them know yet.
 */
export function imageInfoOf(
	image: FormulaImage,
	ctx: FormulaCallContext,
	needTransparency = false,
): FormulaImageInfo {
	const enough = (info: FormulaImageInfo | null | undefined): info is FormulaImageInfo =>
		!!info && (!!info.broken || !needTransparency || info.transparent !== undefined)
	if (enough(image.info)) return image.info
	const sniffed = image.url?.startsWith('data:') ? sniffDataUrl(image.url) : null
	if (enough(sniffed)) return sniffed
	const loaded = ctx.imageInfo?.(image)
	if (loaded === null) return BROKEN_IMAGE
	if (loaded) return { ...loaded, transparent: loaded.transparent ?? false }
	throw new FormulaImagePending(image)
}

const DATA_PREFIX_CHARS = 65_536

/** Header details of a `data:` image. Null when it isn't an image we can read. */
export function sniffDataUrl(url: string): FormulaImageInfo | null {
	const comma = url.indexOf(',')
	if (!url.startsWith('data:') || comma < 0) return null
	const meta = url.slice(5, comma).toLowerCase()
	const body = url.slice(comma + 1, comma + 1 + DATA_PREFIX_CHARS)
	if (meta.endsWith(';base64')) {
		const usable = body.replace(/[^A-Za-z0-9+/=]/g, '')
		const cut = usable.slice(0, usable.length - (usable.length % 4))
		let binary: string
		try {
			binary = atob(cut)
		} catch {
			return null
		}
		const bytes = new Uint8Array(binary.length)
		for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
		return sniffImageBytes(bytes)
	}
	let text: string
	try {
		text = decodeURIComponent(body)
	} catch {
		text = body
	}
	if (meta.includes('svg') || /^\s*</.test(text)) return sniffSvg(text)
	return null
}

const TEXT = new TextDecoder()

/**
 * File type and size from the first bytes of an image. `transparent` is set
 * only when the header settles it (a JPEG, or a PNG with no alpha channel).
 * Null when the bytes are not an image this reads.
 */
export function sniffImageBytes(bytes: Uint8Array): FormulaImageInfo | null {
	const b = bytes
	const u16be = (at: number) => (b[at] << 8) | b[at + 1]
	const u32be = (at: number) =>
		((b[at] << 24) | (b[at + 1] << 16) | (b[at + 2] << 8) | b[at + 3]) >>> 0
	const u16le = (at: number) => b[at] | (b[at + 1] << 8)
	const ascii = (at: number, length: number) =>
		String.fromCharCode(...b.subarray(at, at + length))

	if (b.length >= 26 && u32be(0) === 0x89504e47 && u32be(4) === 0x0d0a1a0a) {
		const colorType = b[25]
		return {
			format: 'png',
			width: u32be(16),
			height: u32be(20),
			transparent: colorType === 4 || colorType === 6 ? undefined : pngTrns(b),
		}
	}
	if (b.length >= 4 && b[0] === 0xff && b[1] === 0xd8) {
		let at = 2
		while (at + 9 < b.length) {
			if (b[at] !== 0xff) {
				at += 1
				continue
			}
			const marker = b[at + 1]
			if (marker === 0xff) {
				at += 1
				continue
			}
			const sof =
				marker >= 0xc0 &&
				marker <= 0xcf &&
				marker !== 0xc4 &&
				marker !== 0xc8 &&
				marker !== 0xcc
			if (sof) {
				return { format: 'jpg', width: u16be(at + 7), height: u16be(at + 5), transparent: false }
			}
			if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
				at += 2
				continue
			}
			at += 2 + u16be(at + 2)
		}
		return { format: 'jpg', width: 0, height: 0, transparent: false }
	}
	if (b.length >= 10 && ascii(0, 4) === 'GIF8') {
		return { format: 'gif', width: u16le(6), height: u16le(8) }
	}
	if (b.length >= 30 && ascii(0, 4) === 'RIFF' && ascii(8, 4) === 'WEBP') {
		const chunk = ascii(12, 4)
		if (chunk === 'VP8 ') {
			return {
				format: 'webp',
				width: u16le(26) & 0x3fff,
				height: u16le(28) & 0x3fff,
				transparent: false,
			}
		}
		if (chunk === 'VP8L') {
			const bits = b[21] | (b[22] << 8) | (b[23] << 16) | (b[24] << 24)
			return {
				format: 'webp',
				width: (bits & 0x3fff) + 1,
				height: ((bits >>> 14) & 0x3fff) + 1,
			}
		}
		if (chunk === 'VP8X') {
			const alpha = (b[20] & 0x10) !== 0
			return {
				format: 'webp',
				width: 1 + (b[24] | (b[25] << 8) | (b[26] << 16)),
				height: 1 + (b[27] | (b[28] << 8) | (b[29] << 16)),
				...(alpha ? {} : { transparent: false }),
			}
		}
		return { format: 'webp', width: 0, height: 0 }
	}
	if (b.length >= 6 && u16le(0) === 0 && (u16le(2) === 1 || u16le(2) === 2)) {
		const count = u16le(4)
		if (count > 0 && b.length >= 22) {
			let width = 0
			let height = 0
			for (let i = 0; i < count && 6 + i * 16 + 1 < b.length; i++) {
				const w = b[6 + i * 16] || 256
				const h = b[6 + i * 16 + 1] || 256
				if (w * h > width * height) {
					width = w
					height = h
				}
			}
			return { format: 'ico', width, height }
		}
	}
	if (b.length >= 26 && ascii(0, 2) === 'BM') {
		const view = new DataView(b.buffer, b.byteOffset, b.byteLength)
		return {
			format: 'bmp',
			width: Math.abs(view.getInt32(18, true)),
			height: Math.abs(view.getInt32(22, true)),
			transparent: false,
		}
	}
	if (b.length >= 12 && ascii(4, 4) === 'ftyp' && /avi[fs]/.test(ascii(8, 24))) {
		const at = indexOfAscii(b, 'ispe')
		return {
			format: 'avif',
			width: at >= 0 ? u32be(at + 8) : 0,
			height: at >= 0 ? u32be(at + 12) : 0,
		}
	}
	const head = TEXT.decode(b.subarray(0, 4096))
	if (/<svg[\s>]/i.test(head)) return sniffSvg(head)
	return null
}

function indexOfAscii(bytes: Uint8Array, word: string): number {
	outer: for (let i = 0; i + word.length <= bytes.length; i++) {
		for (let j = 0; j < word.length; j++) {
			if (bytes[i + j] !== word.charCodeAt(j)) continue outer
		}
		return i
	}
	return -1
}

/** A PNG without an alpha channel is see-through only through a tRNS chunk. */
function pngTrns(b: Uint8Array): boolean | undefined {
	let at = 8
	while (at + 8 <= b.length) {
		const length = ((b[at] << 24) | (b[at + 1] << 16) | (b[at + 2] << 8) | b[at + 3]) >>> 0
		const type = String.fromCharCode(b[at + 4], b[at + 5], b[at + 6], b[at + 7])
		if (type === 'tRNS') return undefined
		if (type === 'IDAT' || type === 'IEND') return false
		at += 12 + length
	}
	return undefined
}

function svgLength(value: string | undefined): number {
	if (!value) return 0
	const match = /^\s*([\d.]+)\s*(px)?\s*$/i.exec(value)
	return match ? Math.round(parseFloat(match[1])) : 0
}

/** Size of an SVG from its width and height, or its viewBox. */
export function sniffSvg(text: string): FormulaImageInfo | null {
	const tag = /<svg\b[^>]*>/i.exec(text)?.[0]
	if (!tag) return null
	const attr = (name: string) =>
		new RegExp(`\\s${name}\\s*=\\s*["']([^"']*)["']`, 'i').exec(tag)?.[1]
	let width = svgLength(attr('width'))
	let height = svgLength(attr('height'))
	const box = attr('viewBox')
		?.trim()
		.split(/[\s,]+/)
		.map(Number)
	if (box?.length === 4 && box.every(Number.isFinite)) {
		if (!width && !height) {
			width = Math.round(box[2])
			height = Math.round(box[3])
		} else if (!width && box[3]) {
			width = Math.round((height * box[2]) / box[3])
		} else if (!height && box[2]) {
			height = Math.round((width * box[3]) / box[2])
		}
	}
	return { format: 'svg', width, height }
}

/**
 * Whether pixel data (RGBA, as a canvas returns it) has any see-through
 * pixel. Used by hosts after they draw an image.
 */
export function rgbaHasTransparency(data: ArrayLike<number>): boolean {
	for (let i = 3; i < data.length; i += 4) {
		if (data[i] < 255) return true
	}
	return false
}
