<!--
  The graph view: rows as cards with arrows between them, from a ref property (Layout settings →
  Arrows from). A row that names another in it comes after it, so the arrow runs from the named row
  to this one; cards sit in columns by how far along they are. Drag a card to move it (⌘Z puts it
  back; Tidy up puts them all back). Drag from the dot on a card's right edge onto another card to
  link them; click an arrow and press Delete to unlink. A click on a card opens it, ⌘ or Shift
  selects. Read-only shows the same graph with no linking.
-->
<script lang="ts">
	import { SvelteMap } from 'svelte/reactivity'
	import { Button } from '@parasolui/ui/button'
	import { ParasolIcon } from '@parasolui/ui/icon'
	import type { ViewModel } from '../view-model.svelte'
	import NoMatches from '../parts/NoMatches.svelte'
	import BulkEditor from '../parts/BulkEditor.svelte'
	import { itemCopy, itemKey, pressItem } from '../parts/items'
	import { marquee } from '../parts/marquee'
	import { graphOf } from '../core/view'
	import Card from '../gallery/Card.svelte'
	import { arrowPath, edgesOf, placeAll, refsOf, withLink, withoutLink, type Edge, type Point } from './place'

	let { vm }: { vm: ViewModel } = $props()

	let root = $state<HTMLDivElement>()
	let canvas = $state<HTMLDivElement>()
	const g = $derived(graphOf(vm.view, vm.source.fields))
	const field = $derived(g.field)
	/** Links can be made and taken out: the source edits and the property isn't read-only. */
	const linkable = $derived(!!field && vm.source.can.edit !== false && !field.readOnly)
	const card = $derived({ s: 200, m: 240, l: 300 }[vm.view.gallery.size])
	const rows = $derived(vm.result.rows)
	const edges = $derived(field ? edgesOf(rows, (id) => refsOf(vm.cell(id, field.id).value)) : [])

	/** Each card's drawn height, as it lays out. */
	const heights = new SvelteMap<string, number>()
	const measure = (id: string) => (el: HTMLElement) => {
		const ro = new ResizeObserver(() => heights.set(id, el.offsetHeight))
		ro.observe(el)
		return () => ro.disconnect()
	}
	/** The card being dragged and where it is now (saved when it's let go). */
	let moving = $state<{ id: string; at: Point } | null>(null)
	const placed = $derived(placeAll(rows, edges, { card, colGap: 96, gap: 16, heightOf: (id) => heights.get(id) ?? 96, saved: moving ? { ...g.positions, [moving.id]: moving.at } : g.positions }))
	const box = (id: string) => {
		const p = placed.at.get(id) ?? { x: 0, y: 0 }
		return { ...p, w: card, h: heights.get(id) ?? 96 }
	}

	/** The arrow picked with a click (Delete unlinks it). */
	let picked = $state<Edge | null>(null)
	const isPicked = (e: Edge) => picked?.from === e.from && picked?.to === e.to
	/** A link being drawn: from a card's dot to the pointer. */
	let drawing = $state<{ from: string; to: Point; over: string | null } | null>(null)

	$effect(() => {
		// The cleanup clears this model, not the next one the prop already gives.
		const m = vm
		vm.root = root ?? null
		const keys = (e: KeyboardEvent) => arrowKey(e) || itemKey(e, vm)
		vm.keys = keys
		return () => {
			if (m.root === root) m.root = null
			if (m.keys === keys) m.keys = null
		}
	})
	// A picked arrow whose link has gone (undone, unlinked elsewhere) isn't picked any more.
	$effect(() => {
		if (picked && !edges.some(isPicked)) picked = null
	})

	/** Delete or Backspace unlinks the picked arrow; Esc lets go of it. */
	function arrowKey(e: KeyboardEvent): boolean {
		if (!picked) return false
		if (e.key === 'Escape') picked = null
		else if ((e.key === 'Delete' || e.key === 'Backspace') && linkable && field) {
			const { from, to } = picked
			const f = field
			vm.held([to], [f.id], () => vm.source.write([{ row: to, field: f.id, value: withoutLink(f, vm.cell(to, f.id).value, from) }], 'Unlink'))
			picked = null
		} else return false
		return true
	}

	/** Where the pointer is on the canvas. */
	const local = (e: PointerEvent): Point => {
		const r = canvas!.getBoundingClientRect()
		return { x: e.clientX - r.left, y: e.clientY - r.top }
	}

	/** A press on a card: ⌘ or Shift selects as everywhere; a drag moves the card; a click opens it. */
	function press(e: PointerEvent, id: string) {
		if (e.button !== 0 || !root || !canvas) return
		if ((e.target as HTMLElement).closest('button, a, input, [data-link-dot]')) return
		if (e.shiftKey || e.metaKey || e.ctrlKey) return pressItem(e, vm, id, root, 'grid')
		e.preventDefault()
		root.focus({ preventScroll: true })
		picked = null
		const start = local(e)
		const from = box(id)
		let moved = false
		const move = (m: PointerEvent) => {
			const p = local(m)
			if (!moved && Math.hypot(p.x - start.x, p.y - start.y) < 4) return
			moved = true
			// Snapped to an 8 px grid, so cards line up by eye; never off the canvas's top or left.
			const snap = (n: number) => Math.max(0, Math.round(n / 8) * 8)
			moving = { id, at: { x: snap(from.x + p.x - start.x), y: snap(from.y + p.y - start.y) } }
		}
		const up = () => {
			window.removeEventListener('pointermove', move)
			window.removeEventListener('pointerup', up)
			window.removeEventListener('pointercancel', up)
			if (moved && moving) vm.moveNode(id, moving.at)
			else {
				vm.sel.clear()
				vm.sel.rowAnchor = id
				vm.open(id)
			}
			moving = null
		}
		window.addEventListener('pointermove', move)
		window.addEventListener('pointerup', up)
		window.addEventListener('pointercancel', up)
	}

	/** A press on a card's dot: draws a link to the card it's let go on, which then comes after this one. */
	function linkFrom(e: PointerEvent, from: string) {
		if (e.button !== 0 || !field || !canvas) return
		e.preventDefault()
		e.stopPropagation()
		root?.focus({ preventScroll: true })
		picked = null
		const over = (m: PointerEvent) => {
			const id = document.elementFromPoint(m.clientX, m.clientY)?.closest<HTMLElement>('[data-node]')?.dataset.node ?? null
			return id && id !== from ? id : null
		}
		drawing = { from, to: local(e), over: null }
		const move = (m: PointerEvent) => (drawing = { from, to: local(m), over: over(m) })
		const up = (m: PointerEvent) => {
			window.removeEventListener('pointermove', move)
			window.removeEventListener('pointerup', up)
			window.removeEventListener('pointercancel', up)
			const to = over(m)
			drawing = null
			if (!to || !field) return
			const f = field
			vm.held([to], [f.id], () => {
				const value = withLink(f, vm.cell(to, f.id).value, from)
				if (value !== null) vm.source.write([{ row: to, field: f.id, value }], 'Link')
			})
		}
		window.addEventListener('pointermove', move)
		window.addEventListener('pointerup', up)
		window.addEventListener('pointercancel', up)
	}

	/** The line being drawn, from the dot to the pointer (or to the card under it). */
	const drawn = $derived.by(() => {
		if (!drawing) return null
		const a = box(drawing.from)
		const b = drawing.over ? box(drawing.over) : { x: drawing.to.x, y: drawing.to.y, w: 0, h: 0 }
		return arrowPath(a, b)
	})
	const PAD = 24
</script>

<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
<div bind:this={root} class="dv-graph parasol-scroll-inset" role="grid" aria-label="Graph" aria-multiselectable="true" tabindex="0" data-focus-park onkeydown={(e) => (arrowKey(e) || itemKey(e, vm)) && e.preventDefault()} oncopy={(e) => itemCopy(e, vm)} data-testid="graph" {@attach marquee(vm)}>
	{#if vm.empty}
		<div class="dv-graph-empty">
			<Button variant="ghost" class="dv-mock font-normal text-muted-foreground" onclick={() => vm.addRow()} data-testid="graph-new"><ParasolIcon name="lucide:plus" class="size-3.5" />Add {vm.words.row}</Button>
		</div>
	{:else if !rows.length}
		<div class="dv-empty"><NoMatches {vm} /></div>
	{:else}
		<div bind:this={canvas} class="dv-canvas" style:width="{placed.width + PAD}px" style:height="{placed.height + PAD}px">
			<svg class="dv-arrows" width={placed.width + PAD} height={placed.height + PAD} aria-hidden="true">
				<defs>
					<marker id="dv-graph-head" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
						<path d="M0,1 L9,5 L0,9 z" fill="context-stroke" />
					</marker>
				</defs>
				{#each edges as e (`${e.from}\u0000${e.to}`)}
					{@const d = arrowPath(box(e.from), box(e.to))}
					<g class="dv-arrow" class:picked={isPicked(e)} data-testid="graph-arrow" data-from={e.from} data-to={e.to}>
						<!-- svelte-ignore a11y_no_static_element_interactions (the arrows are drawn for the pointer; the links are the ref property's values, edited on each row's page) -->
						<path class="dv-arrow-hit" {d} onpointerdown={(ev) => { ev.stopPropagation(); ev.preventDefault(); root?.focus({ preventScroll: true }); picked = e }} />
						<path class="dv-arrow-line" {d} marker-end="url(#dv-graph-head)" />
					</g>
				{/each}
				{#if drawn}<path class="dv-arrow-line drawing" d={drawn} marker-end="url(#dv-graph-head)" />{/if}
			</svg>
			{#each rows as id (id)}
				{@const p = placed.at.get(id) ?? { x: 0, y: 0 }}
				<div class="dv-node" class:moving={moving?.id === id} class:target={drawing?.over === id} data-node={id} style:width="{card}px" style:transform="translate({p.x}px, {p.y}px)" {@attach measure(id)}>
					<!-- Each card is a row of the grid: the card, then the dot a link is drawn from (a cell of its own). -->
					<div class="dv-node-row" role="row">
						<Card {vm} {id} fields={vm.fields} onpick={(e) => press(e, id)} />
						{#if linkable}
							<span class="dv-dot-cell" role="gridcell"><button type="button" class="dv-dot" data-link-dot aria-label="Draw a link" tabindex={-1} onpointerdown={(e) => linkFrom(e, id)} data-testid="graph-dot"></button></span>
						{/if}
					</div>
				</div>
			{/each}
		</div>
	{/if}
</div>
<BulkEditor {vm} />

<style>
	.dv-graph {
		position: relative;
		height: 100%;
		overflow: auto;
		overscroll-behavior: none;
		padding: var(--parasol-space-4);
	}
	.dv-canvas {
		position: relative;
	}
	.dv-arrows {
		position: absolute;
		inset: 0;
		overflow: visible;
		pointer-events: none;
	}
	.dv-arrow-line {
		fill: none;
		stroke: var(--muted-foreground);
		stroke-width: 1.5;
	}
	.dv-arrow-line.drawing {
		stroke: var(--primary);
	}
	/* A wide, unseen line over each arrow, so it's easy to click. */
	.dv-arrow-hit {
		fill: none;
		stroke: transparent;
		stroke-width: 12;
		pointer-events: stroke;
		cursor: pointer;
	}
	@media (hover: hover) {
		.dv-arrow:hover .dv-arrow-line {
			stroke: var(--foreground);
		}
	}
	.dv-arrow.picked .dv-arrow-line {
		stroke: var(--primary);
		stroke-width: 2.5;
	}
	.dv-node {
		position: absolute;
		top: 0;
		left: 0;
		display: flex;
		flex-direction: column;
		transition: transform var(--parasol-duration-fast, 120ms) ease-out;
	}
	.dv-node-row {
		display: flex;
		flex-direction: column;
	}
	.dv-node.moving {
		z-index: 2;
		transition: none;
	}
	.dv-node.target :global([data-row-id]) {
		box-shadow: 0 0 0 2px var(--primary);
	}
	/* The dot a link is drawn from, on the card's right edge; shows while the card is hovered. */
	.dv-dot {
		position: absolute;
		top: 50%;
		right: calc(-1 * var(--parasol-space-1-5));
		width: var(--parasol-space-3);
		height: var(--parasol-space-3);
		margin-top: calc(-1 * var(--parasol-space-1-5));
		border-radius: 999px;
		background: var(--background);
		box-shadow: 0 0 0 1.5px var(--muted-foreground);
		cursor: crosshair;
		opacity: 0;
		transition: opacity var(--parasol-duration-fast, 120ms);
	}
	.dv-node:hover .dv-dot,
	.dv-dot:focus-visible {
		opacity: 1;
	}
	@media (hover: hover) {
		.dv-dot:hover {
			box-shadow: 0 0 0 2px var(--primary);
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.dv-node {
			transition: none;
		}
	}
	.dv-empty {
		color: var(--muted-foreground);
	}
	.dv-graph-empty > :global(.dv-mock) {
		width: 240px;
		height: calc(var(--parasol-space-12) * 2);
		border: 1px solid var(--border-subtle);
		border-radius: var(--parasol-radius-8);
		gap: var(--parasol-space-1-5);
	}
</style>
