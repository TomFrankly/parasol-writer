/**
 * What a view shows, as the query on its address (flourish 106, "the URL remembers"): its sorts,
 * group, filter and search, so a link, a bookmark or a reload shows the same rows.
 *
 *   sort=priority,-added      by Priority, then Added newest first (- is descending)
 *   group=status              grouped by Status
 *   filter=[…]&match=any      the rules (JSON: a rule is [field, test, value], a group {m, r: [rules and groups]})
 *   q=draft                   the search
 *
 * `viewQuery` writes it (empty when the view has none of these); `applyViewQuery` sets a view from
 * one, leaving out what names a field the source doesn't have. Ids are the view's own business:
 * a rule from an address gets a new one.
 */
import type { Field, Value } from './model'
import { groupable } from './types'
import { groupBy, isFilterGroup, MAX_FILTER_DEPTH, newId, type FilterItem, type FilterRule, type ViewConfig } from './view'

/** A rule in the address: `through` (FilterRule.through) comes fourth, after a value (null when none). */
type RuleJSON = [field: string, op: string, value?: Value, through?: string]
type ItemJSON = RuleJSON | { m: 'all' | 'any'; r: ItemJSON[] }

const ruleJSON = (r: FilterRule): RuleJSON => (r.through ? [r.field, r.op, r.value ?? null, r.through] : r.value == null ? [r.field, r.op] : [r.field, r.op, r.value])
const itemJSON = (x: FilterItem): ItemJSON => (isFilterGroup(x) ? { m: x.match, r: x.rules.map(itemJSON) } : ruleJSON(x))

export function viewQuery(view: ViewConfig): string {
	const q = new URLSearchParams()
	if (view.sorts.length) q.set('sort', view.sorts.map((s) => (s.dir === 'desc' ? '-' : '') + s.field).join(','))
	if (view.group) q.set('group', view.group.field)
	if (view.filters.length) {
		q.set('filter', JSON.stringify(view.filters.map(itemJSON)))
		if (view.match === 'any') q.set('match', 'any')
	}
	if (view.search) q.set('q', view.search)
	return q.toString()
}

export function applyViewQuery(view: ViewConfig, query: string, fields: Field[]) {
	const q = new URLSearchParams(query)
	const has = (id: string) => fields.some((f) => f.id === id)

	const sorts = (q.get('sort') ?? '')
		.split(',')
		.filter(Boolean)
		.map((s) => ({ field: s.replace(/^-/, ''), dir: s.startsWith('-') ? ('desc' as const) : ('asc' as const) }))
		.filter((s) => has(s.field))
	if (JSON.stringify(sorts) !== JSON.stringify(view.sorts)) view.sorts = sorts

	const g = q.get('group')
	const gf = g ? fields.find((f) => f.id === g) : undefined
	if ((gf && groupable(gf) ? gf.id : null) !== (view.group?.field ?? null)) groupBy(view, gf ?? null)

	let items: ItemJSON[] = []
	try {
		const parsed = JSON.parse(q.get('filter') ?? '[]')
		if (Array.isArray(parsed)) items = parsed
	} catch {
		// A filter that isn't JSON (a hand-typed address) shows every row rather than failing.
	}
	const rule = (r: unknown): FilterRule | null => (Array.isArray(r) && typeof r[0] === 'string' && typeof r[1] === 'string' && has(r[0]) ? { id: newId('filter'), field: r[0], op: r[1], value: (r[2] as Value) ?? null, ...(typeof r[3] === 'string' && r[3] ? { through: r[3] } : {}) } : null)
	// `level`: how deep the list holding `x` is (the view's own is 1). A group that would nest past
	// MAX_FILTER_DEPTH is left out, as a rule on a field the source doesn't have is: an address can't
	// build a filter the panel couldn't.
	const item = (x: ItemJSON, level: number): FilterItem[] => {
		if (Array.isArray(x)) {
			const r = rule(x)
			return r ? [r] : []
		}
		if (level >= MAX_FILTER_DEPTH) return []
		const rules = (Array.isArray(x?.r) ? x.r : []).flatMap((y) => item(y, level + 1))
		return rules.length ? [{ id: newId('group'), match: x.m === 'any' ? 'any' : 'all', rules }] : []
	}
	const filters = items.flatMap((x) => item(x, 1))
	const match = q.get('match') === 'any' ? 'any' : 'all'
	// Only a change is written, so the view (and what saves it) isn't touched by an address that says what it already shows.
	const same = (a: FilterItem[], b: FilterItem[]) => JSON.stringify(a.map(itemJSON)) === JSON.stringify(b.map(itemJSON))
	if (!same(filters, view.filters)) view.filters = filters
	if (view.match !== match) view.match = match

	const search = q.get('q') ?? ''
	if (view.search !== search) view.search = search
}
