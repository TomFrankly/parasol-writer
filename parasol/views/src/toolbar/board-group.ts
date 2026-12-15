/**
 * Switching a view's layout. Each layout keeps its own setup (core/view `rememberLayout`): the
 * properties it shows and their order, the cards' look, its grouping. A board needs groups to be
 * its columns: with none, switching to it groups by the first choice property (else the first
 * groupable one) and marks that grouping as the board's own. Leaving the board for a layout it
 * has no setup of yet drops a grouping it made, so a gallery or list it passes to isn't left
 * grouped; a grouping someone picked (Group panel, a column menu) stays.
 */
import type { Field } from '../core/model'
import { groupable } from '../core/types'
import { groupBy, rememberLayout, syncFields, type GroupRule, type ViewConfig, type ViewKind } from '../core/view'
import { layoutOf } from '../layouts'

/** A grouping the board switch made (saved with the view, so it holds across a reload). */
type AutoGroup = GroupRule & { auto?: true }

export const isAutoGroup = (view: ViewConfig) => !!(view.group as AutoGroup | null)?.auto

export function switchLayout(view: ViewConfig, fields: Field[], kind: ViewKind) {
	if (view.kind === kind) return
	const was = layoutOf(view.kind).grouped
	const back = rememberLayout(view, kind)
	// What came back may name a property that's gone since, or miss a new one.
	if (back && fields.length) syncFields(view, fields)
	const grouped = layoutOf(kind).grouped
	if (grouped && !view.group) {
		groupBy(view, fields.find((f) => f.type === 'choice' && groupable(f)) ?? fields.find((f) => groupable(f)) ?? null)
		if (view.group) (view.group as AutoGroup).auto = true
	} else if (!back && was && !grouped && isAutoGroup(view)) {
		view.group = null
	}
}
