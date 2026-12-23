<!--
  The board view: one column per group (the view always groups; switching to a board groups by
  the first choice property), its rows as cards stacked down it. Drag a card to another column to
  give it that column's value; a collapsed column turns into a narrow strip, which takes drops too.
  Press a column's header and drag to move the column (the group order turns Manual); its name is
  a menu (./ColumnHead.svelte). Hidden groups are listed at the end to show again, then New group
  when the view groups by a choice that takes new options. Pointer and keys are the
  item layouts' shared ones (../parts/items.ts). A view with sub-groups (ViewConfig.subgroup) draws
  them in place of the columns (./Subgroups.svelte).
-->
<script lang="ts">
	import { ParasolIcon } from '@parasolui/ui/icon'
	import { Button } from '@parasolui/ui/button'
	import { Tag } from '@parasolui/ui/tag'
	import { markScrolls, shellTooltip } from '@parasolui/ui/desktop'
	import { choiceHue } from '../hue'
	import { tick } from 'svelte'
	import type { ViewModel } from '../view-model.svelte'
	import Cards from './Cards.svelte'
	import ColumnHead from './ColumnHead.svelte'
	import NewGroup from '../parts/NewGroup.svelte'
	import { dragFrom, dropIndex, holdsTouch } from '@parasolui/ui/drag'
	import { liftGhost } from '../parts/ghost'
	import Subgroups from './Subgroups.svelte'
	import { subgroupRows } from './subgroups'
	import { allRows, rowCount, type RowGroup } from '../core/query'
	import LoadMore from '../parts/LoadMore.svelte'
	import BulkEditor from '../parts/BulkEditor.svelte'
	import { marquee } from '../parts/marquee'
	import { itemCopy, itemKey, lineStep } from '../parts/items'
	import { layoutMotion } from '../parts/reorder.svelte'

	let { vm }: { vm: ViewModel } = $props()

	let root = $state<HTMLDivElement>()
	// Cards and columns slide when the view re-sorts, filters or groups, and cascade in on the first render.
	layoutMotion(() => vm, () => root)
	// Where focus goes back to after a menu or the bulk bar acts (vm.refocus).
	$effect(() => {
		// The cleanup clears this model, not the next one the prop already gives.
		const m = vm
		vm.root = root ?? null
		// Its keys, for a key pressed while focus was nowhere (ViewHost hands it here).
		const keys = (e: KeyboardEvent) => itemKey(e, vm)
		vm.keys = keys
		return () => {
			if (m.root === root) m.root = null
			if (m.keys === keys) m.keys = null
		}
	})
	const width = $derived({ s: 220, m: 272, l: 320 }[vm.view.gallery.size])
	const groups = $derived<RowGroup[]>(vm.result.groups ?? [{ key: '', label: 'All', hue: undefined, rows: vm.result.rows, collapsed: false, total: allRows(vm.result).length, more: vm.result.more }])

	// Sub-groups (ViewConfig.subgroup) take the columns' place: their rows and arrow keys are Subgroups.svelte's.
	const subgroups = $derived(vm.result.subgroups)
	const columns = $derived(subgroups ? [] : groups)

	/**
	 * The board is a grid read column by column: each column a row group (its header a row, then a
	 * row per card, each card the row's one cell, then New), a folded column a row of its own. A
	 * column draws only the cards near its screen, so every row says where it sits (aria-rowindex)
	 * among them all (aria-rowcount): `first` is each column's first row.
	 */
	const rows = $derived.by(() => {
		const first = new Map<string, number>()
		let n = 1
		for (const g of groups) {
			first.set(g.key, n)
			n += g.collapsed ? 1 : 1 + g.rows.length + (g.more ? 1 : 0) + (vm.source.addRow ? 1 : 0)
		}
		return { first, count: n - 1 }
	})
	/** Groups hidden one by one (GroupRule.hidden), listed after the columns: a header row, then a row each. */
	const hiddenGroups = $derived(subgroups ? [] : (vm.result.hiddenGroups ?? []))
	const addsGroup = $derived(!subgroups && vm.canAddGroup)
	const rowTotal = $derived((subgroups ? subgroupRows(subgroups, !!vm.source.addRow).count : rows.count) + (hiddenGroups.length ? 1 + hiddenGroups.length : 0) + (addsGroup ? 1 : 0))

	/**
	 * A column dragged by its header: it lifts and follows the pointer across, a line shows where it
	 * will land, and dropping it moves the group there (ViewModel.moveGroup: the order turns Manual).
	 * A press that doesn't move is the header's click (its name's menu). On a touch screen the
	 * header is held a moment before it drags, so a swipe still scrolls the board.
	 */
	let colDrag = $state<{ key: string; at: number; x: number } | null>(null)
	function grabColumn(e: PointerEvent, key: string, menu: () => () => void) {
		const el = root
		if (!el || !vm.result.groups || subgroups) return
		const columnOf = () => el.querySelector<HTMLElement>(`[data-column-key="${CSS.escape(key)}"]`)
		let ghost: ReturnType<typeof liftGhost> | null = null
		dragFrom(e, {
			scroller: el,
			// A touch holds first (a swipe scrolls the board); held still, it opens the column's menu.
			hold: menu,
			start: () => {
				colDrag = { key, at: -1, x: 0 }
				const col = columnOf()
				if (col) ghost = liftGhost([col], e, { axis: 'x' })
			},
			move: (ev) => {
				ghost?.move(ev)
				const els = [...el.querySelectorAll<HTMLElement>(':scope > [data-column-key]')]
				const at = dropIndex(els, ev.clientX, 'x')
				const ref = els[Math.min(at, els.length - 1)]?.getBoundingClientRect()
				if (!ref) return
				const box = el.getBoundingClientRect()
				colDrag = { key, at, x: (at >= els.length ? ref.right + room.gap / 2 : ref.left - room.gap / 2) - box.left + el.scrollLeft }
			},
			end: (dragged, _, cancelled) => {
				const d = colDrag
				colDrag = null
				if (!dragged || !d || d.at < 0 || cancelled) return ghost?.drop('start')
				const from = columns.findIndex((c) => c.key === key)
				const to = d.at > from ? d.at - 1 : d.at
				if (to === from) return ghost?.drop('start')
				vm.moveGroup(key, to)
				ghost?.drop(columnOf)
			},
		})
	}

	/**
	 * Columns well off the screen across draw as an empty column as wide: a part coming in while
	 * the rows load then draws the columns on screen, not a column of cards for every group.
	 */
	let across = $state(0)
	let seen = $state(0)
	let room = $state({ start: 0, gap: 0 })
	$effect(() => {
		const el = root
		if (!el) return
		const style = getComputedStyle(el)
		room = { start: parseFloat(style.paddingInlineStart) || 0, gap: parseFloat(style.columnGap) || 0 }
		const on = () => ((across = el.scrollLeft), (seen = el.clientWidth))
		on()
		el.addEventListener('scroll', on, { passive: true })
		const sized = new ResizeObserver(on)
		sized.observe(el)
		return () => (el.removeEventListener('scroll', on), sized.disconnect())
	})
	/** About where each column starts across the board (a folded one as its strip, about a space-10 wide). */
	const lefts = $derived.by(() => {
		const at = new Map<string, number>()
		let x = room.start
		for (const g of columns) {
			at.set(g.key, x)
			x += (g.collapsed ? 40 : width) + room.gap
		}
		return at
	})
	let farWas = new Set<string>()
	/** The open columns more than a screen's width off it either side; none before the board has a width. */
	const far = $derived.by(() => {
		const out = new Set<string>()
		if (seen)
			for (const g of columns) {
				const x = lefts.get(g.key)!
				if (!g.collapsed && (x + width < across - seen || x > across + 2 * seen)) out.add(g.key)
			}
		// The same set while the same columns are far, so a scroll across wakes no column.
		if (out.size === farWas.size && [...out].every((k) => farWas.has(k))) return farWas
		return (farWas = out)
	})

	/** Each column's way to scroll an undrawn card into view (design rule 86), by group key. */
	const reveals = new Map<string, (id: string) => Promise<void> | false>()
	$effect(() => {
		// The cleanup clears this model, not the next one the prop already gives.
		const m = vm
		const claim = (id: string) => {
			for (const r of reveals.values()) {
				const shown = r(id)
				if (shown) return shown
			}
		}
		// A card in a column off the screen across: the board scrolls to the column, which then draws.
		const toColumn = async (id: string) => {
			const g = columns.find((c) => !c.collapsed && far.has(c.key) && c.rows.includes(id))
			if (!g || !root) return
			root.scrollLeft = (lefts.get(g.key) ?? 0) - room.start
			across = root.scrollLeft
			await tick()
			return claim(id)
		}
		// A row just added is in no column until the columns' next update: then its column takes it.
		vm.reveal = (id) => claim(id) ?? tick().then(() => claim(id) ?? toColumn(id))
		return () => (m.reveal = null)
	})
	// ← → go to the card beside in the next column, skipping folded and empty ones; ↓ ↑ walk
	// down the column and stop at its end.
	$effect(() => {
		// The cleanup clears this model, not the next one the prop already gives.
		const m = vm
		if (subgroups) return
		const arrow = (from: string, key: string) => {
			const cols = groups.map((g) => (g.collapsed ? [] : g.rows))
			if (key === 'ArrowRight' || key === 'ArrowLeft') return lineStep(cols, from, key === 'ArrowRight' ? 1 : -1)
			const col = cols.find((c) => c.includes(from))
			return col?.[Math.max(0, Math.min(col.length - 1, col.indexOf(from) + (key === 'ArrowDown' ? 1 : -1)))]
		}
		vm.arrow = arrow
		return () => {
			if (m.arrow === arrow) m.arrow = null
		}
	})
</script>

<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
<div bind:this={root} class="dv-board parasol-scroll-inset" role="grid" aria-label="Board" aria-multiselectable="true" aria-rowcount={rowTotal} tabindex="0" data-focus-park onkeydown={(e) => itemKey(e, vm) && e.preventDefault()} oncopy={(e) => itemCopy(e, vm)} data-testid="board" {@attach markScrolls()} {@attach marquee(vm)} {@attach holdsTouch}>
	{#if subgroups}<Subgroups {vm} {root} {reveals} {groups} {subgroups} {width} />{/if}
	{#each columns as g (g.key)}
		{#if g.collapsed}
			<div class="dv-strip-row" role="row" aria-rowindex={rows.first.get(g.key)} data-flip-key="column:{g.key}" data-column-key={g.key}>
				<div class="dv-strip-cell" role="gridcell">
					<!-- Collapsed, as in Notion and Linear: the label turned on its side (its option's pill kept), the bare count under it. -->
					<Button variant="ghost" class="dv-strip h-auto flex-col justify-start gap-2 px-1.5 py-2" onclick={() => vm.toggleGroup(g.key)} aria-expanded="false" aria-label="Expand {g.label}, {vm.said(rowCount(g))}" data-drop-group={g.key} data-parasol-row-button data-testid="board-strip" {@attach shellTooltip({ text: `Expand ${g.label}` })}>
						<ParasolIcon name="lucide:chevrons-left-right" class="size-3.5 flex-none opacity-60" />
						<span class="dv-strip-label font-medium">{#if g.hue}<Tag hue={choiceHue(g.hue)} label={g.label} size="sm" />{:else}{g.label}{/if}</span>
						<span class="dv-count dv-strip-count" data-testid="board-strip-count">{rowCount(g).toLocaleString()}</span>
					</Button>
				</div>
			</div>
		{:else if far.has(g.key)}
			<div class="dv-far" style:width="{width}px" aria-hidden="true" data-testid="board-column-far" data-column-key={g.key}></div>
		{:else}
			<div class="dv-column" class:lifted={colDrag?.key === g.key} role="rowgroup" aria-label={g.label} style:width="{width}px" data-testid="board-column" data-key={g.key} data-flip-key="column:{g.key}" data-column-key={g.key}>
				<div class="dv-head-row" role="row" aria-rowindex={rows.first.get(g.key)}>
					<ColumnHead {vm} {g} ongrab={vm.result.groups ? (e, menu) => grabColumn(e, g.key, menu) : undefined} />
				</div>
				<Cards {vm} group={g} {root} {reveals} first={(rows.first.get(g.key) ?? 1) + 1}>
					{#if g.more}
						<!-- The view's load limit keeps cards back in this column (ViewConfig.loadLimit). -->
						<div class="dv-new-row" role="row" aria-rowindex={(rows.first.get(g.key) ?? 1) + 1 + g.rows.length} data-testid="load-more-row">
							<div class="dv-new-cell" role="gridcell"><LoadMore {vm} group={vm.result.groups ? g.key : undefined} class="justify-start" /></div>
						</div>
					{/if}
					{#if vm.source.addRow}
						<div class="dv-new-row" role="row" aria-rowindex={(rows.first.get(g.key) ?? 1) + 1 + g.rows.length + (g.more ? 1 : 0)}>
							<div class="dv-new-cell" role="gridcell">
								<Button variant="ghost" size="sm" class="justify-start gap-1.5 font-normal text-muted-foreground" onclick={() => (g.key ? vm.addRowIn(g.key) : vm.addRow())} data-parasol-row-button data-testid="board-new"><ParasolIcon name="lucide:plus" class="size-3.5" />New</Button>
							</div>
						</div>
					{/if}
				</Cards>
			</div>
		{/if}
	{/each}
	{#if hiddenGroups.length}
		<!-- Notion's Hidden groups: each hidden group with its count; a click shows it again. -->
		<div class="dv-column dv-hidden" role="rowgroup" aria-label="Hidden groups" style:width="{width}px" data-testid="board-hidden-groups">
			<div class="dv-head-row" role="row" aria-rowindex={rows.count + 1}>
				<div class="dv-side-head" role="gridcell">Hidden groups</div>
			</div>
			{#each hiddenGroups as h, i (h.key)}
				<div class="dv-new-row" role="row" aria-rowindex={rows.count + 2 + i}>
					<div class="dv-new-cell" role="gridcell">
						<Button variant="ghost" size="sm" class="justify-start gap-2 font-normal" onclick={() => vm.showGroup(h.key)} data-parasol-row-button data-testid="board-show-group" {@attach shellTooltip({ text: 'Show' })}>
							<ParasolIcon name="lucide:eye" class="size-3.5 text-muted-foreground" />
							{#if h.hue}<Tag hue={choiceHue(h.hue)} label={h.label} size="sm" />{:else}<span class="min-w-0 truncate">{h.label}</span>{/if}
							<span class="dv-count">{rowCount(h).toLocaleString()}</span>
						</Button>
					</div>
				</div>
			{/each}
		</div>
	{/if}
	{#if addsGroup}
		<div class="dv-add-group" role="row" aria-rowindex={rowTotal} style:width="{width}px">
			<div class="dv-new-cell" role="gridcell"><NewGroup {vm} class="w-full justify-start" /></div>
		</div>
	{/if}
	{#if colDrag && colDrag.at >= 0}<div class="dv-col-drop" style:left="{colDrag.x}px" aria-hidden="true"></div>{/if}
</div>
<!-- Edit property and the bulk bar's buttons open their editor here, wherever the view is placed. -->
<BulkEditor {vm} />

<style>
	/* The board holds the focus for its keys (data-focus-park): the selected cards show where they are, and the keyboard ring goes on them (views.css). */
	/* No rubber band, only on an axis it scrolls (markScrolls): grown to fit inside a page that
	   scrolls, it must not end the wheel there. */
	.dv-board:global([data-scrolls-y]) {
		overscroll-behavior-y: none;
	}
	.dv-board:global([data-scrolls-x]) {
		overscroll-behavior-x: none;
	}
	.dv-board {
		/* Holds the copies of items that leave as they fade (motion/reorder). */
		position: relative;
		display: flex;
		align-items: flex-start;
		gap: var(--parasol-space-3);
		height: 100%;
		overflow: auto;
		padding: var(--parasol-space-3) var(--parasol-space-4);
		/* How far a column's cards sit in from its sides (Cards.svelte's padding, with its scrollbar
		   gutter where the kit draws the scrollbar). A column's head keeps the same inset, so its
		   name starts where the cards start and its buttons end where they end. */
		--dv-column-inset: var(--parasol-space-2);
	}
	@supports selector(::-webkit-scrollbar) {
		.dv-board {
			--dv-column-inset: calc(var(--parasol-scrollbar-gutter) + var(--parasol-focus-ring-width));
		}
	}
	.dv-column {
		display: flex;
		flex-direction: column;
		flex-shrink: 0;
		max-height: 100%;
		border-radius: var(--parasol-radius-12);
		/* A well: a shade off the page in a light theme (--muted, the hover fill, read too dark behind
		   the cards), a step lighter than the page in a dark one. */
		background: var(--color-parasol-drawer-well);
		/* Its cards lift above it (rule 82): the page's card colour in a light theme, a step lighter
		   than the well in a dark one (views.css --dv-well-card). */
		--card: var(--dv-well-card);
	}
	.dv-far {
		flex-shrink: 0;
	}
	/* The column being dragged by its header: its ghost follows the pointer, so it fades in place. */
	.dv-column.lifted {
		opacity: 0.4;
	}
	/* Where a dragged column will land: a line in the gap between two columns, the board's height. */
	.dv-col-drop {
		position: absolute;
		top: var(--parasol-space-3);
		bottom: var(--parasol-space-3);
		width: 2px;
		margin-left: -1px;
		border-radius: 1px;
		background: var(--primary);
		pointer-events: none;
	}
	.dv-side-head {
		display: flex;
		align-items: center;
		min-height: var(--parasol-space-10);
		padding-inline: var(--parasol-space-3);
		color: var(--muted-foreground);
		font-size: var(--parasol-type-label);
	}
	.dv-hidden {
		padding-bottom: var(--parasol-space-1);
	}
	.dv-add-group {
		display: flex;
		flex-shrink: 0;
	}
	.dv-count {
		color: var(--muted-foreground);
		font-variant-numeric: tabular-nums;
		font-size: var(--parasol-type-label);
	}
	/* A folded column: a row of its own (its one cell the strip), as tall as the board. */
	.dv-strip-row {
		display: flex;
		flex-shrink: 0;
		align-self: stretch;
		max-height: 100%;
	}
	.dv-strip-cell,
	.dv-new-cell {
		display: flex;
		flex-direction: column;
	}
	.dv-board :global(.dv-strip) {
		flex: 1;
		width: var(--parasol-space-10);
		border-radius: var(--parasol-radius-12);
		background: var(--color-parasol-drawer-well);
	}
	/* The label and the count run down the strip; a long label ends in an ellipsis before the count. */
	.dv-strip-label,
	.dv-strip-count {
		writing-mode: vertical-rl;
		white-space: nowrap;
	}
	.dv-strip-label {
		min-height: 0;
		max-height: 100%;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.dv-strip-count {
		flex: none;
	}
</style>
