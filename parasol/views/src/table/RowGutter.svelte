<!--
  A row's gutter, at the start of the row: its number, which turns into a checkbox when you point
  at it or it's selected (without checkboxes, ViewModel.checkboxes, it stays a number; without
  numbers, ViewModel.rowNumbers, the box shows only then) (press and drag down the gutter to select a run of rows), and a grip that
  moves the row when the view isn't sorted or grouped, or opens the row's menu (the view's
  right-click menu, under the grip) when clicked. A sorted view has no grip: its rows can't be moved.
-->
<script lang="ts">
	import { Button } from '@parasolui/ui/button'
	import type { ViewModel } from '../view-model.svelte'

	let {
		vm,
		id,
		n,
		hidden,
		noGrip,
		numbered,
		onselectdown,
		ongripdown,
	}: {
		vm: ViewModel
		id: string
		n: number
		hidden: boolean
		/** Sorted, rows can't be put in order by hand (nor dragged to another group): no grip to suggest
		 * they can. The row's menu is still a right-click, ⇧F10 or the ContextMenu key away. Worked out
		 * once for the table, not once a row. */
		noGrip: boolean
		/** A shown property numbers the rows already (Field.numbersRows): no second set of numbers here. */
		numbered: boolean
		onselectdown: (e: PointerEvent) => void
		ongripdown: (e: PointerEvent, open: () => void) => void
	} = $props()

	const on = $derived(vm.sel.isRow(id))
	// The view's one menu (the kit ContextMenu), under the grip. It's for the selected rows when this
	// is one of them; else this row becomes the selection.
	function openAt(grip: HTMLElement) {
		if (!vm.sel.isRow(id)) vm.sel.pickRow(id, 'only')
		const r = grip.getBoundingClientRect()
		vm.menu = { x: r.left, y: r.bottom + 4, row: id }
	}
</script>

<!-- svelte-ignore a11y_no_static_element_interactions -->
<!-- No space between its parts: every drawn row has one, and each space is a node to make. -->
<div class="dv-gutter" data-search-skip class:on class:nogrip={noGrip} oncontextmenu={(e) => (e.preventDefault(), vm.sel.isRow(id) || vm.sel.pickRow(id, 'only'), (vm.menu = { x: e.clientX, y: e.clientY, row: id }))}
	><Button
		variant="ghost"
		size="xs"
		class={['dv-grip h-5.5 w-4 px-0 text-muted-foreground', vm.canDragRows && 'cursor-grab']}
		aria-label="Move or open the menu for {vm.words.row} {n}"
		tabindex={-1}
		data-testid="grip"
		onpointerdown={(e) => {
			if (e.button !== 0) return
			e.preventDefault()
			e.stopPropagation()
			const grip = e.currentTarget as HTMLElement
			ongripdown(e, () => openAt(grip))
		}}
		onclick={(e) => e.preventDefault()}
		><!-- The grip's dots (design rule 88): six dots of radius 1, as one path. --><svg class="dv-dots" viewBox="0 0 8 14" aria-hidden="true"><path d="M1 2a1 1 0 1 0 2 0a1 1 0 1 0-2 0M5 2a1 1 0 1 0 2 0a1 1 0 1 0-2 0M1 7a1 1 0 1 0 2 0a1 1 0 1 0-2 0M5 7a1 1 0 1 0 2 0a1 1 0 1 0-2 0M1 12a1 1 0 1 0 2 0a1 1 0 1 0-2 0M5 12a1 1 0 1 0 2 0a1 1 0 1 0-2 0" /></svg></Button
	><!-- svelte-ignore a11y_no_static_element_interactions --><div class="dv-pick" class:nobox={!vm.checkboxes} data-testid="row-pick" onpointerdown={vm.checkboxes ? onselectdown : undefined}
		>{#if !numbered}<span class="dv-n">{n}</span>{/if}<span class="dv-box" aria-hidden="true">{#if on}<svg viewBox="0 0 16 16"><path d="M3.5 8.5l3 3 6-7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" /></svg>{/if}</span></div
	></div>

<style>
	/* The grip, the box and the number sit in the row's first line, as its values do, not in the
	   middle of a row a long value has grown. The pick area still runs the cell's full height. */
	.dv-gutter {
		display: grid;
		grid-template-columns: auto 1fr;
		grid-template-rows: var(--rowh) 1fr;
		align-items: center;
		height: 100%;
		padding-inline-start: var(--parasol-space-0-5);
	}
	.dv-gutter :global(.dv-grip) {
		grid-area: 1 / 1;
		opacity: 0;
	}
	.dv-dots {
		width: var(--parasol-space-2);
		height: var(--parasol-space-3-5);
		fill: currentColor;
	}
	/* focus-ok: the grip is a pointer handle (tabindex -1); the keyboard works the rows through the grid's own keys. */
	:global([role='row']:hover) .dv-gutter :global(.dv-grip),
	.dv-gutter :global(.dv-grip[data-state='open']) {
		opacity: 1;
	}
	.dv-gutter.nogrip :global(.dv-grip) {
		visibility: hidden;
	}
	.dv-pick {
		grid-row: 1 / -1;
		grid-column: 2;
		align-self: stretch;
		display: grid;
		grid-template-rows: var(--rowh);
		align-content: start;
		place-items: center;
		cursor: default;
	}
	.dv-n {
		grid-area: 1 / 1;
		color: var(--muted-foreground);
		font-size: var(--parasol-type-caption);
		font-variant-numeric: tabular-nums;
	}
	.dv-box {
		grid-area: 1 / 1;
		display: none;
		place-items: center;
		width: var(--parasol-space-4);
		height: var(--parasol-space-4);
		border-radius: var(--parasol-radius-4);
		border: 1px solid var(--control-border);
		background: var(--background);
		color: var(--primary-foreground);
	}
	.dv-box svg {
		width: var(--parasol-space-3);
	}
	.on .dv-box {
		background: var(--primary);
		border-color: var(--primary);
	}
	:global([role='row']:hover) .dv-box,
	.on .dv-box {
		display: grid;
	}
	:global([role='row']:hover) .dv-n,
	.on .dv-n {
		visibility: hidden;
	}
	/* No checkboxes (ViewHost's `checkboxes` off): the number stays, and no box comes up. */
	.dv-gutter .dv-pick.nobox .dv-box {
		display: none;
	}
	.dv-gutter .dv-pick.nobox .dv-n {
		visibility: visible;
	}
</style>
