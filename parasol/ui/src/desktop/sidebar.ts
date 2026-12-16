import { getContext, setContext } from 'svelte'
import type { IconName } from '../icons'

/**
 * Whether the Sidebar is open (labels), a rail (icons only), or hidden (none of it: its button
 * moves into the main area's header, SidebarToggle), for its items and sections.
 */
export type SidebarMode = 'open' | 'rail' | 'hidden'
/** What a Sidebar's button collapses it to: a rail of icons, or hidden. */
export type SidebarCollapse = 'rail' | 'hidden'

/** An icon button in a Sidebar's header (its `buttons`): its name is its tooltip, with `keys` (`Mod+Shift+F`). */
/** An icon button in the sidebar's header. `disabled` greys it out while its command can't run (New Note with no folder open). */
export type SidebarButton = { icon: IconName; label: string; keys?: string; onclick: () => void; testid?: string; disabled?: boolean }

const KEY = Symbol('parasol-desktop-sidebar')

export function setSidebarMode(mode: () => SidebarMode) {
	setContext(KEY, mode)
}

/** The nearest Sidebar's mode; 'open' outside one. */
export function getSidebarMode(): () => SidebarMode {
	return getContext<(() => SidebarMode) | undefined>(KEY) ?? (() => 'open')
}
