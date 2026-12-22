import type { Plugin } from '../../lib/plugins/plugin.svelte'

/** A Block Tree's Page History: the side pane's tab with the earlier versions of the page in front. */
export const pageHistory: Plugin = {
	id: 'page-history',
	name: 'Page History',
	description: 'Earlier versions of the open page, to look at and restore, and snapshots you save yourself.',
	icon: 'lucide:history',
	tabs: [{ id: 'page-history', label: 'Page History', icon: 'lucide:history', load: () => import('./PageHistoryTab.svelte'), short: 'History', card: () => import('./card.svelte'), empty: 'No page open' }],
}
