/**
 * A source's saved views, handed to ViewHost (`views`) so its toolbar's tabs are those views (design
 * rule 100): the same list the app shows in its sidebar under the source. Picking a tab calls
 * `select`; the app makes that view ViewHost's `view`. A view's layout is set in its settings (Layout),
 * never from a second row of layout tabs, and changing it keeps the view's name. Leave out `add`,
 * `duplicate`, `duplicateAs` or `remove` and that command isn't offered.
 *
 * The least an app provides is `all` and `select`: fixed views, picked from the tabs.
 *
 *   let current = $state('all')
 *   const views: SavedViews = { all: VIEWS, select: (id) => (current = id) }
 *   <ViewHost {source} view={VIEWS.find((v) => v.id === current)!} {views} />
 *
 * Views people make and keep: `persistedViews(key, () => source.fields, starters)` is all of it,
 * `add`, `duplicate`, `duplicateAs` and `remove` over a list saved in localStorage, with `current`, `view` and
 * every edit made in a view kept too (persisted-views.svelte.ts). The sidebar lists the same `all`. A preset filter ("Caught only")
 * is a view made with `makeView(fields, { name })` and then given
 * `filters: [{ id: 'f1', field: 'caught', op: 'checked' }]` (core/view FilterRule; each field
 * type's ops are in core/types: text `contains`/`is`, choice `is`/`is-not`, checkbox `checked`…).
 */
import type { ViewConfig, ViewKind } from './core/view'

/** An app's own command in a view's menu (a database block's "Set as default"). */
export type SavedViewItem = { id: string; label: string; icon?: string; disabled?: boolean; run: () => void }

export type SavedViews = {
	/** The views, in the order the sidebar lists them. */
	all: ViewConfig[]
	/** Makes this view the current one (ViewHost's `view`). */
	select: (id: string) => void
	/** Adds a view with this layout and makes it current: the tabs' + button. */
	add?: (kind: ViewKind) => void
	/** Copies the view and makes the copy current. */
	duplicate?: (view: ViewConfig) => void
	/**
	 * Duplicate as: a new view with this view's filters and sorts in the `kind` layout, named after
	 * the layout ("Board", "Board 2" when taken), put after it and made current. `copyAs` (view-names.ts)
	 * makes the copy.
	 */
	duplicateAs?: (view: ViewConfig, kind: ViewKind) => void
	/** Deletes the view (offered only while there's another). */
	remove?: (view: ViewConfig) => void
	/**
	 * Puts a deleted view back at place `at` in the list, with the same id: Undo on the toast Delete
	 * shows. `persistedViews` needs none. With an app's own `remove` and no `restore`, the toast says
	 * what was deleted and has no Undo.
	 */
	restore?: (view: ViewConfig, at: number) => void
	/**
	 * Unsaved changes (view-draft.ts, `persistedViews(…, { drafts: true })`): whether the view's
	 * filters, sorts, grouping or layout differ from how it was saved. With it, the toolbar shows
	 * Reset (`revert`) and Save (`save`) while they do, and the view's menu Save as new view
	 * (`saveAsNew`). Leave them out and every change is the view's at once.
	 */
	changed?: (view: ViewConfig) => boolean
	/** Keeps the view's unsaved changes: they're how it's saved now. */
	save?: (view: ViewConfig) => void
	/** Drops the view's unsaved changes: back to how it was saved. */
	revert?: (view: ViewConfig) => void
	/**
	 * Copy link to view (Notion's name): puts the view's link on the clipboard, with the view itself
	 * (view-clipboard.ts), so a paste into a page makes a linked view with a copy of it. Left out: not offered.
	 */
	copyLink?: (view: ViewConfig) => void
	/** The app's own commands in the view's menu, above Delete (a database block's "Set as default"). */
	menu?: (view: ViewConfig) => SavedViewItem[]
	/** Puts the unsaved changes in a new view after this one (made current) and takes this one back to how it was saved. */
	saveAsNew?: (view: ViewConfig) => void
	/**
	 * A number after a view's name, in its tab and wherever the tabs fold into a menu (the rows
	 * still to deal with, "Open 2"): read as the tabs draw, so it follows the app's own state.
	 * `null` while it isn't known yet: the tab keeps a count's room with a placeholder, so the tabs
	 * don't widen and shift when it arrives. `undefined` for no count. Left out: no counts.
	 */
	count?: (view: ViewConfig) => number | null | undefined
}
