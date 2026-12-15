import type { Plugin } from '../../lib/plugins/plugin.svelte'
import HeadingsTab from './HeadingsTab.svelte'
import { headingsOf, pathTo, shownHeading } from './headings'

export const headings: Plugin = {
	id: 'headings',
	name: 'Headings',
	description: 'The open note’s headings in the side pane. Go to one, or zoom into its section.',
	icon: 'lucide:list',
	tabs: [{ id: 'headings', label: 'Headings', icon: 'lucide:list', component: HeadingsTab }],
	commands: (app) => [
		{
			id: 'headings.zoom-out',
			label: 'Zoom Out',
			group: 'Headings',
			icon: 'lucide:zoom-out',
			keys: ['Mod+Alt+ArrowUp'],
			inFields: true,
			enabled: () => app.section.length > 0,
			run: () => (app.section = app.section.slice(0, -1)),
		},
		{
			id: 'headings.zoom-in',
			label: 'Zoom Into Heading',
			group: 'Headings',
			icon: 'lucide:zoom-in',
			aliases: ['focus section', 'drill in'],
			keys: ['Mod+Alt+ArrowDown'],
			inFields: true,
			enabled: () => !!app.editor,
			run: () => {
				// The heading the cursor is under.
				const view = app.editor?.view
				if (!view) return
				const heads = headingsOf(app.page)
				const at = view.state.doc.resolve(view.state.selection.from).index(0)
				let i = -1
				for (let j = 0; j < heads.length && heads[j].at <= at; j++) i = j
				if (i >= 0 && i !== shownHeading(heads, app.section)) app.section = pathTo(heads, i)
			},
		},
	],
}
