/**
 * The side pane on a phone: iOS's own card, as a page's menu is, with a tab for each of the side
 * pane's. A tab says what it shows there with its plugin's `card` (rows); one that doesn't has a
 * row that opens its panel in the web sheet.
 */
import type { PluginApp, PluginHost } from '../plugins/plugin.svelte'
import { sideTab } from '../side-tab'
import { tabsOnCard, type CardTab, type MenuRow } from './native-cards'

export async function sideCard(host: PluginHost, app: PluginApp, title: string, panel: () => void): Promise<void> {
	if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
	const shown = host.tabs
	const cards = await Promise.all(shown.map((t) => t.card?.()))
	const heard: { update?: (tabs: CardTab[]) => void } = {}
	let tabs: () => CardTab[] = () => []
	const stop = $effect.root(() => {
		const rows = shown.map((t, i): (() => MenuRow[]) => {
			const open = () => ((sideTab.current = t.id), panel())
			return cards[i]?.default(app, open) ?? (() => [{ id: `panel:${t.id}`, label: `Open ${t.label}`, icon: 'external-link', run: open }])
		})
		tabs = () => shown.map((t, i) => ({ id: t.id, label: t.short ?? t.label, icon: t.icon.replace('lucide:', ''), empty: t.empty ?? 'Nothing here yet.', rows: rows[i]!() }))
		$effect(() => {
			const now = tabs()
			heard.update?.(now)
		})
	})
	try {
		await tabsOnCard(title, tabs, { open: sideTab.current, pick: (id) => (sideTab.current = id) }, (update) => (heard.update = update))
	} finally {
		stop()
	}
}
