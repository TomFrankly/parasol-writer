// A random run of what people do in a view, over a memory source, held to three promises: an action
// changes only what it was aimed at (nothing else loses its value, and no row goes but by a delete);
// undo then redo gives back the same thing; and undoing everything gives back exactly the start.
// A run that breaks one is cut down to the fewest actions that still do, and printed with its seed.
import { describe, expect, it } from 'vitest'
import { MemorySource, type MemoryRow } from '../sources/memory.svelte'
import { ViewModel } from '../view-model.svelte'
import { makeView, type Field, type FieldType, type Value } from '../core'
import { NAME, opt } from './helpers'

function rng(seed: number) {
	let a = seed >>> 0
	return () => {
		a = (a + 0x6d2b79f5) >>> 0
		let t = Math.imul(a ^ (a >>> 15), 1 | a)
		t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296
	}
}
const FIELDS = (): Field[] => [
	structuredClone(NAME),
	{ id: 'note', name: 'Note', type: 'text' },
	{ id: 'n', name: 'N', type: 'number' },
	{ id: 'd', name: 'Day', type: 'date' },
	{ id: 's', name: 'Status', type: 'choice', options: [opt('a', 'A'), opt('b', 'B')] },
	{ id: 't', name: 'Tags', type: 'multi', options: [opt('x', 'X'), opt('y', 'Y')] },
	{ id: 'c', name: 'Done', type: 'checkbox' },
	{ id: 'up', name: 'Parent', type: 'ref' },
	{ id: 'title', name: 'Said', type: 'text', plain: true, formula: '{Name}: {N}' },
	{ id: 'lock', name: 'Locked', type: 'text', readOnly: true },
]
const ROWS = (): MemoryRow[] =>
	Array.from({ length: 8 }, (_, i) => ({
		id: `r${i}`,
		values: { name: `Row ${i}`, note: i % 2 ? { rich: [[{ text: `bold ${i}`, bold: true }]] } : `note\n${i}`, n: i * 1.123456789, d: `2026-0${i + 1}-1${i}`, s: i % 3 ? 'a' : 'b', t: i % 2 ? ['x', 'y'] : [], c: i % 2 === 0, lock: `kept ${i}`, ...(i > 4 ? { up: [`r${i - 4}`] } : {}) } as Record<string, Value>,
	}))
const TEXTS = ['words', '', '12.5', '2026-03-04', 'A', 'New one', 'X, Y', 'yes', 'a\tb\nc', '"q', '👩‍👩‍👧', '-0']
const TYPES: FieldType[] = ['text', 'number', 'date', 'choice', 'multi', 'checkbox', 'url', 'email']
const KINDS = ['type', 'clear', 'paste', 'fill', 'series', 'add', 'duplicate', 'delete', 'restore', 'move', 'sortOnce', 'sortView', 'retype', 'option', 'field', 'dupField', 'moveField', 'filter', 'group', 'regroup', 'search', 'body', 'arrive', 'hide', 'undo', 'redo'] as const
type Act = { kind: (typeof KINDS)[number]; a: number; b: number; c: number }

type State = { fields: Field[]; rows: { id: string; values: Record<string, Value> }[] }
const plain = <T>(v: T): T => v === undefined ? v : JSON.parse(JSON.stringify(v, (_, x) => (Object.is(x, -0) ? '-0' : x))) as T
const state = (s: MemorySource): State => plain({ fields: s.fields, rows: s.data.map((r) => ({ id: r.id, values: Object.fromEntries(Object.entries(r.values).sort(([a], [b]) => (a < b ? -1 : 1))) })) })
const key = (v: unknown) => JSON.stringify(v ?? null)

/** Runs `acts`; the first broken promise, else null. */
function run(acts: Act[], raw: boolean): string | null {
	const s = new MemorySource(FIELDS(), ROWS(), { raw })
	const vm = new ViewModel(s, makeView(s.fields, { kind: 'table' }))
	const start = state(s)
	const arrived: string[] = []
	const retyped = new Set<string>()
	const pick = <T>(list: readonly T[], n: number): T | undefined => list[n % Math.max(1, list.length)]
	for (const [i, { kind, a, b, c }] of acts.entries()) {
		const before = state(s)
		const bodies = plain(s.bodies)
		const shown = [...vm.rows]
		const shownFields = [...vm.fieldIds]
		const row = pick(shown, a)
		const field = pick(shownFields, b)
		/** What this action may change: rows, fields, and whether rows may go. */
		let may: { rows?: string[]; fields?: string[]; gone?: string[]; any?: boolean } = { rows: [] }
		const block = () => {
			if (!row || !field) return null
			vm.sel.pick({ row, field })
			vm.sel.pick({ row: pick(shown, a + (c % 3))!, field: pick(shownFields, b + (c % 2))! }, true)
			return { rows: [...vm.sel.block.rows], fields: [...vm.sel.block.fields] }
		}
		if (kind === 'type' && row && field) (vm.setAll([{ row, field }], pick(TEXTS, c)!), (may = { rows: [row], fields: [field] }))
		else if (kind === 'clear') {
			const at = block()
			if (at) (vm.clear(), (may = at))
		} else if (kind === 'paste') {
			const at = block()
			// A block of one column: the ragged and wide ones are copy-paste.svelte.test's.
			if (at) (vm.paste(pick(['one', 'one\ntwo', '3\n4\n5'], c)!), (may = { rows: shown.slice(shown.indexOf(at.rows[0]), shown.indexOf(at.rows[0]) + Math.max(3, at.rows.length)), fields: at.fields }))
		} else if (kind === 'fill') {
			const at = block()
			if (at) (vm.fillDown(), (may = { rows: at.rows.slice(1), fields: at.fields }))
		} else if (kind === 'series' && row && field) {
			const at = shown.indexOf(row)
			const into = shown.slice(at + 1, at + 3)
			vm.fillStretch({ from: [row], into, fields: [field], up: false })
			may = { rows: into, fields: [field] }
		} else if (kind === 'add') vm.addRow(c % 2 ? row : undefined)
		else if (kind === 'duplicate' && row) vm.duplicate([row])
		else if (kind === 'delete' && row && s.rows.length > 3) {
			const ids = [...new Set([row, pick(shown, a + c)!])]
			vm.removeRows(ids)
			may = { rows: [], gone: ids }
			for (const id of ids) if (!s.trashed().some((t) => t.id === id)) return `${i} ${kind}: ${id} is not in the Trash`
		} else if (kind === 'restore') {
			const t = pick(s.trashed(), a)
			if (t) {
				s.restoreRows([t.id])
				if (!s.rows.includes(t.id)) return `${i} restore: ${t.id} did not come back`
				// A property that changed type while the row was away: its value is read again, never emptied.
				const back = plain(s.data.find((r) => r.id === t.id)!.values)
				for (const [f, v] of Object.entries(plain(t.values))) if (retyped.has(f) ? key(v) !== 'null' && key(back[f]) === 'null' : key(back[f]) !== key(v)) return `${i} restore: ${t.id}.${f} came back different`
			}
		} else if (kind === 'move' && row && vm.canMoveRows) vm.moveRowsBefore([row], pick(shown, b) === row ? null : pick(shown, b)!)
		else if (kind === 'sortOnce' && field) vm.sortOnce([{ field, dir: c % 2 ? 'asc' : 'desc' }])
		else if (kind === 'sortView') {
			vm.view.sorts = field && c % 3 ? [{ field, dir: 'asc' }] : []
			if (c % 3 === 1) vm.sortViewOnce()
		} else if (kind === 'retype') {
			const f = pick(s.fields.filter((x) => !x.primary && !x.readOnly && !x.formula), b)
			if (f) (retyped.add(f.id), s.updateField(f.id, { type: pick(TYPES, c)! }), (may = { fields: [f.id] }))
		} else if (kind === 'option') {
			const f = pick(s.fields.filter((x) => x.options?.length), b)
			if (f) (s.updateField(f.id, { options: plain(f.options!).filter((_, k) => k !== c % f.options!.length) }), (may = { fields: [f.id] }))
		} else if (kind === 'field') {
			const f = pick(s.fields.filter((x) => !x.primary), b)
			if (f && s.fields.length > 4) (s.removeField(f.id), (may = { fields: [f.id] }))
		} else if (kind === 'dupField') {
			const f = pick(s.fields.filter((x) => !x.primary), b)
			const id = f && s.fields.length < 14 ? s.duplicateField(f.id) : undefined
			if (id) {
				may = { fields: [id] }
				if (s.data.some((r) => key(plain(r.values[id])) !== key(plain(r.values[f!.id])))) return `${i} dupField: the copy of ${f!.id} differs`
			}
		} else if (kind === 'moveField') s.moveField(pick(s.fields, b)!.id, pick(s.fields, c)!.id)
		else if (kind === 'filter') vm.view.filters = c % 2 && field ? [{ field, op: c % 4 === 1 ? 'empty' : 'filled' } as never] : []
		else if (kind === 'group') vm.view.group = c % 2 && s.fields.some((f) => f.id === 's') ? { field: 's', collapsed: c % 3 ? ['a'] : [] } : undefined
		else if (kind === 'regroup' && vm.canRegroup) {
			const g = vm.result.groups ?? []
			const from = pick(g.filter((x) => x.rows.length), a)
			const to = pick(g, c)
			if (from && to) {
				const id = pick(from.rows, b)!
				vm.moveRowsBefore([id], null, { from: from.key, to: to.key })
				may = { rows: [id], fields: [vm.view.group!.field] }
			}
		} else if (kind === 'search') vm.view.search = c % 2 ? 'row' : ''
		else if (kind === 'body' && row) s.setBody(row, { text: `page ${a}` })
		else if (kind === 'arrive') {
			s.put({ id: `in${i}-${a}`, values: { name: 'Arrived' } })
			arrived.push(`in${i}-${a}`)
		} else if (kind === 'hide' && row) vm.hide([row])
		else if (kind === 'undo' && s.canUndo) {
			s.undo()
			const undone = state(s)
			s.redo()
			if (key(state(s)) !== key(before)) return `${i} undo then redo is not what was there`
			s.undo()
			if (key(state(s)) !== key(undone)) return `${i} undo again differs`
			may = { any: true }
		} else if (kind === 'redo' && s.canRedo) (s.redo(), (may = { any: true }))
		const now = state(s)
		if (!may.any) {
			const at = new Map(now.rows.map((r) => [r.id, r.values]))
			const fields = new Set(now.fields.map((f) => f.id))
			for (const f of before.fields) if (!fields.has(f.id) && !may.fields?.includes(f.id)) return `${i} ${kind}: property ${f.id} went`
			for (const r of before.rows) {
				const v = at.get(r.id)
				if (!v) {
					if (may.gone?.includes(r.id)) continue
					return `${i} ${kind}: row ${r.id} went`
				}
				for (const f of new Set([...Object.keys(r.values), ...Object.keys(v)])) {
					if ((!may.rows || may.rows.includes(r.id)) && (!may.fields || may.fields.includes(f))) continue
					if (key(r.values[f]) !== key(v[f])) return `${i} ${kind}: ${r.id}.${f} went from ${key(r.values[f])} to ${key(v[f])}`
				}
				if (key(r.values.lock) !== key(v.lock) && !may.fields?.includes('lock')) return `${i} ${kind}: a locked value changed`
			}
		}
		if (kind !== 'body') for (const [id, doc] of Object.entries(bodies)) if (key(s.bodies[id]) !== key(doc)) return `${i} ${kind}: the page of ${id} changed`
	}
	while (s.canUndo) s.undo()
	const end = state(s)
	end.rows = end.rows.filter((r) => !arrived.includes(r.id))
	if (key(end) !== key(start)) return 'undoing everything is not the start'
	return null
}

function shrink(acts: Act[], raw: boolean): Act[] {
	for (let size = acts.length >> 1; size >= 1; size >>= 1)
		for (let i = 0; i + size <= acts.length; ) {
			const less = [...acts.slice(0, i), ...acts.slice(i + size)]
			if (run(less, raw)) acts = less
			else i += size
		}
	return acts
}

const RUNS = Number(process.env.DATA_LOSS_RUNS ?? 60)
const SEED = Number(process.env.DATA_LOSS_SEED ?? 1)

describe('a random run of actions loses nothing', () => {
	it.each([['rows kept as they are given', true], ['rows as Svelte state', false]] as const)('%s', (_, raw) => {
		for (let seed = SEED; seed < SEED + RUNS; seed++) {
			const next = rng(seed)
			const acts = Array.from({ length: 40 }, (): Act => ({ kind: KINDS[Math.floor(next() * KINDS.length)], a: Math.floor(next() * 1000), b: Math.floor(next() * 1000), c: Math.floor(next() * 1000) }))
			if (!run(acts, raw)) continue
			const few = shrink(acts, raw)
			expect.fail(`seed ${seed}: ${run(few, raw)}\n${few.map((x) => JSON.stringify(x)).join('\n')}`)
		}
	}, 110_000)
})
