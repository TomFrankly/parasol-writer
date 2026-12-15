<!--
  A popout beside the scrollbar's thumb while a big list scrolls (flourish 101, big lists): where
  you are, "1,240 of 5,000", under the group's name when the view is grouped, as Google Sheets
  shows the row while you drag its scrollbar. It follows the thumb, shows only for a windowed list
  (RowWindow `on`, too long to draw at once) and fades a moment after the scrolling stops. It's
  for the eye only (aria-hidden); the row a screen reader is on says where it is.

    <ScrollPopout {win} {vm} rowOf={(it) => it.id} />
-->
<script lang="ts" module>
	/** How long the popout stays after the scrolling stops (ms). */
	export const SCROLL_POPOUT_MS = 800
	/** The smallest a scrollbar thumb is drawn (px), for where its middle is. */
	const MIN_THUMB = 24
</script>

<script lang="ts" generics="T extends { key: string }">
	import { untrack } from 'svelte'
	import type { RowWindow } from '@parasolui/ui/list'
	import { fixedFrameOf, toFixedFrame, type FixedFrame } from '@parasolui/ui/overlay'
	import type { ViewModel } from '../view-model.svelte'
	import { placeInGroup } from '../core/group-places'

	let { win, vm, rowOf }: { win: RowWindow<T>; vm: ViewModel; /** The row an item is (or starts with); none for a heading. */ rowOf: (item: T) => string | undefined } = $props()

	let shown = $state(false)
	/** In window pixels: the thumb's middle, and the scroller's inner right edge. */
	let place = $state({ top: 0, edge: 0 })
	let words = $state<{ group?: string; at: string } | null>(null)
	let last: number | null = null
	let hide: ReturnType<typeof setTimeout> | undefined

	// A positional window (a paged source's rows, or rows coming in parts) works without a Map of
	// every row: ungrouped, an item's place is its ordinal; grouped, its headings are items too, so a
	// row's place is found in the view's rows, and its group among the few groups.
	const ordinal = $derived(win.positional ? null : new Map(vm.result.rows.map((id, i) => [id, i])))
	const groupOf = $derived.by(() => {
		const m = new Map<string, string>()
		if (!win.positional) for (const g of vm.result.groups ?? []) for (const id of g.rows) m.set(id, g.label)
		return m
	})
	// The same words either way: a row in several groups (a multi-choice) counts by its last group.
	const labelOf = (id: string) => (win.positional ? vm.result.groups?.findLast((g) => placeInGroup(g.rows, id) >= 0)?.label : groupOf.get(id))

	/** Where the scroller is on the screen, taken once as a scroll starts (it doesn't move while one goes on). */
	let box: { top: number; edge: number } | null = null
	/** What the popout is placed against: the window, or an embedder's contained frame (taken once a scroll). */
	let frame: FixedFrame | null = null
	$effect(() => {
		const y = win.scrollTop
		const sc = win.element
		const first = last === null
		last = y
		if (first || !sc || !win.on) return
		// The heights the window read as the scroll came in: reading the scroller's own here, after
		// the rows for this frame were drawn, made the browser lay the page out an extra time a frame.
		const height = win.scrollHeight
		const client = win.clientHeight
		const range = height - client
		if (range <= 0) return
		if (!box || !untrack(() => shown)) {
			const r = sc.getBoundingClientRect()
			box = { top: r.top + sc.clientTop, edge: r.left + sc.clientLeft + sc.clientWidth }
			frame = null
		}
		// Where the thumb's middle is: the bar runs the scroller's height, and the thumb is the share
		// of the content that's in view.
		const thumb = Math.max(MIN_THUMB, (client * client) / height)
		place = {
			top: box.top + (y / range) * (client - thumb) + thumb / 2,
			edge: box.edge,
		}
		let id: string | undefined
		let i = win.indexAt(y + 1)
		for (; i < win.count && id === undefined; i++) id = rowOf(win.at(i))
		const grouped = !!vm.result.groups
		const n = id === undefined ? undefined : ordinal ? ordinal.get(id) : grouped ? vm.result.rows.lastIndexOf(id) : i - 1
		if (n === undefined || n < 0) return
		const all = ordinal || grouped ? vm.result.rows.length : win.count
		words = { group: grouped ? labelOf(id!) : undefined, at: `${(n + 1).toLocaleString()} of ${all.toLocaleString()}` }
		shown = true
		clearTimeout(hide)
		hide = setTimeout(() => (shown = false), SCROLL_POPOUT_MS)
	})
	$effect(() => () => clearTimeout(hide))

	/**
	 * Puts the popout beside the thumb. It's `position: fixed`, so inside an embedder's transform or
	 * containment (a demo in a frame) it's placed against that frame: window pixels go into it.
	 */
	function placed(node: HTMLElement) {
		frame ??= fixedFrameOf(node.parentElement)
		const at = toFixedFrame(frame, { left: place.edge, top: place.top })
		node.style.top = `${at.top}px`
		node.style.right = `${(frame.width ?? window.innerWidth) - at.left}px`
	}
</script>

{#if words}
	<div class="dv-scroll-pop" class:shown aria-hidden="true" data-testid="scroll-popout" {@attach placed}>
		{#if words.group}<span class="dv-scroll-pop-group">{words.group}</span>{/if}
		<span class="dv-scroll-pop-at">{words.at}</span>
	</div>
{/if}

<style>
	.dv-scroll-pop {
		position: fixed;
		z-index: var(--parasol-z-menu, 70);
		display: flex;
		flex-direction: column;
		align-items: flex-end;
		max-width: 16rem;
		margin-right: var(--parasol-space-3);
		padding: var(--parasol-space-1) var(--parasol-space-2);
		border-radius: var(--parasol-radius-6);
		background: var(--popover);
		color: var(--popover-foreground);
		box-shadow: var(--parasol-elevation-popover-ring);
		font-size: var(--parasol-type-label);
		white-space: nowrap;
		pointer-events: none;
		transform: translateY(-50%);
		opacity: 0;
		transition: opacity var(--parasol-duration-base) var(--parasol-ease-standard);
	}
	.dv-scroll-pop.shown {
		opacity: 1;
		transition-duration: var(--parasol-duration-fast);
	}
	.dv-scroll-pop-group {
		max-width: 100%;
		overflow: hidden;
		text-overflow: ellipsis;
		font-weight: 600;
	}
	.dv-scroll-pop-at {
		color: var(--muted-foreground);
		font-variant-numeric: tabular-nums;
	}
</style>
