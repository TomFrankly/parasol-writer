/**
 * Dragging items (cards, list rows) in any layout that isn't the table: a ghost of what's held, a
 * drop line where it lands, and on release a move into place, into another group when it lands
 * in one (a board's column, a grouped gallery's section).
 *
 * The layout marks its parts:
 *   [data-drop-group="<group key>"]   a place items can land ("" when the view doesn't group)
 *   [data-drop-subgroup="<key>"]      on the same element, when it is one sub-group's part of the
 *                                     group (a board with sub-groups): a drop there gives both values
 *   [data-row-id] [data-group]        an item, and the group it shows in
 * and says how items flow in a group: 'y' (a list, a board column), 'grid' (a gallery) or
 * 'masonry' (a masonry gallery: columns of cards, dealt in order across them; its drop group
 * carries the group's order and column count, `masonryOrder`, so a drop lands in the slot it shows).
 *
 * With the kit's drop look set to 'gap' (`setDropLook`, a choice still open), a list
 * or a board column opens a gap where the drop lands, the items after it sliding down, in place of
 * the line. A gallery keeps the line.
 *
 * Where the view nests sub-items (`vm.canNest`, a list), a drop on the middle of a row makes what's
 * held its sub-items (the row is marked, `INTO`, in place of the line); a drop before a row takes
 * that row's parent, so a row can move under another parent or out to the top level. A held row's
 * sub-items go with it. A drop under one of the held rows themselves is refused.
 *
 * With the app's `vm.rowDrop` (ViewHost's `rowDrop`), what's held can also leave the view: a part
 * of the page outside it marked `[data-row-drop="<target>"]` (a sidebar's folder) takes the drop
 * when `accepts` says so, ringed as a sidebar row's drop inside is (`data-drop-inside`).
 */
import type { ViewModel } from '../view-model.svelte'
import { dragFrom, dropLine, dropLook, LIFTED, type DropLine } from '@parasolui/ui/drag'
import { liftGhost } from './ghost'

export type Flow = 'y' | 'grid' | 'masonry'

/** A masonry drop group's rows in order, and how many columns they're dealt across. */
const orders = new WeakMap<Element, { ids: string[]; cols: number }>()

/** Attach to a masonry gallery's drop group: its rows in order and its column count. */
export function masonryOrder(ids: string[], cols: number) {
	return (el: HTMLElement) => {
		orders.set(el, { ids, cols })
		return () => orders.delete(el)
	}
}

/** The mark on a part of the page outside the view that takes rows dragged out of it (ViewHost's `rowDrop`): its value names the target. */
export const ROW_DROP = 'data-row-drop'
/** The mark on the drop target the held rows are over, as a sidebar row's drop inside. */
const OUT_RING = 'data-drop-inside'

/** The class on the row a drop goes into, as its sub-item (the layout styles it). */
export const INTO = 'parasol-drop-into'

type Spot = { /** The row it goes into, as its sub-item. */ into?: string; /** The place it lands in: two can share a group key (a board's sub-groups), so the drop goes by the element. */ zone: HTMLElement; group: string; /** The zone's sub-group, when it has one. */ subgroup?: string; before: string | null; /** A drop right by the held card: nothing moves. */ stay?: boolean; line: { x: number; y: number; w: number; h: number } }

/**
 * `onhold`: what a long press on a touch screen does (opens the item's menu); a touch drags only
 * once held, so a swipe scrolls. It returns how to undo it when the held finger moves on to drag.
 * `outOnly`: the rows can't move in the view, only out of it (`vm.rowDrop`).
 */
export function dragItems(e: PointerEvent, opts: { vm: ViewModel; id: string; root: HTMLElement; flow: Flow; onclick?: () => void; onhold?: () => void | (() => void); outOnly?: boolean }) {
	const { vm, id, root, flow } = opts
	const held = root.querySelector<HTMLElement>(`[data-row-id="${CSS.escape(id)}"]`)
	if (!held) return
	const from = held.dataset.group ?? ''
	const home = held.closest<HTMLElement>('[data-drop-group]')
	const fromSub = home?.dataset.dropSubgroup
	/** Whether a spot is in the place the held card came from (its group, and its sub-group where the board has them). */
	const isHome = (s: Spot) => s.group === from && (s.subgroup === undefined || fromSub === undefined || s.subgroup === fromSub)
	/** A sub-group whose property can't take a dropped card's value takes no drop from another one. */
	const shut = (s: Spot) => s.subgroup !== undefined && fromSub !== undefined && s.subgroup !== fromSub && !vm.canMoveSubgroup
	const ids = vm.rowsFor(id)
	const nests = flow === 'y' && vm.canNest
	/** What's held, with the sub-items that go with it. */
	const held2 = nests ? [...ids, ...vm.subtreeOf(ids)] : ids
	/** The parent a drop at `s` gives (undefined: it doesn't touch parents), or false when it's refused. */
	const parentAt = (s: Spot): string | null | undefined | false => {
		if (!nests) return undefined
		const p = s.into ?? (s.before ? vm.parentOf(s.before) : null)
		return p && held2.includes(p) ? false : p
	}
	const reparents = (s: Spot) => {
		const p = parentAt(s)
		return p !== undefined && p !== false && ids.some((r) => vm.parentOf(r) !== p)
	}
	let target: HTMLElement | null = null
	const mark = (el: HTMLElement | null) => {
		if (el === target) return
		target?.classList.remove(INTO)
		target = el
		target?.classList.add(INTO)
	}
	/** The target outside the view the held rows are over, and would drop on. */
	let out: HTMLElement | null = null
	const ring = (el: HTMLElement | null) => {
		if (el === out) return
		out?.removeAttribute(OUT_RING)
		out = el
		out?.setAttribute(OUT_RING, '')
	}
	const outAt = (x: number, y: number) => {
		const drop = vm.rowDrop
		const el = drop ? document.elementFromPoint(x, y)?.closest<HTMLElement>(`[${ROW_DROP}]`) : null
		return el && !root.contains(el) && (drop!.accepts?.(ids, el.getAttribute(ROW_DROP)!) ?? true) ? el : null
	}
	let ghost: ReturnType<typeof liftGhost> | null = null
	let spot: Spot | null = null
	let line: DropLine | null = null
	const gap = flow === 'y' && dropLook() === 'gap' ? gapOpener(root, held, held2) : null

	dragFrom(e, {
		scroller: root,
		hold: opts.onhold ?? true,
		start: () => {
			ghost = liftGhost([held], e, { count: ids.length })
			for (const r of held2) root.querySelector(`[data-row-id="${CSS.escape(r)}"]`)?.classList.add(LIFTED)
			line = dropLine(held, root)
		},
		move: (ev) => {
			ghost?.move(ev)
			ring(outAt(ev.clientX, ev.clientY))
			// Over a target outside the view, or in a view whose rows only leave it: no place in the view.
			spot = out || opts.outOnly ? null : spotAt(root, ev.clientX, ev.clientY, flow, held2, gap?.shift, nests)
			if (spot && parentAt(spot) === false) spot = null
			if (!spot || (!vm.canMoveRows && isHome(spot) && !reparents(spot)) || shut(spot)) {
				gap?.open(null)
				line?.hide()
				mark(null)
				return
			}
			if (spot.into) {
				gap?.open(null)
				line?.hide()
				mark(root.querySelector<HTMLElement>(`[data-row-id="${CSS.escape(spot.into)}"]`))
				return
			}
			mark(null)
			// A gap where it lands stands in for the line, except in an empty group (nothing slides).
			if (gap?.open(spot)) line?.hide()
			else line?.show(spot.line)
		},
		end: (dragged, _, cancelled) => {
			gap?.close()
			line?.remove()
			mark(null)
			for (const el of root.querySelectorAll(`.${LIFTED}`)) el.classList.remove(LIFTED)
			const to = dragged && !cancelled ? out : null
			ring(null)
			if (to) {
				ghost?.drop(() => to)
				vm.rowDrop?.drop(ids, to.getAttribute(ROW_DROP)!)
				return
			}
			const moves = dragged && !cancelled && !!spot && !spot.stay && !shut(spot) && (reparents(spot) || !(isHome(spot) && (!vm.canMoveRows || spot.before === id)))
			// The ghost settles onto the card in its new place, or back where it was.
			ghost?.drop(moves ? () => root.querySelector(`[data-row-id="${CSS.escape(id)}"]`) : 'start')
			// A press the browser took for a scroll, or a long press, isn't a click.
			if (!dragged) return cancelled ? undefined : opts.onclick?.()
			if (!moves || !spot) return
			const group = vm.result.groups ? { from, to: spot.group } : undefined
			// In another sub-group's column, the card takes that sub-group's value with the column's.
			const p = parentAt(spot)
			const nest = p === undefined || p === false ? undefined : { parent: p }
			if (spot.subgroup !== undefined && fromSub !== undefined) vm.moveRowsBefore(ids, spot.before, group, { from: fromSub, to: spot.subgroup })
			else if (nest) vm.moveRowsBefore(ids, spot.before, group, undefined, nest)
			else vm.moveRowsBefore(ids, spot.before, group)
		},
	})
}

/**
 * Where a drop at (x, y) lands among the marked items under `root` (the same marks `dragItems`
 * reads), for a host that runs its own drag, such as the browser's drag and drop: the group, the
 * item it goes before (null: the end) and the line to draw there. `held`: the ids being dragged.
 */
export function dropSpot(root: HTMLElement, x: number, y: number, flow: Flow, held: string[]): { group: string; before: string | null; stay: boolean; line: { x: number; y: number; w: number; h: number } } | null {
	const s = spotAt(root, x, y, flow, held)
	return s && { group: s.group, before: s.before, stay: !!s.stay, line: s.line }
}

/**
 * Where a drop at (x, y) lands: the group under the pointer (or nearest), and the item it goes
 * before. `shift` is how far an item has slid aside for a gap, so the spots are where the items
 * sit, not where they've slid to.
 */
function spotAt(root: HTMLElement, x: number, y: number, flow: Flow, held: string[], shift?: (el: Element) => number, into = false): Spot | null {
	const groups = [...root.querySelectorAll<HTMLElement>('[data-drop-group]')]
	if (!groups.length) return null
	const under = document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-drop-group]')
	const zone = under && root.contains(under) ? under : nearest(groups, x, y)
	const group = zone.dataset.dropGroup ?? ''
	const subgroup = zone.dataset.dropSubgroup
	const items = [...zone.querySelectorAll<HTMLElement>('[data-row-id]')].filter((el) => !held.includes(el.dataset.rowId!))
	const T = 2
	if (!items.length) return { zone, group, subgroup, before: null, line: emptyLine(zone, flow) }
	if (flow === 'masonry') return masonrySpot(zone, group, items, x, y, held)

	const rect = (el: Element) => {
		const r = el.getBoundingClientRect()
		const d = shift?.(el) ?? 0
		return d ? new DOMRect(r.x, r.y - d, r.width, r.height) : r
	}
	for (const el of items) {
		const r = rect(el)
		// The middle half of a row, where rows nest: a drop there goes into it.
		if (into && flow === 'y' && y >= r.top + r.height / 4 && y <= r.bottom - r.height / 4) return { zone, group, subgroup, before: null, into: el.dataset.rowId!, line: { x: r.left, y: r.top, w: r.width, h: r.height } }
		const goesBefore = flow === 'y' ? y < r.top + r.height / 2 : y < r.top || (y <= r.bottom && x < r.left + r.width / 2)
		if (goesBefore) {
			const line = flow === 'y' ? { x: r.left, y: r.top - 3, w: r.width, h: T } : { x: r.left - 6, y: r.top, w: T, h: r.height }
			return { zone, group, subgroup, before: el.dataset.rowId!, line }
		}
	}
	const r = rect(items.at(-1)!)
	const line = flow === 'y' ? { x: r.left, y: r.bottom + 2, w: r.width, h: T } : { x: r.right + 5, y: r.top, w: T, h: r.height }
	return { zone, group, subgroup, before: null, line }
}

/**
 * The 'gap' drop look in a list or a board column: the items at and after where the drop lands
 * slide down by the held card's height and the group's gap, so the drop opens a space the size of
 * what's held. A drop right by the held card opens nothing: its own dimmed place is the space.
 */
function gapOpener(root: HTMLElement, held: HTMLElement, ids: string[]) {
	const slid = new Map<HTMLElement, number>()
	const h = held.getBoundingClientRect().height
	const space = (zone: Element) => parseFloat(getComputedStyle(zone).rowGap) || 8
	const set = (el: HTMLElement, by: number) => {
		if ((slid.get(el) ?? 0) === by) return
		if (by) slid.set(el, by)
		else slid.delete(el)
		el.style.transition = 'transform var(--parasol-spring-snappy-duration) var(--parasol-spring-snappy)'
		el.style.transform = by ? `translateY(${by}px)` : ''
	}
	return {
		shift: (el: Element) => slid.get(el as HTMLElement) ?? 0,
		/** Open the gap at `spot` (none: close it); false when there's nothing to slide (an empty group). */
		open(spot: Spot | null) {
			const want = new Map<HTMLElement, number>()
			let opened = false
			if (spot && !spot.stay) {
				// The zone the spot is in, not the first with its group key: a board's sub-groups each have one.
				const zone = root.contains(spot.zone) ? spot.zone : null
				const items = zone ? [...zone.querySelectorAll<HTMLElement>('[data-row-id]')].filter((el) => !ids.includes(el.dataset.rowId!)) : []
				const at = spot.before ? items.findIndex((el) => el.dataset.rowId === spot.before) : items.length
				// Where the held card already is, in its own group: nothing needs to move.
				const byHeld = !!zone?.contains(held) && at === items.filter((el) => el.compareDocumentPosition(held) & Node.DOCUMENT_POSITION_FOLLOWING).length
				opened = items.length > 0
				if (zone && !byHeld) for (const el of items.slice(at)) want.set(el, h + space(zone))
			}
			for (const el of [...slid.keys()]) if (!want.has(el)) set(el, 0)
			for (const [el, by] of want) set(el, by)
			return opened
		},
		/** Put every item back at once (the move that follows lays them out for real). */
		close() {
			for (const el of slid.keys()) {
				el.style.transition = 'none'
				el.style.transform = ''
				requestAnimationFrame(() => (el.style.transition = ''))
			}
			slid.clear()
		},
	}
}

/**
 * In a masonry gallery: before the card under the pointer in its column, or under the column's last
 * card. The rows are dealt across the columns in turn, so a drop takes the slot it shows (that
 * card's place in the order, or the column's next one), not "just before that card": a card moved
 * forward would otherwise land a column early, since every card after it moves back one.
 */
function masonrySpot(zone: HTMLElement, group: string, items: HTMLElement[], x: number, y: number, held: string[]): Spot {
	const rects = items.map((el) => ({ el, r: el.getBoundingClientRect() }))
	// The column under the pointer, or the nearest one across.
	const dist = (r: DOMRect) => (x < r.left ? r.left - x : x > r.right ? x - r.right : 0)
	const best = Math.min(...rects.map(({ r }) => dist(r)))
	const col = rects.filter(({ r }) => dist(r) === best).sort((a, b) => a.r.top - b.r.top)
	const o = orders.get(zone)
	const rest = o?.ids.filter((id) => !held.includes(id)) ?? []
	/** The row a drop into slot `k` (a place in the order, held rows counted) goes before. */
	const at = (k: number) => rest[k] ?? null
	const T = 2
	for (const { el, r } of col) {
		if (y >= r.top + r.height / 2) continue
		const id = el.dataset.rowId!
		const line = { x: r.left, y: r.top - 6, w: r.width, h: T }
		// Just under a held card in its own column: it stays where it is.
		const above = o?.ids[o.ids.indexOf(id) - o.cols]
		if (above && held.includes(above)) return { zone, group, before: null, stay: true, line }
		return { zone, group, before: o ? at(o.ids.indexOf(id)) : id, line }
	}
	const { el, r } = col.at(-1)!
	const last = el.dataset.rowId!
	const below = o?.ids[o.ids.indexOf(last) + o.cols]
	const line = { x: r.left, y: r.bottom + 5, w: r.width, h: T }
	if (below && held.includes(below)) return { zone, group, before: null, stay: true, line }
	return { zone, group, before: o ? at(o.ids.indexOf(last) + o.cols) : null, line }
}

/**
 * The line in a group with no items: where the first one will land, at the top of the group's
 * content box (inside its padding, so above whatever follows the items, a board column's New
 * row), as wide as an item there and as far above it as the line between two items.
 */
function emptyLine(zone: HTMLElement, flow: Flow) {
	const zb = zone.getBoundingClientRect()
	const cs = getComputedStyle(zone)
	const px = (v: string) => parseFloat(v) || 0
	const left = zb.left + px(cs.borderLeftWidth) + px(cs.paddingLeft)
	const top = zb.top + px(cs.borderTopWidth) + px(cs.paddingTop)
	const w = zone.clientWidth - px(cs.paddingLeft) - px(cs.paddingRight)
	const T = 2
	return flow === 'grid' ? { x: left - 6, y: top, w: T, h: 40 } : { x: left, y: top - 3, w, h: T }
}

function nearest(els: HTMLElement[], x: number, y: number) {
	let best = els[0]
	let bestD = Infinity
	for (const el of els) {
		const r = el.getBoundingClientRect()
		const dx = x < r.left ? r.left - x : x > r.right ? x - r.right : 0
		const dy = y < r.top ? r.top - y : y > r.bottom ? y - r.bottom : 0
		const d = dx * dx + dy * dy
		if (d < bestD) [best, bestD] = [el, d]
	}
	return best
}
