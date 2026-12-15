/**
 * Unsaved view changes, as Notion's locked views, Linear's and Airtable's have them: changing what a
 * saved view shows (its filters, sorts, grouping, layout) is a change you try before you keep it.
 * The view shows it straight away and says it has unsaved changes; Save makes it the view's, Reset
 * puts the saved view back. Everything else about a view (its name, columns and widths, which
 * properties show, a layout's own options) is kept as soon as it changes.
 *
 * `draftOf` takes the parts that wait for Save, `sameDraft` compares two, `applyDraft` puts one
 * back on a view, and `savedCopy` is the view as last saved: the live view with its saved draft
 * parts, what a store keeps (persisted-views.svelte.ts).
 */
import { rememberLayout, type FilterItem, type GroupRule, type SortRule, type ViewConfig, type ViewKind } from './core/view'

/** The parts of a view that wait for Save: what the view shows, and how it's laid out. */
export type ViewDraft = {
	kind: ViewKind
	sorts: SortRule[]
	filters: FilterItem[]
	match: 'all' | 'any'
	group: GroupRule | null
	subgroup?: GroupRule
}

const clone = <T>(v: T): T => (v === undefined ? v : JSON.parse(JSON.stringify(v)))

export function draftOf(view: ViewConfig): ViewDraft {
	return clone({ kind: view.kind, sorts: view.sorts, filters: view.filters, match: view.match, group: view.group ?? null, subgroup: view.subgroup })
}

/** The same rows in the same order: what a reader would see as no change. */
export function sameDraft(a: ViewDraft, b: ViewDraft): boolean {
	// A filter with one rule matches the same rows whichever way `match` says.
	const matchOf = (d: ViewDraft) => (d.filters.length > 1 ? d.match : 'all')
	return (
		a.kind === b.kind &&
		matchOf(a) === matchOf(b) &&
		JSON.stringify(a.sorts) === JSON.stringify(b.sorts) &&
		JSON.stringify(a.filters) === JSON.stringify(b.filters) &&
		JSON.stringify(a.group ?? null) === JSON.stringify(b.group ?? null) &&
		JSON.stringify(a.subgroup ?? null) === JSON.stringify(b.subgroup ?? null)
	)
}

/**
 * Puts a draft's parts on the view. A layout it takes back brings its own properties and cards with
 * it (core/view `rememberLayout`); the view's name stays (view-names.ts).
 */
export function applyDraft(view: ViewConfig, draft: ViewDraft) {
	const d = clone(draft)
	rememberLayout(view, d.kind)
	view.sorts = d.sorts
	view.filters = d.filters
	view.match = d.match
	view.group = d.group ?? null
	if (d.subgroup) view.subgroup = d.subgroup
	else delete view.subgroup
}

/**
 * The view as last saved: a copy of the live view with the saved draft's parts. A typed search is
 * never part of it, as in Notion and Google Sheets: it's what one person is looking for right now,
 * not what the view shows everyone.
 */
export function savedCopy(view: ViewConfig, saved: ViewDraft | undefined): ViewConfig {
	const copy = clone(view)
	if (saved) applyDraft(copy, saved)
	copy.search = ''
	return copy
}
