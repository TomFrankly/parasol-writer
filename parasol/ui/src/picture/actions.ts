/**
 * What you can do with a picture, the same everywhere it shows (a picker card's ⋯ menu, a cover's
 * bar, the lightbox's toolbar): copy it, download it, open it in a new tab, copy its address,
 * open its page at the source. Each returns whether it worked, so the caller can say so.
 */
import { downloadName, rasterToPng } from './files'
import { webHref } from '../components/value/fit'
import type { Picture } from './picture'

const webAddress = (src: string) => webHref(src) !== null

/** Copies the picture itself (as PNG, which every app pastes). False when the browser can't or the server won't let it be read. */
export async function copyPicture(p: Picture): Promise<boolean> {
	if (typeof ClipboardItem === 'undefined' || !navigator.clipboard?.write) return false
	try {
		// The clipboard takes a promise, so Safari keeps the click's permission while it loads.
		const png = fetch(p.src, { credentials: 'omit' })
			.then((r) => r.blob())
			.then((b) => (b.type === 'image/png' ? b : rasterToPng(b)))
		await navigator.clipboard.write([new ClipboardItem({ 'image/png': png })])
		return true
	} catch {
		return false
	}
}

/** Saves the picture as a file, named for it. Falls back to opening it when it can't be read. */
export async function downloadPicture(p: Picture): Promise<boolean> {
	try {
		const blob = await fetch(p.src, { credentials: 'omit' }).then((r) => {
			if (!r.ok) throw new Error(String(r.status))
			return r.blob()
		})
		const url = URL.createObjectURL(blob)
		const a = document.createElement('a')
		a.href = url
		a.download = downloadName(p.src, p.title ?? '', blob.type)
		a.click()
		setTimeout(() => URL.revokeObjectURL(url), 0)
		return true
	} catch {
		return openPicture(p)
	}
}

/** Opens the picture alone in a new tab. Only web addresses (rule 75). */
export function openPicture(p: Picture): boolean {
	const href = webHref(p.src)
	if (!href) return false
	window.open(href, '_blank', 'noopener,noreferrer')
	return true
}

/** Copies the picture's web address. */
export async function copyPictureAddress(p: Picture): Promise<boolean> {
	if (!webAddress(p.src)) return false
	try {
		await navigator.clipboard.writeText(p.src)
		return true
	} catch {
		return false
	}
}

/** Opens the picture's page at its source (its Commons file page). */
export function openPicturePage(p: Picture): boolean {
	const href = webHref(p.page)
	if (!href) return false
	window.open(href, '_blank', 'noopener,noreferrer')
	return true
}

/** "Open on Wikimedia Commons", or "Open at the source" when the source has no name. */
export const pageLabel = (p: Picture) => (p.source ? `Open on ${p.source}` : 'Open at the source')
