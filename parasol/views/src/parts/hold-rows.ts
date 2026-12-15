/**
 * Whether the open row's page is being edited (ViewModel.pageEditing, for ViewHost's
 * `holdRows`): focus is in a field of the page (its title, a property's input, its text), or in a menu,
 * list or picker opened from the page (they hang outside it, in a portal). Focus going anywhere else
 * (a property's button once its editor shuts, the view, the sidebar) ends the edit.
 *
 * Works for ViewHost's own page and an app's (`page`), in the side pane, a center peek, a modal or
 * in place of the view: the page is what's in the host outside the view itself, or what carries the
 * host's page mark (`data-dv-page`).
 */
import type { ViewModel } from '../view-model.svelte'

/** A menu, list or picker that hangs outside what opened it. */
const POPUP = '[role="menu"], [role="listbox"], [role="dialog"]:not([data-dv-page]), [data-bits-floating-content-wrapper], [data-parasol-popover]'
/** A field you type into: a value can change on each key. */
const FIELD = 'input:not([type="checkbox"], [type="radio"], [type="button"], [type="submit"], [type="reset"], [type="range"], [type="color"], [type="file"]), textarea, select'

export const isField = (el: Element): boolean => el.matches(FIELD) || (el instanceof HTMLElement && el.isContentEditable)

export function watchPageEdits(vm: ViewModel, host: HTMLElement, pageKey: string): () => void {
	const doc = host.ownerDocument
	const inPage = (el: Element) => !!el.closest(`[data-dv-page="${CSS.escape(pageKey)}"]`) || (host.contains(el) && !el.closest('.dv-view'))
	/** Whether the last place focus was, outside any popup, was the page: a popup opened from there is part of its edit. */
	let fromPage = false
	const judge = (at: Element | null) => {
		if (!at || at === doc.body) return false
		if (inPage(at)) {
			fromPage = true
			return isField(at)
		}
		if (at.closest(POPUP)) return fromPage
		fromPage = false
		return false
	}
	const set = (on: boolean) => {
		if (vm.pageEditing !== on) vm.pageEditing = on
	}
	const focusin = (e: FocusEvent) => set(judge(e.target instanceof Element ? e.target : null))
	// Where focus went is only known once it has landed (nowhere, when a popup shut and took its field with it).
	let timer: ReturnType<typeof setTimeout> | undefined
	const focusout = () => {
		clearTimeout(timer)
		timer = setTimeout(() => set(judge(doc.activeElement)))
	}
	doc.addEventListener('focusin', focusin)
	doc.addEventListener('focusout', focusout)
	return () => {
		clearTimeout(timer)
		doc.removeEventListener('focusin', focusin)
		doc.removeEventListener('focusout', focusout)
		set(false)
	}
}
