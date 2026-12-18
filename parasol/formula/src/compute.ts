/**
 * Formula properties over plain rows, for a server or a client: given a row and the properties,
 * the values its formulas give. No views, no DOM, no Svelte: a Worker can store the results in
 * real columns on write (`computeRow`), and recompute only the formulas a change reaches
 * (`dependentFormulas`).
 *
 *   const formulas = formulaSet(properties)              // parse once per schema
 *   const out = formulas.computeRow(row, { now })        // { [propertyId]: { value, error? } }
 *   const stored = storedValue(out.total.value, 'number')
 *
 * A property reads another as `{{ref:<property id>}}` (ids, so a rename keeps formulas working).
 * A formula may read other formulas; a loop is an error in each property in it.
 */
import type { FormulaRegexEngine, FormulaValue, FormulaValueType, FormulaRegistry } from './types'
import { prepareFormula, runParsedFormula, type ParsedFormula } from './evaluator'
import { builtinFormulaRegistry } from './registry'
import { inferNodeType } from './infer'
import { lexFormula } from './lexer'
import { EMPTY, formatFormulaValue } from './values'

/** One property of a database, as much of it as formulas need. `type` uses Parasol UI's field types. */
export type FormulaProperty = {
	id: string
	name: string
	/** 'text' | 'number' | 'date' | 'choice' | 'multi' | 'checkbox' | 'url' | 'image' | 'ref', or the host's own. */
	type: string
	/** Set on a formula property. */
	formula?: string
}

export type ComputeOptions = {
	/** The clock (`now()`, `today()`); fixed for a run so it's deterministic. Default: the real time. */
	now?: () => Date
	regex?: FormulaRegexEngine
	/** How a stored value reads in a formula. Default: `formulaValueOf` by the property's type. */
	toFormula?: (value: unknown, property: FormulaProperty) => FormulaValue
}

export type Computed = { value: FormulaValue | null; error?: string }

/** The property ids a formula reads, in order of first use. */
export function formulaReferences(source: string): string[] {
	const seen = new Set<string>()
	for (const t of lexFormula(source).tokens) if (t.type === 'ref') seen.add(t.key)
	return [...seen]
}

/** A stored value as a formula reads it, by the property's type. Blank is empty. */
export function formulaValueOf(value: unknown, type: string): FormulaValue {
	if (value === null || value === undefined || value === '') return EMPTY
	if (Array.isArray(value)) return { type: 'list', value: value.map((v) => formulaValueOf(v, type === 'multi' || type === 'ref' ? 'text' : type)) }
	if (type === 'number' || typeof value === 'number') {
		const n = typeof value === 'number' ? value : Number(value)
		return Number.isFinite(n) ? { type: 'number', value: n } : EMPTY
	}
	if (type === 'checkbox' || typeof value === 'boolean') return { type: 'boolean', value: value === true || value === 1 || value === 'true' }
	if (type === 'date' && typeof value === 'string' && Number.isFinite(Date.parse(value))) return { type: 'date', value: { start: value, end: null } }
	if (typeof value === 'string') return { type: 'text', value }
	return { type: 'text', value: String(value) }
}

/**
 * A formula's value as it is stored in a column of `type` (Parasol UI's field types): a number, a
 * boolean, `YYYY-MM-DD` or an ISO time, a list of text, or text. Null when it has no value.
 */
export function storedValue(value: FormulaValue | null, type: string): string | number | boolean | string[] | null {
	if (!value || value.type === 'empty') return type === 'multi' ? [] : type === 'checkbox' ? false : null
	switch (type) {
		case 'number':
			return value.type === 'number' && Number.isFinite(value.value) ? value.value : null
		case 'checkbox':
			return value.type === 'boolean' ? value.value : false
		case 'date':
			return value.type === 'date' ? dayOrTime(value.value.start) : null
		case 'multi':
			return value.type === 'list' ? value.value.filter((v) => v.type !== 'empty').map((v) => formatFormulaValue(v)) : [formatFormulaValue(value)]
		default:
			return formatFormulaValue(value)
	}
}

/** A date that is a whole day (UTC midnight, as the language stores days) as `YYYY-MM-DD`; a moment as it is. */
function dayOrTime(start: string): string {
	if (/^\d{4}-\d{2}-\d{2}$/.test(start)) return start
	const d = new Date(start)
	if (Number.isNaN(d.getTime())) return start
	if (d.getUTCHours() === 0 && d.getUTCMinutes() === 0 && d.getUTCSeconds() === 0 && d.getUTCMilliseconds() === 0) return d.toISOString().slice(0, 10)
	return d.toISOString()
}

/** The Parasol UI field type a formula's values are stored as. */
export function fieldTypeOf(type: FormulaValueType): 'number' | 'checkbox' | 'date' | 'multi' | 'text' {
	switch (type) {
		case 'number':
			return 'number'
		case 'boolean':
			return 'checkbox'
		case 'date':
			return 'date'
		case 'list':
			return 'multi'
		default:
			return 'text'
	}
}

/** A property type as a formula reads it. */
export function valueTypeOf(type: string): FormulaValueType {
	switch (type) {
		case 'number':
			return 'number'
		case 'checkbox':
			return 'boolean'
		case 'date':
			return 'date'
		case 'multi':
		case 'ref':
			return 'list'
		default:
			return 'text'
	}
}

export type FormulaSet = {
	/** The formula properties in the order they can be computed (a formula after those it reads). */
	order: readonly string[]
	/** The formula properties in a loop (each reads itself through others). */
	loops: ReadonlySet<string>
	/** Every formula property's value in this row. Formulas see the values earlier ones gave. */
	computeRow(row: Readonly<Record<string, unknown>>, options?: ComputeOptions, only?: Iterable<string>): Record<string, Computed>
	/** The formula properties whose value can change when these properties change (directly or through other formulas). */
	dependentFormulas(changed: Iterable<string>): string[]
	/** The type a formula property's values have, from its text ('any' when only running it can tell). */
	resultType(id: string): FormulaValueType
	/** The parsed formula of a property, or undefined. */
	parsed(id: string): ParsedFormula | undefined
}

/** Parses every formula once and orders them; reuse it for every row until the properties change. */
export function formulaSet(properties: readonly FormulaProperty[], registry: FormulaRegistry = builtinFormulaRegistry): FormulaSet {
	const byId = new Map(properties.map((p) => [p.id, p]))
	const parsed = new Map<string, ParsedFormula>()
	const reads = new Map<string, string[]>()
	for (const p of properties) {
		if (!p.formula) continue
		parsed.set(p.id, prepareFormula(p.formula))
		reads.set(p.id, formulaReferences(p.formula).filter((k) => byId.has(k)))
	}
	// Depth-first order; a property met again while it's being visited is in a loop.
	const order: string[] = []
	const loops = new Set<string>()
	const state = new Map<string, 'visiting' | 'done'>()
	const visit = (id: string, path: string[]) => {
		const s = state.get(id)
		if (s === 'done') return
		if (s === 'visiting') {
			for (const p of path.slice(path.indexOf(id))) loops.add(p)
			return
		}
		state.set(id, 'visiting')
		for (const dep of reads.get(id) ?? []) if (parsed.has(dep)) visit(dep, [...path, id])
		state.set(id, 'done')
		order.push(id)
	}
	for (const id of parsed.keys()) visit(id, [])

	const readers = new Map<string, string[]>()
	for (const [id, deps] of reads) for (const d of deps) readers.set(d, [...(readers.get(d) ?? []), id])

	const types = new Map<string, FormulaValueType>()
	const resultType = (id: string): FormulaValueType => {
		const known = types.get(id)
		if (known) return known
		const p = parsed.get(id)
		types.set(id, 'any') // a loop reads as 'any'
		const t = p?.ast && !loops.has(id) ? inferNodeType(p.ast, { registry, refType: (key) => refType(key) }) : 'any'
		types.set(id, t)
		return t
	}
	const refType = (key: string): FormulaValueType => {
		const p = byId.get(key)
		if (!p) return 'any'
		return p.formula ? resultType(key) : valueTypeOf(p.type)
	}

	return {
		order,
		loops,
		resultType,
		parsed: (id) => parsed.get(id),
		dependentFormulas(changed) {
			const out = new Set<string>()
			const queue = [...changed]
			while (queue.length) {
				const id = queue.pop()!
				for (const r of readers.get(id) ?? []) if (!out.has(r)) (out.add(r), queue.push(r))
			}
			return order.filter((id) => out.has(id))
		},
		computeRow(row, options = {}, only) {
			const out: Record<string, Computed> = {}
			const want = only ? new Set(only) : null
			const toFormula = options.toFormula ?? ((v: unknown, p: FormulaProperty) => formulaValueOf(v, p.type))
			const now = options.now
			const resolveVariable = (key: string): FormulaValue => {
				const p = byId.get(key)
				if (!p) return EMPTY
				if (p.formula) {
					const done = out[key]
					if (done) return done.value ?? EMPTY
					// Not computed in this run (outside `only`): the row holds its stored value.
				}
				return toFormula(row[key], p)
			}
			for (const id of order) {
				if (want && !want.has(id)) continue
				if (loops.has(id)) {
					out[id] = { value: null, error: `${byId.get(id)!.name} reads itself through another formula.` }
					continue
				}
				const run = runParsedFormula(parsed.get(id)!, { registry, resolveVariable, now, regex: options.regex })
				out[id] = run.errors.length ? { value: null, error: run.errors[0].message } : { value: run.value }
			}
			return out
		},
	}
}
