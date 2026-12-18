/**
 * A Block Tree database's source: the kit's MemorySource with what relations, rollups and formulas
 * need on top.
 *
 * - Relation: a `ref` property whose values name rows of another database (or its own) as
 *   `db-<database id>:<row id>`. The kit draws them and its Edit property offers Related to and
 *   Show on; the source says which databases there are (`relationTargets`) and makes a relation
 *   two-way (`setReverse`). The two sides of a two-way relation are both stored, and a change to
 *   one is copied to the other (`mirror`).
 * - Rollup: a read-only property worked out from a relation: one property of the related rows,
 *   counted, added up, averaged or listed. Its setting is kept in the field's `formula` as
 *   `rollup:{…}` and worked out by the source's formula runner.
 * - Formula: the kit's formula language (@parasolui/formula) over the row's other properties.
 */
import '@parasolui/formula'
import { formulaRunner } from '@parasolui/formula/views'
import type { Component } from 'svelte'
import { MemorySource, fieldKinds, type FieldCellProps, type FieldEditorProps, type MemoryRow } from '@parasolui/views'
import type { RecordCopy } from './page-store'
import { formatValue, hasRow, primaryField, refKind, type Edit, type Field, type FieldType, type FormulaRunner, type RelationTarget, type Value } from '@parasolui/views/core'

/** What a source needs to know of the other databases. */
export type DbWorld = {
	/** Every database that isn't in the trash. */
	list(): { id: string; name: string; icon?: string }[]
	/** A database's source once it has been read from the vault; null until then (or when it's gone). */
	source(db: string): DbSource | null
}

export const dbKind = (db: string) => `db-${db}`
export const dbOfKind = (kind: string) => (kind.startsWith('db-') ? kind.slice(3) : null)
export const refTo = (db: string, row: string) => `${dbKind(db)}:${row}`
/** A ref's database and row; null for anything that isn't a row of a database here. */
export const refParts = (ref: string) => {
	const db = dbOfKind(refKind(ref))
	return db ? { db, row: ref.slice(ref.indexOf(':') + 1) } : null
}
const refsOf = (v: Value): string[] => (Array.isArray(v) ? v.map(String) : typeof v === 'string' && v ? [v] : [])

// ── Rollups ──────────────────────────────────────────────────────────────────

export const ROLLUP_FNS = [
	{ id: 'show', label: 'Show original' },
	{ id: 'count', label: 'Count all' },
	{ id: 'values', label: 'Count values' },
	{ id: 'unique', label: 'Count unique values' },
	{ id: 'sum', label: 'Sum' },
	{ id: 'average', label: 'Average' },
	{ id: 'min', label: 'Min' },
	{ id: 'max', label: 'Max' },
	{ id: 'checked', label: 'Percent checked' },
] as const
export type RollupFn = (typeof ROLLUP_FNS)[number]['id']
/** A rollup's setting: the relation it reads through, the related rows' property, and what to work out. */
export type Rollup = { via: string; prop: string; fn: RollupFn }
const ROLLUP = 'rollup:'
export const rollupOf = (f: Pick<Field, 'formula'>): Rollup | null => {
	if (!f.formula?.startsWith(ROLLUP)) return null
	try {
		const r = JSON.parse(f.formula.slice(ROLLUP.length)) as Partial<Rollup>
		return { via: r.via ?? '', prop: r.prop ?? '', fn: ROLLUP_FNS.some((x) => x.id === r.fn) ? r.fn! : 'show' }
	} catch {
		return null
	}
}
export const rollupFormula = (r: Rollup) => ROLLUP + JSON.stringify(r)
const rollupType = (r: Rollup): FieldType => (r.fn === 'show' ? 'text' : 'number')

/** A value as text, as the views show it: a choice by its label, a date in its format, a relation by its rows' names. */
const shown = (v: Value, f: Field): string => (v === null || v === undefined || v === '' ? '' : formatValue(v, f))

function rollup(r: Rollup, fields: readonly Field[], read: (id: string) => Value, world: DbWorld): { value: Value; error?: string } {
	const via = fields.find((f) => f.id === r.via)
	if (!via || via.type !== 'ref') return { value: null, error: 'Pick a relation for this rollup.' }
	const refs = refsOf(read(via.id))
	if (r.fn === 'count') return { value: refs.length }
	const values: { v: Value; f: Field }[] = []
	for (const ref of refs) {
		const at = refParts(ref)
		const s = at && world.source(at.db)
		if (!s || !hasRow(s, at.row)) continue
		const f = s.fields.find((x) => x.id === r.prop) ?? primaryField(s)
		if (f) values.push({ v: s.cell(at.row, f.id).value, f })
	}
	const filled = values.filter(({ v }) => v !== null && v !== undefined && v !== '' && !(Array.isArray(v) && !v.length))
	const nums = filled.map(({ v }) => v).filter((v): v is number => typeof v === 'number' && Number.isFinite(v))
	switch (r.fn) {
		case 'show':
			return { value: filled.map(({ v, f }) => shown(v, f)).filter(Boolean).join(', ') }
		case 'values':
			return { value: filled.length }
		case 'unique':
			return { value: new Set(filled.map(({ v }) => JSON.stringify(v))).size }
		case 'sum':
			return { value: nums.reduce((a, b) => a + b, 0) }
		case 'average':
			return { value: nums.length ? Math.round((nums.reduce((a, b) => a + b, 0) / nums.length) * 100) / 100 : null }
		case 'min':
			return { value: nums.length ? Math.min(...nums) : null }
		case 'max':
			return { value: nums.length ? Math.max(...nums) : null }
		case 'checked':
			return { value: values.length ? Math.round((values.filter(({ v }) => v === true).length / values.length) * 100) : null }
	}
}

/** The formula language, with rollups worked out beside it. */
function runner(world: DbWorld): FormulaRunner {
	const formulas = formulaRunner()
	return {
		run(field, fields, read): { value: Value; error?: string } {
			const r = rollupOf(field)
			return r ? rollup(r, fields, read, world) : formulas.run(field, fields, read)
		},
		resultType(formula, field, fields): FieldType | undefined {
			const r = rollupOf({ formula })
			return r ? rollupType(r) : formulas.resultType?.(formula, field, fields)
		},
	}
}

// ── The property kinds the Add property menu offers ──────────────────────────

/** Set by the app: the picker a relation's value is edited with. */
let relationEditor: Component<FieldEditorProps> | undefined
let formulaCell: Component<FieldCellProps> | undefined
/** Set by the app: how a formula's or a rollup's value is drawn (a click on it opens its editor). */
export function setFormulaCell(c: Component<FieldCellProps>): void {
	formulaCell = c
}
/** The property whose formula or rollup editor is asked for (a click on one of its values); the app draws the editor. */
export const formulaAsk = $state<{ field: Field | null }>({ field: null })
export function setRelationEditor(c: Component<FieldEditorProps>): void {
	relationEditor = c
}

export const dbKinds = () =>
	fieldKinds([
		{ id: 'relation', type: 'ref', label: 'Relation', icon: 'lucide:arrow-up-right', addable: true, field: { many: true }, ...(relationEditor && { editor: relationEditor }) },
		{ id: 'rollup', type: 'text', label: 'Rollup', icon: 'lucide:search', addable: true, field: { readOnly: true, formula: rollupFormula({ via: '', prop: '', fn: 'show' }), computed: 'Worked out from a relation’s rows.' }, ...(formulaCell && { cell: formulaCell, live: true }) },
		{ id: 'formula', type: 'text', label: 'Formula', icon: 'lucide:sigma', addable: true, field: { readOnly: true, formula: '""' }, ...(formulaCell && { cell: formulaCell, live: true }) }, // not '': the kit's column menu lists "Edit formula…" only for a formula with text
	])

// ── The source ───────────────────────────────────────────────────────────────

export class DbSource extends MemorySource {
	/** True while this source is being written to match the other side of a relation: that write isn't mirrored back. */
	mirroring = false
	constructor(
		readonly db: string,
		fields: Field[],
		rows: MemoryRow[],
		private world: DbWorld,
	) {
		super(fields, rows, { kinds: dbKinds(), formulas: runner(world) })
	}

	relationTargets(): RelationTarget[] {
		return this.world.list().map((d) => ({ kind: dbKind(d.id), db: d.id, name: d.name, ...(d.icon && { icon: d.icon }), ...(d.id === this.db && { self: true }) }))
	}

	/** Makes a relation two-way (the related database gets a property listing the same links from its end), renames that property, or makes it one-way again. */
	setReverse(field: string, reverse: { name: string } | null) {
		const f = this.fields.find((x) => x.id === field)
		const to = f && (f.reverse?.db ?? dbOfKind(f.refKinds?.[0] ?? ''))
		const other = to ? this.world.source(to) : null
		if (!f || !to || !other) return
		if (!reverse) {
			if (f.reverse) MemorySource.prototype.removeField.call(other, f.reverse.id)
			this.updateField(field, { reverse: undefined })
			return
		}
		if (f.reverse) {
			other.updateField(f.reverse.id, { name: reverse.name })
			this.updateField(field, { reverse: { ...f.reverse, name: reverse.name } })
			return
		}
		// The new side starts empty: it mustn't be copied over this side's links before they're copied to it.
		other.mirroring = true
		let id: string
		try {
			id = other.addField('ref', reverse.name, undefined, { kind: 'relation', many: true, refKinds: [dbKind(this.db)], reverse: { db: this.db, id: field, name: f.name } })
		} finally {
			other.mirroring = false
		}
		const name = other.fields.find((x) => x.id === id)?.name ?? reverse.name
		this.updateField(field, { reverse: { db: to, id, name } })
		mirror(this, field, other)
	}

	/** Deletes a property; one side of a two-way relation takes the other with it (`delete`) or leaves it a one-way relation (the default). */
	override removeField(id: string, opts?: { reverse?: 'delete' | 'keep' }) {
		const f = this.fields.find((x) => x.id === id)
		const other = f?.reverse ? this.world.source(f.reverse.db) : null
		if (f?.reverse && other) {
			if (opts?.reverse === 'delete') MemorySource.prototype.removeField.call(other, f.reverse.id)
			else other.updateField(f.reverse.id, { reverse: undefined })
		}
		super.removeField(id)
	}

	/** Set by the workspace: a row's page was edited, with its text as it was before (Page History keeps versions of it). */
	edited?: (row: string, before: unknown) => void
	/** Set by the workspace: rows deleted here go to its Trash (the vault keeps them as they were), to restore later. */
	trash?: (rows: RecordCopy[]) => void
	/** Deleting a row moves it to the Trash: the row leaves the database, and the vault keeps it with its page. Undo brings it back. */
	override removeRows(ids: string[]) {
		const set = new Set(ids)
		const rows = this.trash ? ($state.snapshot(this.data.filter((r) => set.has(r.id))) as MemoryRow[]).map((r) => ({ id: r.id, values: r.values as Record<string, unknown>, body: $state.snapshot(this.bodies[r.id]) })) : []
		super.removeRows(ids)
		if (rows.length) this.trash?.(rows)
	}
	/** Takes rows away past the Trash: a note moved to another folder is there now. */
	removeForGood(ids: string[]) {
		super.removeRows(ids)
	}

	/** A row's page changed: its Last edited follows at once, as it does for a value (the kit stamps values only). */
	override setBody(row: string, doc: unknown) {
		const before = this.quiet ? null : this.bodies[row]
		super.setBody(row, doc)
		if (this.quiet) return
		this.edited?.(row, before)
		const stamps = this.fields.filter((f) => f.auto === 'edited')
		if (!stamps.length || !this.rows.includes(row)) return
		const at = new Date().toISOString()
		this.write(stamps.map((f) => ({ row, field: f.id, value: at })), 'Edit', `page:${row}`)
	}
	/** True while pages are being filled in, not edited (a new database's first rows, notes brought in): nothing is stamped. */
	quiet = false

	/** Draws worked-out values again (a rollup reads another database, which has changed). */
	recalculate() {
		// eslint-disable-next-line no-self-assign
		this.data = this.data
	}
}

/**
 * Copies one side of a two-way relation to the other: after it, row `b` of `to` lists row `a` of
 * `from` exactly when `a` lists `b`. Only values that differ are written.
 */
export function mirror(from: DbSource, field: string, to: DbSource) {
	const f = from.fields.find((x) => x.id === field)
	const g = f?.reverse && to.fields.find((x) => x.id === f.reverse!.id)
	if (!f || !g) return
	const want = new Map<string, string[]>()
	for (const a of from.rows) {
		for (const ref of refsOf(from.cell(a, f.id).value)) {
			const at = refParts(ref)
			if (at?.db !== to.db) continue
			want.set(at.row, [...(want.get(at.row) ?? []), refTo(from.db, a)])
		}
	}
	const edits: Edit[] = []
	for (const b of to.rows) {
		const have = refsOf(to.cell(b, g.id).value)
		const next = want.get(b) ?? []
		// Links to rows that are gone from `from` go; the order `to` already has is kept.
		const kept = [...have.filter((r) => next.includes(r)), ...next.filter((r) => !have.includes(r))]
		if (kept.length === have.length && kept.every((r, i) => r === have[i])) continue
		edits.push({ row: b, field: g.id, value: g.many ? kept : (kept.at(-1) ?? null) })
	}
	if (!edits.length) return
	to.mirroring = true
	try {
		to.write(edits, 'Edit relation')
	} finally {
		to.mirroring = false
	}
}
