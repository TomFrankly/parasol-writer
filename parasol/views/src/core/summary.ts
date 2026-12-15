/**
 * A summary under a column: a count, a sum, a range. Each kind says which field types it suits.
 * A field kind (./kinds) can offer its own list for its columns (`summaries`).
 */
import type { DataSource, Field, Value } from './model'
import type { FieldKinds, KindDefs } from './kinds'
import { formatValue, isEmpty, typeOf } from './types'

export type SummaryKind = {
	id: string
	label: string
	/** Whether a field's columns offer it. `kinds`: the source's field kinds, to read the field's definition through. */
	suits: (f: Field, kinds?: KindDefs) => boolean
	run: (vals: Value[], f: Field, kinds?: KindDefs) => string
	/**
	 * The summary as a value to order groups by (a number, or text that sorts), null for nothing to
	 * summarize. Parasol UI's own summaries don't need it; a field kind's own does, to be a group order.
	 */
	value?: (vals: Value[], f: Field) => number | string | null
}

const nums = (vals: Value[]) => vals.filter((v): v is number => typeof v === 'number')
const fmt = (n: number) => n.toLocaleString(undefined, { maximumFractionDigits: 2 })
const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : '–')
/** The least and greatest of many numbers: a loop, as spreading them into Math.min overflows the stack past ~100k. */
const least = (n: number[]) => n.reduce((a, b) => (b < a ? b : a), Infinity)
const most = (n: number[]) => n.reduce((a, b) => (b > a ? b : a), -Infinity)
const dates = (vals: Value[]) => vals.filter((v): v is string => typeof v === 'string' && !!v).sort()

export const SUMMARIES: SummaryKind[] = [
	{ id: 'count', label: 'Count', suits: () => true, run: (v) => v.length.toLocaleString() },
	{ id: 'filled', label: 'Filled', suits: (f) => f.type !== 'checkbox', run: (v) => v.filter((x) => !isEmpty(x)).length.toLocaleString() },
	{ id: 'empty', label: 'Empty', suits: (f) => f.type !== 'checkbox', run: (v) => v.filter(isEmpty).length.toLocaleString() },
	{ id: 'filled%', label: 'Percent filled', suits: (f) => f.type !== 'checkbox', run: (v) => pct(v.filter((x) => !isEmpty(x)).length, v.length) },
	{ id: 'unique', label: 'Unique', suits: (f) => f.type !== 'checkbox' && f.type !== 'image', run: (v) => new Set(v.filter((x) => !isEmpty(x)).map((x) => JSON.stringify(x))).size.toLocaleString() },
	{ id: 'checked', label: 'Checked', suits: (f) => f.type === 'checkbox', run: (v) => v.filter((x) => x === true).length.toLocaleString() },
	{ id: 'checked%', label: 'Percent checked', suits: (f) => f.type === 'checkbox', run: (v) => pct(v.filter((x) => x === true).length, v.length) },
	{ id: 'sum', label: 'Sum', suits: (f, kinds) => !!typeOf(f, kinds).numeric, run: (v) => fmt(nums(v).reduce((a, b) => a + b, 0)) },
	{ id: 'avg', label: 'Average', suits: (f, kinds) => !!typeOf(f, kinds).numeric, run: (v) => (nums(v).length ? fmt(nums(v).reduce((a, b) => a + b, 0) / nums(v).length) : '–') },
	{ id: 'min', label: 'Min', suits: (f, kinds) => !!typeOf(f, kinds).numeric, run: (v) => (nums(v).length ? fmt(least(nums(v))) : '–') },
	{ id: 'max', label: 'Max', suits: (f, kinds) => !!typeOf(f, kinds).numeric, run: (v) => (nums(v).length ? fmt(most(nums(v))) : '–') },
	{ id: 'earliest', label: 'Earliest', suits: (f) => f.type === 'date', run: (v, f, kinds) => (dates(v).length ? formatValue(dates(v)[0], f, kinds) : '–') },
	{ id: 'latest', label: 'Latest', suits: (f) => f.type === 'date', run: (v, f, kinds) => (dates(v).length ? formatValue(dates(v).at(-1)!, f, kinds) : '–') },
]

/** The summaries a field's columns offer: the ones that suit its type, or its kind's own list (FieldKindSpec.summaries). */
export function summariesFor(f: Field, kinds?: FieldKinds): SummaryKind[] {
	const usual = SUMMARIES.filter((k) => k.suits(f, kinds))
	return kinds?.of(f)?.summaries?.(usual) ?? usual
}

export function summarize(s: DataSource, rows: string[], f: Field, kind: string): string {
	const k = summariesFor(f, s.kinds).find((x) => x.id === kind)
	if (!k) return ''
	// Count needs no values: reading every row's would redraw it on any edit to any row.
	if (k.id === 'count') return rows.length.toLocaleString()
	return k.run(rows.map((r) => s.cell(r, f.id).value), f, s.kinds)
}

/**
 * A summary as a value to order by: a number for counts, shares and arithmetic, a date string for
 * earliest/latest, null when there's nothing to summarize (so it sorts last). Groups use it to
 * order themselves by a summary of their rows.
 */
export function summaryValue(s: DataSource, rows: string[], f: Field, kind: string): number | string | null {
	const k = summariesFor(f, s.kinds).find((x) => x.id === kind)
	if (!k) return null
	const v = rows.map((r) => s.cell(r, f.id).value)
	if (k.value) return k.value(v, f)
	const n = nums(v)
	const share = (a: number) => (v.length ? a / v.length : null)
	switch (kind) {
		case 'count': return v.length
		case 'filled': return v.filter((x) => !isEmpty(x)).length
		case 'empty': return v.filter(isEmpty).length
		case 'filled%': return share(v.filter((x) => !isEmpty(x)).length)
		case 'unique': return new Set(v.filter((x) => !isEmpty(x)).map((x) => JSON.stringify(x))).size
		case 'checked': return v.filter((x) => x === true).length
		case 'checked%': return share(v.filter((x) => x === true).length)
		case 'sum': return n.reduce((a, b) => a + b, 0)
		case 'avg': return n.length ? n.reduce((a, b) => a + b, 0) / n.length : null
		case 'min': return n.length ? least(n) : null
		case 'max': return n.length ? most(n) : null
		case 'earliest': return dates(v)[0] ?? null
		case 'latest': return dates(v).at(-1) ?? null
	}
	return null
}
