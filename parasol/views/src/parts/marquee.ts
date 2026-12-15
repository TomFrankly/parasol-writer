/**
 * Box selection, for every layout: press anywhere in the view that isn't an item (a table row, a
 * card, a list row) or a control, and drag a box; every item it touches is selected, live, as the
 * box changes. ⇧ or ⌘ adds to what was selected. Near the edge of a scrolling view the view
 * scrolls and the box keeps growing from where it began. A press there without a drag lets go of
 * the selection, as a click on empty space does in a file manager.
 *
 *   <div class="dv-gallery" {@attach marquee(vm)}>…</div>
 *
 * Items are found by `data-row-id`, which every layout's items carry. The box itself is the kit's
 * (@parasolui/ui/list); this ties it to the view's selection.
 */
import { boxSelect } from '@parasolui/ui/list'
import type { ViewModel } from '../view-model.svelte'

/** Presses that are someone else's here besides items and controls: a table's header row. */
const IGNORE = '.dv-headrow'

export function marquee(vm: ViewModel) {
	return boxSelect({
		items: () => vm.rows,
		selected: () => vm.sel.rows,
		attr: 'rowId',
		ignore: IGNORE,
		boxClass: 'dv-marquee',
		onstart: () => vm.sel.clearRange(),
		select: (rows) => {
			vm.sel.clearRange()
			vm.sel.rows = rows
			if (!vm.sel.rowAnchor || !rows.includes(vm.sel.rowAnchor)) vm.sel.rowAnchor = rows[0] ?? null
		},
		clear: () => vm.sel.clear(),
	})
}
