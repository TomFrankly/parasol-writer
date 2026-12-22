/**
 * One text made of two, when a note was changed on two devices before they had each other's: the
 * editor's own merge, block by block. Paragraphs only one side changed come from that side, and
 * new ones are all kept. Where both changed the same block, the one saved last stays in the note.
 * Loaded when it's first needed: it brings the editor's document model with it.
 */
import { docJSON, readPage } from '@parasolui/editor'
import { mergeDocs } from '@parasolui/editor/merge'
import type { TextConflict } from './vault-sync'

/** What an earlier version is called in Page History when a merge couldn't keep all of it. */
export const ELSEWHERE = 'Edited on another device'

export type Merged = { doc: unknown; lost?: { doc: unknown; at: number; label: string } }

export function mergeText(c: TextConflict): Merged {
	const later = c.theirsAt > c.mineAt
	const [first, then, at] = later ? [c.theirs, c.mine, c.mineAt] : [c.mine, c.theirs, c.theirsAt]
	const lost = { doc: then, at, label: ELSEWHERE }
	try {
		const [base, a, b] = [c.base ?? { type: 'doc', content: [] }, first, then].map((d) => readPage(d))
		// A text this version can't read whole isn't taken apart.
		if (a.readOnly || b.readOnly || base.readOnly) return { doc: first, lost }
		const { doc, conflicts } = mergeDocs(base.doc, a.doc, b.doc)
		return { doc: docJSON(doc), ...(conflicts.length && { lost }) }
	} catch (e) {
		console.error('Sync: two versions of a note couldn’t be joined, so the later one is kept', e)
		return { doc: first, lost }
	}
}
