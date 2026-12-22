import type { PluginApp } from '../../lib/plugins/plugin.svelte'
import type { MenuRow } from '../../lib/phone/native-cards'
import { activeHead, drillTo, headsNow, jumpTo } from './heads'

/** Headings on the phone's card: a press goes to one, its button shows only its section. */
export default (app: PluginApp) => (): MenuRow[] => {
	const heads = headsNow()
	const active = activeHead(heads)
	const top = Math.min(...heads.map((h) => h.level))
	return [
		...(active >= 0 ? [{ id: 'heading:all', label: 'Show Whole Note', icon: 'zoom-out', group: 'all', run: () => drillTo(app, heads, -1) }] : []),
		...heads.map((h, i) => ({ id: `heading:${i}`, label: h.text || 'Untitled', group: 'headings', level: h.level - top, pressed: i === active, run: (): void => void jumpTo(app, i), more: { label: `Zoom Into ${h.text || 'Untitled'}`, icon: 'zoom-in', run: () => drillTo(app, heads, i) } })),
	]
}
