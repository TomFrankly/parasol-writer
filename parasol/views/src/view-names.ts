/**
 * Views' names (design rule 100). A new view is called after its layout, "Table", or "Table 2"
 * when that's taken, and from then on that's its name like any other: it stays when the view's
 * layout changes (only the view's icon follows the layout), as Notion's views do. A view saved with
 * no name shows its layout's until its layout changes, which keeps that name for it (switchKind).
 *
 * Duplicate as (`copyAs`): a copy of a view in another layout, with the same filters and sorts, is
 * a new view, so it's named the way + names one.
 */
import type { Field } from './core/model'
import { newId, type ViewConfig, type ViewKind } from './core/view'
import { switchLayout } from './toolbar/board-group'

const LABELS: Record<ViewKind, string> = { table: 'Table', list: 'List', gallery: 'Gallery', board: 'Board', calendar: 'Calendar', graph: 'Graph' }

/** The layout's own name for a new view, numbered when another view already has it. */
export function newViewName(kind: ViewKind, taken: readonly string[]): string {
	const base = LABELS[kind] ?? 'View'
	if (!taken.includes(base)) return base
	let n = 2
	while (taken.includes(`${base} ${n}`)) n++
	return `${base} ${n}`
}

/**
 * A copy of `view` in the `kind` layout (Duplicate as): the same filters and sorts, a new id, named
 * after the layout ("Board", "Board 2" when that's taken), its icon the layout's. The layout's own
 * setup is the one the view had in it, if it has shown it (core/view `rememberLayout`), else the
 * view's own now; a board groups as switching to one does.
 */
export function copyAs(view: ViewConfig, kind: ViewKind, fields: Field[], taken: readonly string[]): ViewConfig {
	const copy: ViewConfig = JSON.parse(JSON.stringify(view))
	copy.id = newId('view')
	copy.name = newViewName(kind, taken)
	delete copy.icon
	copy.search = ''
	switchLayout(copy, fields, kind)
	return copy
}
