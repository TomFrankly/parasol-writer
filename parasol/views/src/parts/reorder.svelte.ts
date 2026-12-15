/**
 * The item layouts' motion (List, Table, Board, Gallery), from @parasolui/ui's motion/reorder:
 * - when the view's rows are rearranged (`vm.motion`: sort, filter, group, hidden rows, and a
 *   row let go after its edit under `holdRows`; not search), the items slide from their old places and the ones that leave fade (flourish 8,
 *   `flip-reorder`);
 * - on the layout's first render, the rows on screen come in as a short cascade (flourish 6,
 *   `stagger`).
 *
 *   layoutMotion(() => vm, () => root)
 *
 * Call it in a layout's script. Reduced motion and no Web Animations: nothing moves.
 */
import { tick, untrack } from 'svelte'
import { flourishOn } from '@parasolui/ui/flourish'
import { playReorder, snapshotItems, staggerIn } from '@parasolui/ui/motion'
import type { ViewModel } from '../view-model.svelte'

export function layoutMotion(
	vm: () => ViewModel,
	root: () => HTMLElement | undefined | null,
	{ stagger = true }: { stagger?: boolean } = {},
): void {
	let last: string | null = null
	// Before the DOM updates: where the items are, then once it shows the change, slide them.
	$effect.pre(() => {
		const now = vm().motion
		const was = last
		last = now
		if (was === null || was === now) return
		untrack(() => {
			const el = root()
			if (!el || !flourishOn('flip-reorder')) return
			const snap = snapshotItems(el)
			void tick().then(() => playReorder(el, snap))
		})
	})
	// The first render's cascade, once the layout has drawn its rows.
	let staggered = false
	$effect(() => {
		const el = root()
		if (!stagger || !el || staggered) return
		staggered = true
		if (!untrack(() => flourishOn('stagger'))) return
		void tick().then(() => staggerIn(el))
	})
}
