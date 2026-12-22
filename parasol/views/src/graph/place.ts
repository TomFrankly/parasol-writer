// The graph view's placement: which rows a row's ref field points at (its parents), each row's
// column (how many steps from a row nothing points into), the automatic place of every card, and
// how a link is written back into the field.
import type { Field, Value } from '../core/model'

export type Point = { x: number; y: number }
export type Edge = { from: string; to: string }

/** Whether a ref value names a row: the row's id itself, or a global id whose part after the colon is it (`mix:one`). */
export function refIs(ref: string, row: string): boolean {
	if (ref === row) return true
	const i = ref.indexOf(':')
	return i >= 0 && ref.slice(i + 1) === row
}

/** A ref field's value as a list of refs, whether it holds one or several. */
export function refsOf(v: Value): string[] {
	if (Array.isArray(v)) return v.filter((x): x is string => typeof x === 'string' && !!x)
	return typeof v === 'string' && v ? [v] : []
}

/**
 * The arrows: for each row whose field names another shown row, an arrow from that row to it
 * (what it comes after → it). Refs to rows not shown, or to itself, draw nothing.
 */
export function edgesOf(rows: string[], refs: (row: string) => string[]): Edge[] {
	const out: Edge[] = []
	const seen = new Set<string>()
	for (const to of rows) {
		for (const r of refs(to)) {
			const from = rows.find((id) => refIs(r, id))
			if (!from || from === to) continue
			const key = `${from}\u0000${to}`
			if (seen.has(key)) continue
			seen.add(key)
			out.push({ from, to })
		}
	}
	return out
}

/**
 * Each row's column: 0 for a row nothing points into, else one more than the deepest row that
 * points into it (the longest way in). A loop doesn't push its rows on forever: a row met again
 * while its own column is being worked out counts as 0.
 */
export function depthsOf(rows: string[], edges: Edge[]): Map<string, number> {
	const into = new Map<string, string[]>()
	for (const e of edges) into.set(e.to, [...(into.get(e.to) ?? []), e.from])
	const depth = new Map<string, number>()
	const busy = new Set<string>()
	const walk = (id: string): number => {
		const known = depth.get(id)
		if (known !== undefined) return known
		if (busy.has(id)) return 0
		busy.add(id)
		let d = 0
		for (const p of into.get(id) ?? []) d = Math.max(d, walk(p) + 1)
		busy.delete(id)
		depth.set(id, d)
		return d
	}
	for (const id of rows) walk(id)
	return depth
}

export type Placement = { at: Map<string, Point>; width: number; height: number }

/**
 * Every card's top-left corner: its column across (`colWidth` apart), stacked down the column in
 * the view's order by each card's height (`heightOf`) with `gap` between. A row with a saved
 * place (`saved`, dragged there) sits there instead. `width` and `height` are the room it all takes.
 */
export function placeAll(rows: string[], edges: Edge[], opts: { card: number; colGap: number; gap: number; heightOf: (id: string) => number; saved?: Record<string, Point> }): Placement {
	const depth = depthsOf(rows, edges)
	const tops: number[] = []
	const at = new Map<string, Point>()
	let width = 0
	let height = 0
	for (const id of rows) {
		const h = opts.heightOf(id)
		const s = opts.saved?.[id]
		let p: Point
		if (s) p = { x: s.x, y: s.y }
		else {
			const col = depth.get(id) ?? 0
			p = { x: col * (opts.card + opts.colGap), y: tops[col] ?? 0 }
			tops[col] = p.y + h + opts.gap
		}
		at.set(id, p)
		width = Math.max(width, p.x + opts.card)
		height = Math.max(height, p.y + h)
	}
	return { at, width, height }
}

/** The ref a link writes for row `id` into `field`: `kind:id` when the field points at one kind and the id is bare, else the id. */
export function refFor(field: Field, id: string): string {
	return field.refKinds?.length === 1 && !id.includes(':') ? `${field.refKinds[0]}:${id}` : id
}

/** The field's new value with a link to `from` added (several: appended; one: replaced), or null when it's already there. */
export function withLink(field: Field, v: Value, from: string): Value | null {
	const refs = refsOf(v)
	if (refs.some((r) => refIs(r, from))) return null
	const ref = refFor(field, from)
	return field.many ? [...refs, ref] : ref
}

/** The field's new value with the link to `from` taken out. */
export function withoutLink(field: Field, v: Value, from: string): Value {
	const left = refsOf(v).filter((r) => !refIs(r, from))
	// Several left where the property takes one now (a source that kept them): they stay.
	return field.many || left.length > 1 ? left : (left[0] ?? null)
}

/** An arrow's path: a curve from the right edge of `a` to the left edge of `b` (each a box), bending round when `b` sits left of `a`. */
export function arrowPath(a: { x: number; y: number; w: number; h: number }, b: { x: number; y: number; w: number; h: number }): string {
	const x1 = a.x + a.w
	const y1 = a.y + a.h / 2
	const x2 = b.x
	const y2 = b.y + b.h / 2
	const bend = Math.max(40, Math.abs(x2 - x1) / 2)
	return `M${x1},${y1} C${x1 + bend},${y1} ${x2 - bend},${y2} ${x2},${y2}`
}
