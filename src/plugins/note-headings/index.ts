import type { Plugin } from '../../lib/plugins/plugin.svelte'
import { blockTree, rowOf } from '../../lib/blocks/block-tree.svelte'
import { rowEditors } from '../../lib/blocks/page-editing'
import { headingsOf, pathTo, shownHeading } from '../headings/headings'

/** The open row's key (a note, or a database's row), or null. */
const open = () => (rowOf(blockTree.current) ? blockTree.current : null)

/** A Notes workspace's Headings: the open note's headings in the side pane, as a Markdown workspace's. */
export const noteHeadings: Plugin = {
	id: 'headings',
	name: 'Headings',
	description: 'The open note’s headings in the side pane. Go to one, or zoom into its section.',
	icon: 'lucide:list',
	tabs: [{ id: 'headings', label: 'Headings', icon: 'lucide:list', load: () => import('./NoteHeadingsTab.svelte'), card: () => import('./card'), empty: 'Headings in this note show here.' }],
	// The same commands and keys as a Markdown workspace's Headings (plugins/headings).
	commands: () => [
		{
			id: 'headings.zoom-out',
			label: 'Zoom Out',
			group: 'Headings',
			icon: 'lucide:zoom-out',
			keys: ['Mod+Alt+ArrowUp'],
			inFields: true,
			enabled: () => blockTree.section(open()).length > 0,
			run: () => {
				const key = open()
				if (key) blockTree.setSection(key, blockTree.section(key).slice(0, -1))
			},
		},
		{
			id: 'headings.zoom-in',
			label: 'Zoom Into Heading',
			group: 'Headings',
			icon: 'lucide:zoom-in',
			aliases: ['focus section', 'drill in'],
			keys: ['Mod+Alt+ArrowDown'],
			inFields: true,
			enabled: () => !!open(),
			run: () => {
				// The heading the cursor is under.
				const key = open()
				const view = key ? rowEditors.get(key)?.view : null
				if (!key || !view) return
				const heads = headingsOf(view.state.doc)
				const at = view.state.doc.resolve(view.state.selection.from).index(0)
				let i = -1
				for (let j = 0; j < heads.length && heads[j].at <= at; j++) i = j
				if (i >= 0 && i !== shownHeading(heads, blockTree.section(key))) blockTree.setSection(key, pathTo(heads, i))
			},
		},
	],
}
