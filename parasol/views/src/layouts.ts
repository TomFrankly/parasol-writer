/**
 * Every layout a view can take, in one place: its name and icon for the switcher, the component
 * that draws it over the view model, and what it needs. A new layout is a component taking
 * `{ vm }` plus an entry here; the toolbar, panels and selection come with it.
 *
 * Each layout's code loads the first time it's drawn, so an app pays only for the layouts it
 * shows. `component` can be drawn at once (`<layout.component {vm} />`): it draws nothing until
 * the code is in, then the layout. `preload()` starts it ahead (ViewHost does for the view's own
 * layout, the switchers on hover); `load()` resolves to the layout's own component.
 */
import type { Component } from 'svelte'
import type { IconName } from '@parasolui/ui/icon'
import type { ViewKind } from './core/view'
import type { ViewModel } from './view-model.svelte'
import { lazy, type Lazy } from './parts/lazy.svelte'
import LazyLayout from './parts/LazyLayout.svelte'

type LayoutComponent = Component<{ vm: ViewModel }>

export type Layout = {
	id: ViewKind
	label: string
	icon: IconName
	/** Draws the layout over `vm`; nothing for the moment its code is loading. */
	component: LayoutComponent
	/** Loads the layout's code (once) and resolves to its component. */
	load: () => Promise<LayoutComponent>
	/** Starts loading the layout's code ahead of drawing it; a failure is logged. */
	preload: () => void
	/** The layout's component once it has loaded (reactive), else undefined. */
	loaded: () => LayoutComponent | undefined
	/** Shows cards (the Cards panel applies). */
	cards?: boolean
	/** Needs the view grouped (a board's columns); switching to it groups by the first choice. */
	grouped?: boolean
}

type Entry = Pick<Layout, 'id' | 'label' | 'icon' | 'cards' | 'grouped'> & { code: () => Promise<{ default: LayoutComponent }> }

const ENTRIES: Entry[] = [
	{ id: 'table', label: 'Table', icon: 'lucide:table-2', code: () => import('./table/Table.svelte') },
	{ id: 'list', label: 'List', icon: 'lucide:layout-list', code: () => import('./list/List.svelte'), cards: true },
	{ id: 'gallery', label: 'Gallery', icon: 'lucide:layout-grid', code: () => import('./gallery/Gallery.svelte'), cards: true },
	{ id: 'board', label: 'Board', icon: 'lucide:square-kanban', code: () => import('./board/Board.svelte'), cards: true, grouped: true },
	{ id: 'calendar', label: 'Calendar', icon: 'lucide:calendar', code: () => import('./calendar/Calendar.svelte') },
	{ id: 'graph', label: 'Graph', icon: 'lucide:workflow', code: () => import('./graph/Graph.svelte') },
]

function layoutFrom({ code, ...entry }: Entry): Layout {
	const c: Lazy<LayoutComponent> = lazy(code, `The ${entry.label} layout`, { pick: (m) => m.default })
	const layout: Layout = {
		...entry,
		load: c.load,
		preload: c.preload,
		loaded: () => c.current,
		// The props are read through, so the layout follows a new `vm` as it would drawn directly.
		component: (internals, props) => LazyLayout(internals, { layout, get vm() { return props.vm } }),
	}
	return layout
}

export const LAYOUTS: Layout[] = ENTRIES.map(layoutFrom)

export const layoutOf = (kind: ViewKind) => LAYOUTS.find((l) => l.id === kind) ?? LAYOUTS[0]

/** Loads every layout's code (and so draws each at once from then on): tests, or an app that wants them all up front. */
export const loadLayouts = () => Promise.all(LAYOUTS.map((l) => l.load()))
