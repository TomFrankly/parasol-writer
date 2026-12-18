import type { Plugin } from '../../lib/plugins/plugin.svelte'

/** A Notes workspace's Headings: the open note's headings in the side pane, as a Markdown workspace's. */
export const noteHeadings: Plugin = {
	id: 'headings',
	name: 'Headings',
	description: 'The open note’s headings in the side pane. Click one to go to it.',
	icon: 'lucide:list',
	tabs: [{ id: 'headings', label: 'Headings', icon: 'lucide:list', load: () => import('./NoteHeadingsTab.svelte') }],
}
