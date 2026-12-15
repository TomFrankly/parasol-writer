import type { Plugin } from '../../lib/plugins/plugin.svelte'
import HistoryTab from './HistoryTab.svelte'

export const editHistory: Plugin = {
	id: 'edit-history',
	name: 'Edit History',
	description: 'Everything you’ve done, to go back to any point, and each note’s earlier versions to compare and restore.',
	icon: 'lucide:history',
	tabs: [{ id: 'history', label: 'Edit History', icon: 'lucide:history', component: HistoryTab }],
}
