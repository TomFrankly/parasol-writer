/** The open note's headings and what a press on one does, for the side pane's tab and the phone's card. */
import { tick } from 'svelte'
import { pageSchemaWith } from '@parasolui/editor'
import type { PluginApp } from '../../lib/plugins/plugin.svelte'
import { blockTree, rowOf } from '../../lib/blocks/block-tree.svelte'
import { headingsOf, pathTo, shownHeading, type Heading } from '../headings/headings'

const schema = pageSchemaWith({ footnotes: true })

/** The headings, read from the note's row (and again after an edit, where that is tracked). */
export function headsNow(): Heading[] {
	const row = rowOf(blockTree.current)
	if (!row) return []
	const db = blockTree.dbs.get(row.db)
	void db.source.cell(row.row, db.source.fields[0]?.id ?? '')
	for (const f of db.source.fields) if (f.auto) void db.source.cell(row.row, f.id)
	try {
		const doc = db.loaded ? db.source.body(row.row) : null
		return doc ? headingsOf(schema.nodeFromJSON(doc)) : []
	} catch {
		return []
	}
}
/** The heading whose section is shown, or -1. */
export const activeHead = (heads: readonly Heading[]) => shownHeading(heads, blockTree.section(blockTree.current))

/** Scrolls the page to a heading: its own element in the page in front (the page's blocks are the editor's children, in order). */
export async function jumpTo(app: PluginApp, i: number): Promise<void> {
	const key = blockTree.current
	if (!key) return
	// The whole page first: a heading outside the section shown isn't drawn.
	blockTree.setSection(key, null)
	app.showPage()
	await tick()
	requestAnimationFrame(() => {
		const page = document.querySelector(`[data-pw-row="${CSS.escape(key)}"] .ProseMirror`)
		const found = page?.querySelectorAll(':scope > h1, :scope > h2, :scope > h3, :scope > h4, :scope > h5, :scope > h6')[i]
		found?.scrollIntoView({ block: 'start', behavior: 'smooth' })
	})
}
/** Shows only a heading's section, or with -1 the whole note. */
export function drillTo(app: PluginApp, heads: readonly Heading[], i: number): void {
	if (blockTree.current) blockTree.setSection(blockTree.current, i < 0 ? null : pathTo(heads, i))
	app.showPage()
}
