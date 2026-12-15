import type { Plugin } from '../../lib/plugins/plugin.svelte'
import InfoTab from './InfoTab.svelte'

export const noteInfo: Plugin = {
	id: 'note-info',
	name: 'Note Info',
	description: 'The open note’s file, folder, word count, reading time and tags.',
	icon: 'lucide:info',
	tabs: [{ id: 'info', label: 'Note Info', icon: 'lucide:info', component: InfoTab }],
}
