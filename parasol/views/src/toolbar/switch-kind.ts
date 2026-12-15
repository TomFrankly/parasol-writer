import type { ViewKind } from '../core/view'
import type { ViewModel } from '../view-model.svelte'
import { layoutOf } from '../layouts'
import { switchLayout } from './board-group'

/**
 * Switches a view's layout, from its Layout settings. The view keeps its name (view-names.ts):
 * only its icon follows the layout. Each layout keeps its own properties, cards and grouping
 * (switchLayout), and a board groups by the first choice property when there's no grouping.
 */
export function switchKind(vm: ViewModel, kind: ViewKind) {
	if (vm.view.kind === kind) return
	vm.panel = null
	// A view with no name of its own showed its layout's: that name is now its own, so it stays.
	if (!vm.view.name.trim()) vm.view.name = layoutOf(vm.view.kind).label
	switchLayout(vm.view, vm.source.fields, kind)
}
