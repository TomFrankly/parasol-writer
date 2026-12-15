import type { Node } from 'prosemirror-model'
import type { SectionStep } from '@parasolui/editor'

export type Heading = { at: number; level: number; text: string }

/** The page's headings, each with its block's index (what the editor's `reveal` takes). */
export function headingsOf(page: Node | null): Heading[] {
	const out: Heading[] = []
	page?.forEach((block, _offset, at) => {
		if (block.type.name === 'heading') out.push({ at, level: Number(block.attrs.level ?? 1), text: block.textContent })
	})
	return out
}

/** The path to heading `i`: the headings it sits under, outermost first, then itself. */
export function pathTo(heads: readonly Heading[], i: number): SectionStep[] {
	const path: SectionStep[] = [{ level: heads[i].level, text: heads[i].text }]
	for (let j = i - 1; j >= 0 && path[0].level > 1; j--) if (heads[j].level < path[0].level) path.unshift({ level: heads[j].level, text: heads[j].text })
	return path
}

/** The heading whose section is shown, or -1. */
export function shownHeading(heads: readonly Heading[], section: readonly SectionStep[]): number {
	if (!section.length) return -1
	const want = JSON.stringify(section)
	return heads.findIndex((_, i) => JSON.stringify(pathTo(heads, i)) === want)
}
