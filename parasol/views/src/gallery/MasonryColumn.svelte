<!--
  One column of a masonry gallery: its cards stacked, each its own height. The gallery deals its
  rows across the columns in turn (row 1 in the first, row 2 in the second…), so the order reads
  across as in a grid and a card never jumps column as pictures load. The column draws only the
  cards near the screen (design rule 86), on the gallery's own scroll, as a board column does on
  its own. Each card is a grid row of its own (the card its one cell), as on a board.
-->
<script lang="ts">
	import type { ViewModel } from '../view-model.svelte'
	import Card from './Card.svelte'
	import { pressItem } from '../parts/items'
	import { RowWindow } from '@parasolui/ui/list'

	let {
		vm,
		group,
		ids,
		scroller,
		root,
		reveals,
		width,
	}: {
		vm: ViewModel
		group: string
		/** This column's rows, top to bottom. */
		ids: string[]
		/** The gallery's scroll. */
		scroller: HTMLElement | undefined
		root: HTMLElement | undefined
		/** Where the gallery finds this column's reveal, for keyboard moves to an undrawn card. */
		reveals: Map<string, (id: string) => boolean>
		/** A card's width in CSS px (Card's `width`). */
		width?: number
	} = $props()

	let el = $state<HTMLDivElement>()
	let gap = $state(12)
	$effect(() => {
		if (el) gap = parseFloat(getComputedStyle(el).rowGap) || 0
	})

	const win = new RowWindow(
		() => ids.map((id) => ({ key: id })),
		() => (vm.view.gallery.cover || vm.view.gallery.preview ? 300 : 120),
		{ threshold: 30 },
	)
	$effect(() => (scroller ? win.scroller(scroller) : undefined))

	const key = $props.id()
	$effect(() => {
		reveals.set(key, (id) => {
			if (!ids.includes(id)) return false
			void win.reveal(id, () => el?.querySelector(`[data-row-id="${CSS.escape(id)}"]`))
			return true
		})
		return () => reveals.delete(key)
	})
</script>

<div bind:this={el} class="dv-col" role="rowgroup">
	<div class="dv-origin" {@attach win.body}></div>
	{#if win.range.top}<div style:height="{win.range.top}px" aria-hidden="true"></div>{/if}
	{#each win.visible as it (it.key)}
		<div role="row" {@attach win.on && win.measure(it.key, gap)}>
			<Card {vm} id={it.key} {group} fields={vm.fields} {width} onpick={(e) => pressItem(e, vm, it.key, root, 'masonry')} />
		</div>
	{/each}
	{#if win.range.bottom}<div style:height="{win.range.bottom}px" aria-hidden="true"></div>{/if}
</div>

<style>
	.dv-col {
		display: flex;
		flex-direction: column;
		gap: var(--parasol-space-3);
		min-width: 0;
	}
	.dv-col > :global(*) {
		flex-shrink: 0;
	}
	/* Where the cards start, for the window; it takes no room, so the column's gap isn't doubled. */
	.dv-col > .dv-origin {
		margin-bottom: calc(-1 * var(--parasol-space-3));
	}
	/* A card fills its row. */
	.dv-col > [role='row'] {
		display: flex;
		flex-direction: column;
	}
</style>
