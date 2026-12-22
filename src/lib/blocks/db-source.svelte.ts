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
import { untrack, type Component } from 'svelte'
import { SvelteMap, SvelteSet } from 'svelte/reactivity'
import { MemorySource, fieldKinds, type FieldCellProps, type FieldEditorProps, type MemoryRow } from '@parasolui/views'
import { isCut, openingOf } from './opening'
import type { RecordCopy, RowText } from './page-store'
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

/** How many texts stay read, and how many characters of them; past either, the ones not looked at for longest go. */
const KEEP = 20
let keepChars = 10_000_000
/** A phone keeps less. */
export function setKeepChars(n: number): void {
	keepChars = n
}
/** A text longer than this isn't read before it's asked for. */
const AHEAD_CHARS = 1_000_000
/** The rows opened last whose text always stays: their pages may be on screen. */
const OPEN = 3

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
	toTrash?: (rows: RecordCopy[]) => void
	/** Deleting a row moves it to the Trash: the row leaves the database, and the vault keeps it with its page. Undo brings it back. */
	override removeRows(ids: string[]) {
		const set = new Set(ids)
		const rows = this.toTrash ? ($state.snapshot(this.data.filter((r) => set.has(r.id))) as MemoryRow[]).map((r) => ({ id: r.id, values: r.values as Record<string, unknown>, ...(this.#waiting.has(r.id) ? {} : { body: $state.snapshot(this.bodies[r.id]) ?? null }) })) : []
		super.removeRows(ids)
		if (rows.length) this.toTrash?.(rows)
	}
	/** Takes rows away past the Trash: a note moved to another folder is there now. */
	removeForGood(ids: string[]) {
		super.removeRows(ids)
	}

	/** A row's page changed: its Last edited follows at once, as it does for a value (the kit stamps values only). */
	override setBody(row: string, doc: unknown) {
		const before = this.quiet ? null : this.bodies[row]
		if (!this.#from.has(row)) this.#from.set(row, this.#waiting.has(row) ? null : (this.bodies[row] ?? null))
		this.unsavedTexts.add(row)
		this.#pictured.delete(row)
		this.#use(row, this.#used.get(row)?.size ?? 0, true)
		super.setBody(row, doc)
		this.#waiting.delete(row)
		if (this.quiet) return
		this.edited?.(row, before)
		const stamps = this.fields.filter((f) => f.auto === 'edited')
		if (!stamps.length || !this.rows.includes(row)) return
		const at = new Date().toISOString()
		this.write(stamps.map((f) => ({ row, field: f.id, value: at })), 'Edit', `page:${row}`)
	}
	// ── Texts ──
	// A folder opens with how each note starts (`openings`); a note's text is read when it's first asked for.

	/** Set by the workspace's store: reads rows' texts from the vault, those up to `most` characters when given. */
	texts?: (rows: string[], most?: number) => Promise<Record<string, RowText>>
	/** Set by the workspace: whether a row is open in a tab (its text stays). */
	held?: (row: string) => boolean
	/** Set by the workspace: a row's text couldn't be read. */
	unread?: (row: string) => void
	/** Rows whose text changed here since the last save. */
	readonly unsavedTexts = new Set<string>()
	/** Which of its saves each text was read or last written as. */
	readonly revs = new Map<string, number>()
	/** Rows that have a text, not read yet. */
	#waiting = new SvelteSet<string>()
	#openings = new SvelteMap<string, unknown>()
	/** Openings with their pictures, for cards that show one kept inside a note. */
	#pictured = new SvelteMap<string, unknown>()
	#asking = new Map<string, Promise<void>>()
	/** The texts read, the one used last at the end, and whether its page was opened (not only read ahead). */
	#used = new Map<string, { size: number; opened: boolean }>()
	#pinned = new Set<string>()

	/** What the vault says of the rows' texts, before the rows themselves are put in. */
	opened(openings: Record<string, unknown>) {
		this.bodies = {}
		this.unsavedTexts.clear()
		for (const [row, o] of Object.entries(openings)) {
			this.#openings.set(row, o)
			this.#waiting.add(row)
		}
	}
	#use(row: string, size: number, opened: boolean) {
		const was = this.#used.get(row)
		this.#used.delete(row)
		this.#used.set(row, { size, opened: opened || !!was?.opened })
	}
	/** A row's text: null while it's being read (`bodyLoaded` says when it has come). Asking starts it. */
	override body(row: string): unknown {
		if (this.bodyLoaded(row)) return super.body(row)
		return null
	}
	bodyLoaded(row: string): boolean {
		if (this.#waiting.has(row)) {
			untrack((): void => {
				this.loadBody(row).catch(() => this.unread?.(row))
			})
			return false
		}
		const was = this.#used.get(row)
		if (was) this.#use(row, was.size, true)
		return true
	}
	/** Reads a row's text from the vault, unless it's here. Rejects when it can't be read. */
	loadBody(row: string): Promise<void> {
		return untrack(() => {
			if (!this.#waiting.has(row) || !this.texts) return Promise.resolve()
			const have = this.#asking.get(row)
			// Being read ahead: one that was too long for that is read now.
			if (have) return have.then(() => (this.#waiting.has(row) ? this.loadBody(row) : undefined))
			const asked = this.texts([row])
				.then((got) => this.#arrive(row, got[row] ?? { doc: null, rev: 0, size: 0 }, true))
				.finally(() => this.#asking.delete(row))
			this.#asking.set(row, asked)
			return asked
		})
	}
	#arrive(row: string, text: RowText, opened: boolean) {
		if (!this.#waiting.has(row)) return
		if (text.doc) this.bodies[row] = text.doc
		this.revs.set(row, text.rev)
		this.#use(row, text.size, opened)
		this.#waiting.delete(row)
		this.trim()
	}
	/** Reads the texts likely to be opened next, so opening them doesn't wait. Long ones aren't. */
	readAhead(rows: string[]) {
		const want = rows.filter((r) => this.#waiting.has(r) && !this.#asking.has(r))
		if (!want.length || !this.texts) return
		const all = this.texts(want, AHEAD_CHARS).then((got) => {
			for (const [row, text] of Object.entries(got)) this.#arrive(row, text, false)
		})
		const done = all.catch(() => {}).then(() => want.forEach((row) => this.#asking.delete(row)))
		for (const row of want) this.#asking.set(row, done)
	}
	/** A row's text without keeping it here: for a copy, an export or a version. */
	async readText(row: string): Promise<unknown> {
		if (!this.#waiting.has(row)) return this.plainText(row)
		return (await this.texts!([row]))[row]?.doc ?? null
	}
	/** How a row's text starts: from the text when it's here. */
	opening(row: string): unknown {
		return (this.#waiting.has(row) ? this.#openings.get(row) : super.body(row)) ?? null
	}
	/** As `opening`, for a card or a list row; a picture kept inside a note is read for it. */
	previewBody(row: string): unknown {
		const start = this.opening(row)
		if (!this.#waiting.has(row) || !isCut(start)) return start
		if (this.#pictured.has(row)) return this.#pictured.get(row)
		untrack((): void => {
			this.readText(row).then(
				(doc) => this.#pictured.set(row, openingOf(doc, true)),
				(): void => {},
			)
		})
		return start
	}
	textIsHere = (row: string): boolean => !this.#waiting.has(row)
	plainText = (row: string): unknown => $state.snapshot(this.bodies[row]) ?? null
	plain = <T>(v: T): T => $state.snapshot(v) as T
	/** These rows' texts stay here from now on. */
	pin(rows: string[]) {
		for (const r of rows) this.#pinned.add(r)
	}
	/** What each text changed here was, as the vault has it: what it and another device's are put together from. */
	#from = new Map<string, unknown>()
	/** The text a change here, not in the vault yet, was made to. */
	textBefore = (row: string): unknown => $state.snapshot(this.#from.get(row)) ?? null
	/** The vault has a row's text as it was sent. */
	saved(row: string, at: { rev: number; size: number }, sent: unknown) {
		if (this.unsavedTexts.has(row)) this.#from.set(row, sent)
		else this.#from.delete(row)
		this.revs.set(row, at.rev)
		const was = this.#used.get(row)
		if (was) was.size = at.size
	}
	/** A row's text as another device left it: an open page takes it in around what's being typed. `rev`: which of the vault's it is, or was made from. */
	arrived(row: string, text: { doc: unknown; opening: unknown; rev: number; size: number }) {
		this.#pictured.delete(row)
		if (this.#waiting.has(row)) {
			// Not read here: only how it starts.
			if (text.opening) this.#openings.set(row, text.opening)
			else this.#waiting.delete(row)
			return
		}
		if (text.doc === undefined) {
			if (this.bodies[row] === undefined && text.opening) {
				// It had no text here, and has one now: read when it's asked for.
				this.#openings.set(row, text.opening)
				this.#waiting.add(row)
				return
			}
			if (text.opening) return
		}
		super.setBody(row, text.doc ?? null, { outside: true })
		this.revs.set(row, text.rev)
		this.#use(row, text.size, false)
	}
	/** Rows gone from the vault, or to its Trash, on another device. */
	departed(rows: string[]) {
		super.drop(rows)
		for (const row of rows) {
			this.#waiting.delete(row)
			this.#openings.delete(row)
			this.#pictured.delete(row)
			this.#used.delete(row)
			this.#from.delete(row)
			this.unsavedTexts.delete(row)
			this.revs.delete(row)
		}
	}
	/** Lets go of the texts not looked at for longest, past what's kept. Never one that is open or not saved. */
	trim() {
		let chars = 0
		for (const u of this.#used.values()) chars += u.size
		let count = this.#used.size
		const open = new Set([...this.#used].filter(([, u]) => u.opened).slice(-OPEN).map(([row]) => row))
		const oldest = [...this.#used].sort((a, b) => Number(a[1].opened) - Number(b[1].opened))
		for (const [row, u] of oldest) {
			if (count <= KEEP && chars <= keepChars) return
			if (open.has(row) || this.unsavedTexts.has(row) || this.#pinned.has(row) || this.held?.(row)) continue
			count--
			chars -= u.size
			this.#used.delete(row)
			const doc = this.plainText(row)
			if (!doc) continue
			this.#openings.set(row, openingOf(doc))
			this.#waiting.add(row)
			delete this.bodies[row]
		}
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
