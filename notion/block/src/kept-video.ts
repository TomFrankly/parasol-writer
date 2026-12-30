import { keptOf } from './notion-text'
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
