import { pdfName } from '../../../src/lib/editor/pdf-embeds.svelte'
import { keptOf, type Json } from './notion-text'
import { youtubeOf, type YouTube } from './youtube'

/** A block of Notion's the editor keeps word for word (notion-text.ts). */
export type Kept = { type?: string; text?: string; notion?: string } | null

/** The YouTube video a kept block is, with its caption, or null. */
export function videoOf(json: Kept): { video: YouTube; caption: string } | null {
	if (!json?.notion || !/^notion_(video|embed)$/.test(json.type ?? '')) return null
	const { source } = keptOf(json.type!, json.notion)
	const video = youtubeOf(source)
	return video && { video, caption: json.text === source ? '' : (json.text ?? '') }
}

/** The PDF a kept block is: its address, and its caption if it has one. */
export function pdfOf(json: Kept): { source: string; caption: string } | null {
	if (!json?.notion || json.type !== 'notion_pdf') return null
	const { source } = keptOf(json.type, json.notion)
	return { source, caption: json.text === source ? '' : (json.text ?? '') }
}

/** Whether a file's address still opens it. Notion signs them for an hour or so, and says until when in the address. */
export function opens(source: string, now = Date.now()): boolean {
	if (!URL.canParse(source)) return false
	const url = new URL(source)
	if (!/^https?:$/.test(url.protocol)) return false
	if (!/(X-Amz-|[Ss]ignature=)/.test(url.search)) return true
	const m = /^(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)(\d\d)Z$/.exec(url.searchParams.get('X-Amz-Date') ?? '')
	const lasts = Number(url.searchParams.get('X-Amz-Expires'))
	return !!m && lasts > 0 && Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]) + (lasts - 60) * 1000 > now
}
/** An address without what signs it. */
export const unsigned = (source: string): string => source.split('?')[0]

/** A note as its preview and search read it: a PDF with no caption by its file's name, not its address. */
export function named(node: Json): Json {
	const pdf = pdfOf(node)
	if (pdf) return pdf.caption ? node : { ...node, text: pdfName(pdf.source) || 'PDF' }
	return node.content ? { ...node, content: node.content.map(named) } : node
}
