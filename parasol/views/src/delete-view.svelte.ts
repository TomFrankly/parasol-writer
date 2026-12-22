/**
 * Deletes a saved view the way the views delete anything (design rule 97): at once, with a toast that
 * names it and whose Undo puts the view back where it was, as it was, selected if it was. The
 * toolbar's Delete does this; an app's own list of the views (a sidebar) calls it with its toaster.
 * `selected`: the view is the one on screen (`persistedViews` says so itself).
 */
import type { ToasterStore } from '@parasolui/ui/toast'
import type { ViewConfig } from './core/view'
import { layoutOf } from './layouts'
import type { PersistedViews } from './persisted-views.svelte'
import type { SavedViews } from './saved-views'
import { applyDraft, draftOf } from './view-draft'

/** `persistedViews`' own list is the state itself, so a view goes back into it; an app's own list has `restore`. */
const own = (views: SavedViews): views is SavedViews & PersistedViews => 'saved' in views && 'ready' in views

export function deleteView(views: SavedViews, view: ViewConfig, toaster: ToasterStore | null, selected = own(views) && views.current === view.id) {
	const at = views.all.findIndex((v) => v.id === view.id)
	if (!views.remove || at < 0) return
	const was = $state.snapshot(view) as ViewConfig
	const saved = own(views) ? ($state.snapshot(views.saved.find((v) => v.id === was.id)) as ViewConfig | undefined) : undefined
	views.remove(view)
	// The app may keep it (its last view), or ask first.
	if (views.all.some((v) => v.id === was.id)) return
	const back = () => {
		if (views.all.some((v) => v.id === was.id)) return
		if (views.restore) views.restore(structuredClone(was), at)
		else if (own(views)) {
			views.all.splice(at, 0, structuredClone(saved ?? was))
			const v = views.all.find((x) => x.id === was.id)!
			views.save?.(v)
			if (saved && views.save) applyDraft(v, draftOf(was))
		}
		if (selected) views.select(was.id)
	}
	toaster?.show({ status: 'success', title: `Deleted ${was.name || layoutOf(was.kind).label}`, action: views.restore || own(views) ? { label: 'Undo', undo: true, onClick: back } : undefined })
}
