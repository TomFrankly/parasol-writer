import type { Plugin } from '../../lib/plugins/plugin.svelte'

/** A Block Tree's Page Info: the side pane's tab for the page in front (a peeked page while it has focus). */
export const pageInfo: Plugin = {
	id: 'page-info',
	name: 'Page Info',
	description: 'Where the open page is, when it was made and last edited, its word count and reading time.',
	icon: 'lucide:info',
	tabs: [{ id: 'page-info', label: 'Page Info', icon: 'lucide:info', load: () => import('./PageInfoTab.svelte'), short: 'Info', card: () => import('./card'), empty: 'No page open' }],
}
