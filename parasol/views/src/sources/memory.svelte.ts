/**
 * A DataSource over data kept in memory, with formulas, typed values that override them, and undo.
 * It's the reference adapter: an app's own (a spreadsheet's cells) follows the same rules.
 *
 * A row's `values` hold only what was typed; a key being there means typed (even `null`, an
 * explicit blank a formula doesn't fill). A field's formula is a template: `{Field name}` reads
 * another field of the same row.
 */
import type { Abilities, CellData, DataSource, Edit, Field, FieldType, FormulaRunner, RowChange, SourceChange, StepLink, TextEdit, TrashedRow, Value } from '../core/model'
import { sortOptions } from '../core/model'
import { setOwn } from '@parasolui/ui/merge-values'
import { untrack } from 'svelte'
import type { Hue } from '@parasolui/tokens/hues'
import { convertValue, valueForNow } from '../core/convert'
import { formatValue, TYPES, typeOf } from '../core/types'
import type { FieldKinds } from '../core/kinds'
import { isRich, joinRich, plainText, richText } from '../core/rich'
import { newId } from '../core/view'
import { isPicture, type PictureValue } from '../core/picture'
import { grown, grownFrom } from '../core/columns'

export type MemoryRow = { id: string; values: Record<string, Value> }
/** A deleted row: where it was, and when it was deleted (ms). */
export type TrashItem = { row: MemoryRow; at: number; deleted: number }

export type MemorySourceOptions = {
	kinds?: FieldKinds
	/** Runs formulas in the app's formula language (FormulaRunner). Left out, `{Field name}` templates. */
	formulas?: FormulaRunner
	/**
	 * Keep the rows as they are, not as deep Svelte state. Deep state makes a proxy for every
	 * row and its values and a signal for every value read, which a large list that's only read
	 * (thousands of rows, sorted and searched) pays for in memory and garbage collection. Raw rows are
	 * treated as never changing: the source's own methods replace a row rather than change it, and a
	 * value redraws when its row is replaced (one signal per row read, not one per value). Everything
	 * still works (editing, undo); the given rows are never written to. Left out, raw (since perf
	 * round two; it was deep state). `raw: false` gives deep state, for an app that changes rows in
	 * place (`data[0].values.n = 2`) and wants them to redraw, or that keeps a row object and expects
	 * it to change when the row is written (a raw row is replaced by a copy).
	 */
	raw?: boolean
	/** Who is making changes, for Created by and Last edited by (Field.auto). Can be set later (`source.user`). */
	user?: string
}

/** What undo goes back to: every field and row, or (a move) only the rows' order, which is far cheaper. */
/** `gone`: rows that had arrived (`put`) and were deleted again by then. */
type Snapshot = { fields: Field[]; rows: MemoryRow[]; gone?: string[] } | { order: string[] }
/** `link`: steps in other sources it undoes and redoes with (transactAll). */
type Step = { label: string; before: Snapshot; link?: StepLink }

const HUES: Hue[] = ['blue', 'green', 'amber', 'violet', 'rose', 'teal', 'orange', 'indigo', 'pink', 'lime', 'sky', 'red', 'cyan', 'purple', 'yellow', 'brown', 'slate', 'gray']
const LIMIT = 200

const emptyOf = (f: Field): Value => (f.type === 'multi' ? [] : f.type === 'checkbox' ? false : null)
/** Two stored values are the same (values are JSON: text, numbers, lists of ids). */
const same = (a: unknown, b: unknown) => a === b || JSON.stringify($state.snapshot(a)) === JSON.stringify(b)

/** Sets a row's page whatever its id: deep state doesn't list a key every object has (`constructor`) unless it was there from the start. */
export function setPage(source: { bodies: Record<string, unknown> }, row: string, doc: unknown): void {
	if (!(row in Object.prototype)) {
		source.bodies[row] = doc
		return
	}
	const next: Record<string, unknown> = {}
	for (const id of Object.keys(source.bodies)) setOwn(next, id, source.bodies[id])
	setOwn(next, row, doc)
	source.bodies = next
}

export class MemorySource implements DataSource {
	fields = $state<Field[]>([])
	/** Rows kept as raw objects rather than deep state (MemorySourceOptions.raw; raw unless asked for deep). */
	readonly raw: boolean
	#deep = $state<MemoryRow[]>([])
	#flat = $state.raw<MemoryRow[]>([])
	get #data(): MemoryRow[] {
		return this.raw ? this.#flat : this.#deep
	}
	set #data(rows: MemoryRow[]) {
		if (this.raw) {
			this.#flat = rows
			this.#indexOf = null
			// The source's own methods hand it arrays they made; `data =` (below) says when it's the caller's.
			this.#ownArray = true
		} else this.#deep = rows
		this.#lastSnap = null
	}
	/** Raw: whether `#flat` is an array of the source's own, so #settle may put a row in place in it rather than copy it. */
	#ownArray = false
	/** Raw: each row's version, bumped when the row is replaced; a value's read depends on its row's (one signal per row read). */
	#versions = $state<Record<string, number>>({})
	/** Raw: the rows the step under way has copied to change (copy on write), by id; #settle puts them in. */
	#copies = new Map<string, MemoryRow>()
	/**
	 * Bumps when a row id may now name a different row object (new data from outside), or when what a
	 * formula reads elsewhere changed (`recalculate`), so every value is read again. A move, an added or a removed row keeps the objects and doesn't bump it:
	 * a value reads its row's own state, so one edit or one move redraws only what it touched.
	 */
	#epoch = $state(0)
	/**
	 * The rows. Setting it from outside counts as new rows (every value is read again).
	 *
	 * Read them, don't change them in place: a row or a value changed here (`data[0].values.n = 2`,
	 * a push onto a value's array) skips the change events and the undo steps, which reuse a row's
	 * last copy until one of the source's own methods (write, load, …) says the row changed. Change
	 * rows through those, or set `data` to new rows, which clears the undo steps: each holds every row
	 * as it was, and would put the old ones back over the new.
	 */
	get data() {
		return this.#data
	}
	set data(rows: MemoryRow[]) {
		this.#forget()
		this.#data = rows
		this.#ownArray = false
		this.#snapCache.clear()
		this.#lastSnap = null
		if (this.raw) this.#versions = {}
		this.#epoch++
	}
	can: Abilities = { edit: true, moveRows: true, editFields: true, undo: true }
	/** Its data is Svelte state: views redraw only what a change touched. */
	readonly reactive = true
	/**
	 * Rows are still on their way (DataSource.loading): set it while the app adds them in parts with
	 * `put`, and clear it once the last part is in. The views draw what's in, stand-ins for the
	 * rest when `total` says how many, and say what they show is so far.
	 *
	 *   source.loading = true
	 *   source.total = 100_000
	 *   for await (const part of parts) source.put(part)
	 *   source.loading = false
	 *
	 * `@parasolui/views/load-rows` does this for a file of rows, parsing it off the main thread.
	 */
	loading = $state(false)
	/** While `loading`: how many rows there will be once every part is in, when the app knows (DataSource.total). */
	total = $state<number | null>(null)
	/** Why the rows stopped coming before they were all in, in a sentence (DataSource.error): the views show it. */
	error = $state<string | null>(null)
	// Raw: the steps are replaced whole, never changed in place, so their snapshots needn't be proxied.
	past = $state.raw<Step[]>([])
	future = $state.raw<Step[]>([])
	/** Each row's page (the editor's JSON). Kept out of the undo steps: the editor has its own history. */
	bodies = $state<Record<string, unknown>>({})
	/** The last step's label, for a toast ("Undid Paste 12 values"). */
	lastLabel = $state('')

	/**
	 * Every row's id, in order. The same array while the ids are the same (a value written, an undo
	 * that put the same rows back), so what reads it (every view's query) wakes only when rows are
	 * added, removed or moved.
	 */
	rows = $derived.by(() => {
		const data = this.#data
		const was = this.#lastRows
		// Rows added at the end (`put`): the ids before and the new ones, costing the new ones.
		const base = grownFrom(data)
		if (was && base && base === this.#lastRowsOf) {
			const ids = was.slice()
			for (let i = base.length; i < data.length; i++) ids.push(data[i].id)
			this.#lastRowsOf = data
			return (this.#lastRows = grown(was, ids) as string[])
		}
		const ids = data.map((r) => r.id)
		this.#lastRowsOf = data
		if (was && was.length === ids.length && ids.every((id, i) => id === was[i])) return was
		return (this.#lastRows = ids)
	})
	#lastRows: string[] | null = null
	/** The data `#lastRows` was read from. */
	#lastRowsOf: MemoryRow[] | null = null
	/**
	 * The rows by id, made again only when the rows are (a new array, or one that grew or shrank in
	 * place). Plain, not a $derived: a $derived read with untrack, as every value's read does, has
	 * nothing reading it and was worked out afresh on each read, so a sort or a filter cost rows × rows.
	 * Rows added at the end (`put`) are added to it in place; any other change makes a new one.
	 */
	#index = new Map<string, MemoryRow>()
	/** Each row's place in the data, made with #index. */
	#pos = new Map<string, number>()
	#indexOf: MemoryRow[] | null = null
	#indexLength = -1
	#byId(): Map<string, MemoryRow> {
		// Raw: the rows only change by a new array (#data's setter drops #indexOf), so no need to look.
		if (this.raw && this.#indexOf !== null) return this.#index
		const data = untrack(() => this.#data)
		const length = untrack(() => data.length)
		if (data !== this.#indexOf || length !== this.#indexLength) {
			const index = new Map<string, MemoryRow>()
			const pos = new Map<string, number>()
			untrack(() => {
				for (let i = 0; i < data.length; i++) {
					const r = data[i]
					index.set(r.id, r)
					pos.set(r.id, i)
				}
			})
			this.#index = index
			this.#pos = pos
			this.#indexOf = data
			this.#indexLength = length
		}
		return this.#index
	}
	#fieldByName = $derived(new Map(this.fields.map((f) => [f.name.toLowerCase(), f])))
	#fieldById = $derived(new Map(this.fields.map((f) => [f.id, f])))

	/**
	 * The app's field kinds (core/kinds): what each `Field.kind` does differently from its stored
	 * type. Typed and pasted text, formulas and a retyped field's values are read through it. Set it
	 * here or with the constructor's `kinds`, before the source is drawn.
	 */
	kinds?: FieldKinds

	/** What a photo says about itself that goes before it's kept (its location, unless set): `DataSource.pictureMetadata`. */
	pictureMetadata?: 'location' | 'all' | 'keep'

	constructor(fields: Field[], rows: MemoryRow[] = [], options: MemorySourceOptions = {}) {
		this.raw = options.raw ?? true
		this.fields = fields
		this.data = rows
		this.kinds = options.kinds
		this.formulas = options.formulas
		this.user = options.user
	}

	/** Fills auto properties (DataSource.stamps): numbers new rows and stamps when and by whom rows were added and changed. */
	readonly stamps = true
	/** True while rows and pages are being filled in, not edited (notes brought in, one restored): Last edited stays as given. */
	quiet = false
	/** Who is making changes, for Created by and Last edited by (MemorySourceOptions.user). */
	user = $state<string | undefined>()
	/** The highest number each ID property has given, so an undone add doesn't give its number again. */
	#issued = new Map<string, number>()
	/** The next number of an ID property, taken. */
	#takeId(f: Field): number {
		const n = Math.max(f.idNext ?? 1, (this.#issued.get(f.id) ?? 0) + 1)
		this.#issued.set(f.id, n)
		f.idNext = n + 1
		return n
	}
	/** A new row's auto values: its number in each ID property, and now and the user in the rest. */
	#stampNew(): Record<string, Value> {
		const at = new Date().toISOString()
		const values: Record<string, Value> = {}
		for (const f of this.fields) {
			if (f.auto === 'id') values[f.id] = this.#takeId(f)
			else if (f.auto === 'created' || f.auto === 'edited') values[f.id] = at
			else if ((f.auto === 'created-by' || f.auto === 'edited-by') && this.user) values[f.id] = this.user
		}
		return values
	}
	/** The Last edited time and by properties, stamped when a row's other values change. */
	#editStamps = $derived(this.fields.filter((f) => f.auto === 'edited' || f.auto === 'edited-by'))

	/** The app's formula language (MemorySourceOptions.formulas); undefined: `{Field name}` templates. */
	formulas?: FormulaRunner

	#listeners = new Set<(change: SourceChange) => void>()
	subscribe(listener: (change: SourceChange) => void): () => void {
		this.#listeners.add(listener)
		return () => void this.#listeners.delete(listener)
	}
	/** What the step under way changed, row by row, for the next change event (SourceChange.changes). */
	#pending = new Map<string, { kind: RowChange['kind']; fields: Set<string>; body?: boolean }>()
	#fieldsChanged = false
	#moved = false
	/** Notes a change to a row: an add then a remove in one step is nothing; an add or remove outranks an update. */
	#touch(row: string, kind: RowChange['kind'], field?: string) {
		this.#snapCache.delete(row)
		if (kind === 'update') this.#snapDirty.add(row)
		else this.#lastSnap = null
		const p = this.#pending.get(row)
		if (kind === 'remove') {
			if (p?.kind === 'add') this.#pending.delete(row)
			else this.#pending.set(row, { kind, fields: new Set() })
			return
		}
		let q = p
		if (!q || kind === 'add') this.#pending.set(row, (q = { kind, fields: new Set() }))
		else if (q.kind === 'remove') return
		if (field !== undefined) q.fields.add(field)
	}
	/** Notes a stored value written, if it differs from what was there. `stamp` false: the row brings its own Last edited time. */
	#set(r: MemoryRow, field: string, value: Value, stamp = true) {
		if (this.raw) r = this.#copies.get(r.id) ?? r
		if (Object.hasOwn(r.values, field) && same(r.values[field], value)) return
		const own = this.#own(r)
		own.values[field] = value
		this.#touch(r.id, 'update', field)
		if (stamp && !this.#fieldById.get(field)?.auto) this.#stampEdit(own)
	}
	/** Stamps a row's Last edited time and by: one of its values, or its page, changed. */
	#stampEdit(r: MemoryRow) {
		if (this.quiet || !this.#editStamps.length) return
		const own = this.#own(r)
		const at = new Date().toISOString()
		for (const f of this.#editStamps) {
			const v = f.auto === 'edited' ? at : this.user
			if (v === undefined) continue
			own.values[f.id] = v
			this.#touch(r.id, 'update', f.id)
		}
	}
	#unset(r: MemoryRow, field: string) {
		if (this.raw) r = this.#copies.get(r.id) ?? r
		if (!Object.hasOwn(r.values, field)) return
		delete this.#own(r).values[field]
		this.#touch(r.id, 'update', field)
	}
	/** The row to write to: itself, or in a raw source this step's copy of it (the rows are never changed). */
	#own(r: MemoryRow): MemoryRow {
		if (!this.raw) return r
		let c = this.#copies.get(r.id)
		if (!c) this.#copies.set(r.id, (c = { id: r.id, values: { ...r.values } }))
		return c
	}
	/** Raw: puts the rows this step copied in place of the old ones, and redraws their values. */
	#settle() {
		if (!this.#copies.size) return
		const copies = this.#copies
		this.#copies = new Map()
		// Each copy goes into its row's place, in an array of the source's own: the ids don't change, so
		// nothing that reads the rows' order (`rows`, every query) wakes for a value; each row's own
		// version (#bump) redraws its values. The undo steps keep copies of the array, never this one.
		const index = this.#byId()
		let data = untrack(() => this.#data)
		if (!this.#ownArray) {
			data = data.slice()
			this.#flat = data
			this.#ownArray = true
			this.#indexOf = data
		}
		for (const [id, c] of copies) {
			const i = this.#pos.get(id)
			if (i === undefined) continue
			data[i] = c
			index.set(id, c)
		}
		for (const id of copies.keys()) this.#bump(id)
	}
	#bump(id: string) {
		this.#versions[id] = (untrack(() => this.#versions[id]) ?? 0) + 1
	}
	#emit(change: SourceChange = {}) {
		this.#settle()
		const changes: RowChange[] = [...this.#pending].map(([row, p]) => ({ row, kind: p.kind, fields: [...p.fields], ...(p.body ? { body: true } : {}) }))
		const full: SourceChange = { ...change, changes }
		// A field change may have rewritten values in any row (a retype, a removed option).
		if (this.#fieldsChanged) (this.#snapCache.clear(), (this.#lastSnap = null))
		if (this.#fieldsChanged) full.fields = true
		if (this.#moved) full.order = true
		this.#patchColumns(changes, this.#fieldsChanged)
		this.#pending.clear()
		this.#fieldsChanged = this.#moved = false
		for (const l of this.#listeners) l(full)
	}

	/**
	 * Takes new data from outside (the file changed on disk): not an undo step, and it clears the
	 * undo history, whose snapshots would put the old data back.
	 */
	load(rows: MemoryRow[], fields?: Field[]) {
		const was = this.#byId()
		this.#noteRows(untrack(() => this.#data), rows)
		for (const r of rows) {
			const old = was.get(r.id)
			if (!old) continue
			for (const k of new Set([...Object.keys(old.values), ...Object.keys(r.values)]))
				if (Object.hasOwn(old.values, k) !== Object.hasOwn(r.values, k) || !same(old.values[k], r.values[k])) this.#touch(r.id, 'update', k)
		}
		if (fields) this.fields = fields
		this.data = rows
		this.#forget()
		this.#emit({ outside: true, fields: !!fields })
	}

	/**
	 * Takes rows from outside without reloading the rest: a saved document, an uploaded file,
	 * the next page of a list. A row whose id is there takes these values, and only the values that
	 * differ count as changed (and redraw); a new row is added at `at` (else last), in the order given.
	 * One change event, with `outside` and only these rows in its `changes`. Like `load`, it's not an
	 * undo step. Rows only added at the end (a part of a load) keep the undo history, whose steps
	 * leave them be; changed values clear it, as its snapshots would put the old values back.
	 * A row that has a Last edited time or by keeps it; one with neither is stamped as an edit is.
	 */
	put(rows: MemoryRow | MemoryRow[], options: { at?: number } = {}) {
		const list = Array.isArray(rows) ? rows : [rows]
		if (!list.length) return
		const was = this.#byId()
		const added: MemoryRow[] = []
		const adding = new Map<string, MemoryRow>()
		let changed = false
		for (const r of list) {
			const old = was.get(r.id)
			if (old) changed = true
			if (!old) {
				// The same new id twice: the later one wins.
				if (!adding.has(r.id)) added.push(r)
				adding.set(r.id, r)
				continue
			}
			for (const k of Object.keys(old.values)) if (!Object.hasOwn(r.values, k)) this.#unset(old, k)
			// One that says when or by whom it was last edited keeps that, as a new row does.
			const stamp = !this.#editStamps.some((f) => Object.hasOwn(r.values, f.id))
			for (const [k, v] of Object.entries(r.values)) this.#set(old, k, v, stamp)
		}
		if (added.length) {
			const fresh = added.map((r) => adding.get(r.id)!)
			for (const r of fresh) {
				this.#snapCache.delete(r.id)
				// New to the source: an add with the fields it was given (what #touch would note, a row at a time).
				if (!this.#pending.has(r.id)) this.#pending.set(r.id, { kind: 'add', fields: new Set(Object.keys(r.values)) })
				else {
					this.#touch(r.id, 'add')
					for (const k of Object.keys(r.values)) this.#touch(r.id, 'update', k)
				}
			}
			this.#lastSnap = null
			const data = untrack(() => this.#data)
			const at = Math.max(0, Math.min(options.at ?? data.length, data.length))
			const last = at === data.length
			if (last && this.raw && this.loading) this.#append(data, fresh)
			else this.#data = [...data.slice(0, at), ...fresh, ...data.slice(at)]
			if (last && !changed) for (const r of fresh) this.#arrived.add(r.id)
			else changed = true
		}
		if (changed) this.#forget()
		this.#emit({ outside: true })
	}

	/**
	 * Has every formula worked out again, for a formula (or a field kind) that reads something outside the
	 * source: rows of another source, a clock, a rate. Call it when that changes. The rows and the undo
	 * steps stay, and there's no change event, as nothing that's saved changed.
	 *
	 *   $effect(() => {
	 *     void rates.current
	 *     source.recalculate()
	 *   })
	 */
	recalculate() {
		// Read without tracking, so an effect that calls this doesn't run again for it.
		this.#epoch = untrack(() => this.#epoch) + 1
	}

	/** Rows `put` added at the end since the undo history was last cleared: an undo or redo keeps them. */
	#arrived = new Set<string>()
	/** The arrived rows that have been deleted, now or by an undone step: `Snapshot.gone` says which were gone at a step. */
	#left = new Set<string>()
	#forget() {
		this.past = []
		this.future = []
		this.#arrived.clear()
		this.#left.clear()
	}
	/** A step's rows, and after them the rows that arrived since (`#arrived`), which the step knew nothing of (but not the ones it had deleted). */
	#withArrived(rows: MemoryRow[], gone: string[] = []): MemoryRow[] {
		if (!this.#arrived.size) return rows
		const there = new Set([...rows.map((r) => r.id), ...gone])
		const extra = untrack(() => this.#data).filter((r) => this.#arrived.has(r.id) && !there.has(r.id))
		return extra.length ? rows.concat(extra) : rows
	}

	/**
	 * Raw, while loading: rows added after the last one (a part of a load). The rows' ids, the index by id and each
	 * column carry over what they had and add the new rows (`grown`), so a part costs its own rows,
	 * not the whole source.
	 */
	#append(data: MemoryRow[], fresh: MemoryRow[]) {
		const index = this.#byId()
		const next = grown(data, data.concat(fresh)) as MemoryRow[]
		this.#data = next
		for (let i = data.length; i < next.length; i++) {
			index.set(next[i].id, next[i])
			this.#pos.set(next[i].id, i)
		}
		this.#indexOf = next
		this.#indexLength = next.length
	}

	/**
	 * Takes rows away from outside without reloading the rest, the counterpart of `put`: a document
	 * deleted in the app or on the server. The other rows keep their objects and don't redraw. One
	 * change event, with `outside` and only these rows (as removes) in its `changes`; ids it doesn't
	 * have are skipped, and none it has sends nothing. Like `put`, it's not an undo step and it clears
	 * the undo history, whose snapshots would put the rows back. (`removeRows` is the undo step.)
	 */
	drop(ids: string | string[]) {
		const list = new Set(Array.isArray(ids) ? ids : [ids])
		const data = untrack(() => this.#data)
		if (!data.some((r) => list.has(r.id))) return
		for (const r of data) if (list.has(r.id)) this.#touch(r.id, 'remove')
		for (const id of list) this.#copies.delete(id)
		this.#data = data.filter((r) => !list.has(r.id))
		for (const id of list) delete this.bodies[id]
		this.#forget()
		this.#emit({ outside: true })
	}

	/** Notes the rows `after` adds (with their values) and removes, and whether the rest moved (new data, an undo). */
	#noteRows(before: MemoryRow[], after: MemoryRow[]) {
		const was = new Set(before.map((r) => r.id))
		const now = new Set(after.map((r) => r.id))
		for (const r of before) if (!now.has(r.id)) this.#touch(r.id, 'remove')
		for (const r of after) {
			if (was.has(r.id)) continue
			this.#touch(r.id, 'add')
			for (const k of Object.keys(r.values)) this.#touch(r.id, 'update', k)
		}
		const kept = (rows: MemoryRow[], other: Set<string>) => rows.flatMap((r) => (other.has(r.id) ? [r.id] : []))
		if (kept(before, now).join('\n') !== kept(after, was).join('\n')) this.#moved = true
	}

	body(row: string) {
		// (`constructor` is an id as any other, not what every object has.)
		return row in Object.prototype && !Object.hasOwn(this.bodies, row) ? null : (this.bodies[row] ?? null)
	}
	/** Keeps a row's page. `outside`: it's being loaded, not typed, so the row's Last edited time stays. */
	setBody(row: string, doc: unknown, options: { outside?: boolean } = {}) {
		if (doc == null) delete this.bodies[row]
		else setPage(this, row, doc)
		this.#touch(row, 'update')
		// Typing in a row's page edits the row, as a value does.
		const r = this.#byId().get(row)
		if (r && !options.outside) this.#stampEdit(r)
		const p = this.#pending.get(row)
		if (p) p.body = true
		// Inside a step, it goes out with the step's own change.
		if (!this.#depth) this.#emit({ rows: [row], step: 'none', ...(options.outside ? { outside: true } : {}) })
	}
	/**
	 * A picture for an image field, kept in the row as a data URL (memory holds everything; a
	 * source over files or a server would store the file and keep its URL). A `Picture` is kept as it
	 * is (its framing and credit). `null` takes it away. One undo step.
	 */
	async putImage(row: string, field: string, file: Blob | PictureValue | null) {
		const name = this.#fieldById.get(field)?.name ?? 'picture'
		if (!file) return this.write([{ row, field, revert: true }], `Remove ${name}`)
		// A picture from a source (or reframed) is kept whole; one that is only an address stays a URL.
		if (!(file instanceof Blob)) {
			const only = Object.keys(file).every((k) => k === 'src')
			const v = this.cell(row, field).value
			const was = isPicture(v) ? v : typeof v === 'string' ? { src: v } : null
			return this.write([{ row, field, value: only ? file.src : file }], `${was?.src === file.src ? 'Reposition' : 'Change'} ${name}`)
		}
		const value = await new Promise<string>((done, fail) => {
			const reader = new FileReader()
			reader.onload = () => done(String(reader.result))
			reader.onerror = () => fail(reader.error)
			reader.readAsDataURL(file)
		})
		this.write([{ row, field, value }], `Change ${name}`)
	}

	get canUndo() {
		return this.past.length > 0
	}
	get canRedo() {
		return this.future.length > 0
	}

	cell(row: string, field: string): CellData {
		// The index changes on every move; a value only cares about its own row (and #epoch).
		void this.#epoch
		const r = (this.raw ? this.#copies.get(row) : undefined) ?? this.#byId().get(row)
		const f = this.#fieldById.get(field)
		if (!r || !f) return { value: null, origin: 'none' }
		// Raw: the value is read again when its row is replaced, not on every other change.
		if (this.raw) void this.#versions[row]
		const ran = f.formula ? this.#runFull(r, f, 0) : undefined
		const formula = ran?.value
		if (Object.hasOwn(r.values, field)) return { value: r.values[field], origin: 'typed', ...(formula !== undefined ? { formula } : {}) }
		if (ran) return { value: ran.value, origin: 'formula', ...(ran.error ? { error: ran.error } : {}) }
		return { value: emptyOf(f), origin: 'none' }
	}

	/**
	 * Each field's values in every row, in `rows`' order (DataSource.column), kept between reads: made
	 * again when the rows are (added, removed, moved, new data) or the field changes, and when a
	 * value is written only that value changes (in a copy, so a column read before still says what was there).
	 */
	#columns = new Map<string, { rows: string[]; epoch: number; all: number; formula: string | undefined; type: string; ver: number; values: Value[] }>()
	/** Bumps for a field when a value of it is written (in any row); `'\u0000'` for any value at all (what a formula reads). */
	#colVer = $state<Record<string, number>>({})
	/** Bumps when a field changes (a formula, a retype, options): every column is made again. */
	#colAll = $state(0)

	column(field: string): readonly Value[] {
		const rows = this.rows
		const epoch = this.#epoch
		const all = this.#colAll
		const f = this.#fieldById.get(field)
		if (!f) return rows.map((): Value => null)
		const formula = f.formula
		const type = f.type
		// A formula reads the row's other values, so any written value can change it.
		const ver = (formula ? this.#colVer['\u0000'] : this.#colVer[field]) ?? 0
		return untrack((): readonly Value[] => {
			const c = this.#columns.get(field)
			const kept = c && c.epoch === epoch && c.all === all && c.formula === formula && c.type === type && c.ver === ver
			if (kept && c.rows === rows) return c.values
			// While a step is under way its rows are elsewhere (raw copies): read each, keep nothing.
			if (this.#copies.size) return rows.map((id) => this.cell(id, field).value)
			// Rows added at the end: the column before, and the new rows' values.
			if (kept && grownFrom(rows) === c.rows) {
				const data = this.#data
				const added: Value[] = new Array(data.length - c.rows.length)
				for (let i = c.rows.length; i < data.length; i++) {
					const r = data[i]
					added[i - c.rows.length] = Object.hasOwn(r.values, field) ? r.values[field] : formula ? this.#run(r, f, 0) : emptyOf(f)
				}
				// One copy of the column, not a copy and then the array grown again as the values go on.
				const values = c.values.concat(added)
				grown(c.values, values)
				this.#columns.set(field, { rows, epoch, all, formula, type, ver, values })
				return values
			}
			const data = this.#data
			const values: Value[] = new Array(data.length)
			for (let i = 0; i < data.length; i++) {
				const r = data[i]
				values[i] = Object.hasOwn(r.values, field) ? r.values[field] : formula ? this.#run(r, f, 0) : emptyOf(f)
			}
			this.#columns.set(field, { rows, epoch, all, formula, type, ver, values })
			return values
		})
	}

	/** After a step: the written fields' columns take the new values in place of the old (a copy each), and their versions bump. */
	#patchColumns(changes: RowChange[], fieldsChanged: boolean) {
		if (fieldsChanged) {
			this.#columns.clear()
			this.#colAll = untrack(() => this.#colAll) + 1
			return
		}
		const byField = new Map<string, string[]>()
		for (const c of changes) {
			if (c.kind !== 'update') continue
			for (const f of c.fields) {
				let list = byField.get(f)
				if (!list) byField.set(f, (list = []))
				list.push(c.row)
			}
		}
		if (!byField.size) return
		const vers = untrack(() => ({ ...this.#colVer }))
		const any = (vers['\u0000'] ?? 0) + 1
		const pos = untrack(() => (this.#byId(), this.#pos))
		for (const [field, rows] of byField) {
			const ver = (vers[field] ?? 0) + 1
			const c = this.#columns.get(field)
			if (c && !c.formula && c.ver === (vers[field] ?? 0) && c.rows === untrack(() => this.rows)) {
				const values = c.values.slice()
				for (const id of rows) {
					const i = pos.get(id)
					if (i !== undefined) values[i] = untrack(() => this.cell(id, field).value)
				}
				this.#columns.set(field, { ...c, ver, values })
			} else this.#columns.delete(field)
			this.#colVer[field] = ver
		}
		// Formula columns are made again (they read any field); the rest keep theirs.
		for (const [field, c] of this.#columns) if (c.formula) this.#columns.delete(field)
		this.#colVer['\u0000'] = any
	}

	/**
	 * A formula's value in a row: `{Name}` reads that field (formulas in formulas, three deep). A
	 * text formula keeps the marks of the rich text it reads: `{Notes}` in bold stays bold.
	 */
	#run(r: MemoryRow, f: Field, depth: number): Value {
		return this.formulas ? this.#runFull(r, f, depth).value : this.#template(r, f, depth)
	}

	/** A formula's value in a row, with the app's runner's error when it has one. */
	#runFull(r: MemoryRow, f: Field, depth: number): { value: Value; error?: string } {
		const runner = this.formulas
		if (!runner) return { value: this.#template(r, f, depth) }
		const read = (id: string): Value => {
			const g = this.#fieldById.get(id)
			if (!g) return null
			if (Object.hasOwn(r.values, g.id)) return r.values[g.id]
			if (!g.formula) return emptyOf(g)
			// Formulas in formulas, a few deep: a loop reads as empty rather than running forever.
			if (g.id === f.id || depth > 8) return null
			return this.#run(r, g, depth + 1)
		}
		const out = runner.run(f, this.fields, read)
		return out.error ? { value: out.value ?? emptyOf(f), error: out.error } : { value: out.value ?? emptyOf(f) }
	}

	#template(r: MemoryRow, f: Field, depth: number): Value {
		const parts: Value[] = []
		let rich = false
		const src = f.formula!
		const re = /\{([^}]+)\}/g
		let at = 0
		for (let m = re.exec(src); m; m = re.exec(src)) {
			parts.push(src.slice(at, m.index))
			at = re.lastIndex
			const g = this.#fieldByName.get(m[1].trim().toLowerCase())
			if (!g || g.id === f.id || depth > 3) continue
			const v = Object.hasOwn(r.values, g.id) ? r.values[g.id] : g.formula ? this.#run(r, g, depth + 1) : emptyOf(g)
			if (f.type === 'text' && !f.plain && g.type === 'text' && isRich(v)) {
				rich = true
				parts.push(v)
			} else if (f.type === 'ref' && g.type === 'ref') parts.push(Array.isArray(v) ? v.join(', ') : String(v ?? ''))
			else parts.push(formatValue(v, g, this.kinds))
		}
		parts.push(src.slice(at))
		// With marks, the result goes through the text parse as the rich editor's text does (core/rich).
		const joined = rich ? joinRich(parts) : null
		const text = joined === null ? (parts as string[]).join('') : isRich(joined) ? richText(joined.rich) : plainText(joined)
		const parsed = typeOf(f, this.kinds).parse(text.trim(), f).value
		return parsed === undefined || parsed === '' ? emptyOf(f) : parsed
	}

	/**
	 * Each row's last copy, reused by the next undo step until the row changes (#touch drops it), so
	 * a step costs what it touched, not a deep copy of every row. The copies are shared between
	 * steps and never changed: #restore copies what it takes from one before it goes into a live row.
	 */
	#snapCache = new Map<string, MemoryRow>()
	/**
	 * Deep rows: the last step's rows, and the rows written since (#touch). While the rows are the same
	 * array, as long, the next step copies that list and takes a new copy of only the rows written,
	 * rather than looking every row up. Anything else (rows added, removed or moved, new data, a field
	 * changed) drops it.
	 */
	#lastSnap: { data: MemoryRow[]; rows: MemoryRow[] } | null = null
	#snapDirty = new Set<string>()
	/** A deep copy of the data: what undo goes back to. */
	#snap(kind: 'all' | 'order' = 'all'): Snapshot {
		if (kind === 'order') return { order: this.#data.map((r) => r.id) }
		// Raw rows never change, so the step can keep them as they are.
		const gone = this.#left.size ? { gone: [...this.#left].filter((id) => !this.#byId().has(id)) } : {}
		if (this.raw) return { fields: $state.snapshot(this.fields) as Field[], rows: untrack(() => this.#data).slice(), ...gone }
		const snapOf = (r: MemoryRow) => {
			let snap = this.#snapCache.get(r.id)
			// $state.snapshot is already a deep copy.
			if (!snap) this.#snapCache.set(r.id, (snap = $state.snapshot(r) as MemoryRow))
			return snap
		}
		const data = untrack(() => this.#data)
		const last = this.#lastSnap
		let rows: MemoryRow[]
		if (last && last.data === data && last.rows.length === untrack(() => data.length)) {
			rows = last.rows.slice()
			this.#byId()
			for (const id of this.#snapDirty) {
				const i = this.#pos.get(id)
				if (i !== undefined) rows[i] = untrack(() => snapOf(data[i]))
			}
		} else rows = untrack(() => data.map(snapOf))
		this.#lastSnap = { data, rows }
		this.#snapDirty.clear()
		return { fields: $state.snapshot(this.fields) as Field[], rows, ...gone }
	}

	#depth = 0

	/**
	 * Several changes as one undo step (moving a card to another group and placing it). `link` ties
	 * the step to steps in other sources (transactAll); a linked step that changed nothing isn't kept.
	 * A `change` that throws is taken back, whatever it had done, and the error goes on.
	 */
	transact(label: string, change: () => void, link?: StepLink) {
		this.#commit(label, change, undefined, 'all', link)
	}

	/**
	 * Changes the app makes in answer to the last step, kept in that step: a task checked Done gets
	 * its Completed date, and one Undo takes both back, as one Redo puts both back. Run it right
	 * after the change it answers (a `subscribe` listener, or a microtask after it). With no step to
	 * join (none yet, or the last only moved rows), it's a step of its own, named `label`.
	 */
	followUp(change: () => void, label = 'Edit') {
		const last = this.past.at(-1)
		if (!last || this.#depth || this.#orderOnly(last.before)) return this.#commit(label, change)
		this.#attempt(change)
		if (!this.#pending.size && !this.#fieldsChanged && !this.#moved) return
		this.#merge = null
		this.future = []
		this.#emit()
	}

	linkAt(which: 'undo' | 'redo') {
		return (which === 'undo' ? this.past : this.future).at(-1)?.link
	}

	/** Whether the last step changed only the rows' order, so its undo and redo keep only that. */
	#orderOnly = (s: Snapshot) => 'order' in s

	/** The last step's merge key: a write with the same key joins it (a field written as it's typed is one undo step). */
	#merge: string | null = null

	#commit(label: string, change: () => void, merge?: string, kind: 'all' | 'order' = 'all', link?: StepLink) {
		// Inside a transaction the outer commit keeps the one snapshot.
		if (this.#depth) return change()
		const joins = !!merge && merge === this.#merge && this.past.length > 0
		const before = joins ? null : this.#snap(kind)
		this.#attempt(change, before)
		// A linked step that changed nothing (a catch that wrote no Journal entry) leaves no step to undo.
		if (link && !this.#pending.size && !this.#fieldsChanged && !this.#moved) return
		if (before) this.past = [...this.past.slice(-LIMIT), { label, before, ...(link ? { link } : {}) }]
		this.#merge = merge ?? null
		this.future = []
		this.lastLabel = label
		this.#emit()
	}

	/** Runs a step's change. One that throws half way leaves nothing of what it did: no half of an import, with no step to undo it. */
	#attempt(change: () => void, before: Snapshot | null = null) {
		// Raw rows never change in place inside a step, so the array is enough to go back to.
		const back = before && !this.#orderOnly(before) ? before : this.raw ? { fields: $state.snapshot(this.fields) as Field[], rows: untrack(() => this.#data) } : this.#snap()
		this.#depth++
		try {
			change()
		} catch (error) {
			this.#copies.clear()
			this.#restore(back)
			// Nothing was told of the change, so nothing is of its going; what was read half way is read again.
			this.#pending.clear()
			this.#fieldsChanged = this.#moved = false
			this.#columns.clear()
			this.#colAll++
			this.#epoch++
			throw error
		} finally {
			this.#depth--
		}
	}

	/**
	 * Puts a snapshot back into the rows that are there: a row keeps its object and only the values
	 * that differ change, so undoing a move or an edit redraws what it touched, not every value.
	 */
	#restore(s: Snapshot) {
		if ('order' in s) {
			const was = this.#byId()
			const order = s.order.flatMap((id): MemoryRow[] => { const r = was.get(id); return r ? [r] : [] })
			this.#data = this.#withArrived(order)
			this.#moved = true
			return
		}
		// Fields keep their objects too when the step didn't change them (most steps don't).
		if (JSON.stringify($state.snapshot(this.fields)) !== JSON.stringify(s.fields)) {
			this.fields = s.fields
			this.#fieldsChanged = true
		}
		const was = this.#byId()
		const rows = this.#withArrived(s.rows, s.gone)
		this.#noteRows(untrack(() => this.#data), rows)
		if (this.raw) {
			// The step's rows go back as they are (they never change); a row whose object differs redraws.
			for (const snap of rows) {
				const r = was.get(snap.id)
				if (!r || r === snap) continue
				for (const k of new Set([...Object.keys(r.values), ...Object.keys(snap.values)]))
					if (Object.hasOwn(r.values, k) !== Object.hasOwn(snap.values, k) || !same(r.values[k], snap.values[k])) this.#touch(snap.id, 'update', k)
				this.#bump(snap.id)
			}
			this.#data = rows.slice()
			return
		}
		this.#data = rows.map((snap) => {
			const r = was.get(snap.id)
			// A copy: the snapshot is shared with other steps and must stay as it is. (Svelte's state keeps
			// writes off the object it wraps today; the copy doesn't lean on that.)
			if (!r) return structuredClone(snap)
			for (const k of Object.keys(r.values)) if (!Object.hasOwn(snap.values, k)) this.#unset(r, k)
			for (const [k, v] of Object.entries(snap.values)) this.#set(r, k, v, false)
			return r
		})
	}

	undo() {
		this.#merge = null
		const step = this.past.at(-1)
		if (!step) return
		this.#keepFilled(step.before)
		this.future = [...this.future, { label: step.label, before: this.#snap(this.#orderOnly(step.before) ? 'order' : 'all'), link: step.link }]
		this.past = this.past.slice(0, -1)
		this.#restore(step.before)
		this.lastLabel = step.label
		this.#emit({ step: 'undo' })
		step.link?.undone(this)
	}

	/**
	 * Undoing past the step that added a row takes the row away. One with a page, or with values typed
	 * since it was added, goes into the trash with them: redo brings it back, but the next edit ends
	 * what redo can do. It goes as it was at its fullest, before its values were undone.
	 */
	#keepFilled(before: Snapshot) {
		if ('order' in before) return
		const stays = new Set(before.rows.map((r) => r.id))
		const going = new Map(untrack(() => this.#data).flatMap((r, at) => (stays.has(r.id) || this.#arrived.has(r.id) ? [] : [[r.id, { r, at }] as const])))
		if (!going.size) return
		// The undone steps since, newest state first: the first that has the row has all that was typed in it.
		const full = new Map<string, MemoryRow>()
		for (const s of this.future) {
			if ('order' in s.before) continue
			for (const r of s.before.rows) if (going.has(r.id) && !full.has(r.id)) full.set(r.id, r)
			if (full.size === going.size) break
		}
		const typed = (r: MemoryRow) => JSON.stringify(this.fields.filter((f) => !f.auto).map((f) => $state.snapshot(r.values[f.id]) ?? null))
		const kept = [...going].flatMap(([id, { r, at }]) => {
			const was = full.get(id) ?? r
			return this.bodies[id] != null || (was !== r && typed(was) !== typed(r)) ? [{ row: structuredClone($state.snapshot(was)) as MemoryRow, at, deleted: Date.now() }] : []
		})
		if (kept.length) this.#trash = [...kept.reverse(), ...this.#trash.filter((t) => !going.has(t.row.id))]
	}

	redo() {
		const step = this.future.at(-1)
		if (!step) return
		this.past = [...this.past, { label: step.label, before: this.#snap(this.#orderOnly(step.before) ? 'order' : 'all'), link: step.link }]
		this.future = this.future.slice(0, -1)
		this.#restore(step.before)
		this.lastLabel = step.label
		this.#emit({ step: 'redo' })
		step.link?.redone(this)
	}

	write(edits: Edit[], label = 'Edit', merge?: string) {
		if (!edits.length) return
		// A row given its Last edited time or by (an import) keeps what it's given.
		const dated = new Set(edits.filter((e) => !e.revert && this.#editStamps.some((f) => f.id === e.field)).map((e) => e.row))
		this.#commit(label, () => {
			for (const e of edits) {
				const r = this.#byId().get(e.row)
				if (!r) continue
				if (e.revert) this.#unset(r, e.field)
				else this.#set(r, e.field, e.value as Value, !dated.has(e.row))
			}
		}, merge)
	}

	/** Text parsed for each field's type. Returns the edits it left out: they don't fit, or can't be changed. */
	writeText(edits: TextEdit[], label = 'Edit', merge?: string): TextEdit[] {
		const left: TextEdit[] = []
		const writes: { e: TextEdit; f: Field; r: MemoryRow; clear: boolean }[] = []
		for (const e of edits) {
			const f = this.#fieldById.get(e.field)
			const r = this.#byId().get(e.row)
			const clear = !e.text.trim() && f?.type !== 'checkbox'
			const p = !f || !r || f.readOnly ? null : clear ? { value: null } : typeOf(f, this.kinds).parse(e.text, f)
			// A new option is a change to the property, which `editFields` says whether people may make.
			if (!p || (p.value === undefined && !(p.create && this.can.editFields))) left.push(e)
			else writes.push({ e, f: f!, r: r!, clear })
		}
		if (!writes.length) return left
		// One step, so a choice the typing made goes away with it on undo.
		this.#commit(label, () => {
			for (const { e, f, r, clear } of writes) {
				if (clear) {
					this.#unset(r, e.field)
					continue
				}
				let p = typeOf(f, this.kinds).parse(e.text, f)
				if (p.value === undefined && p.create) {
					// A choice that isn't one yet becomes one, as typing it into Notion does.
					for (const l of p.create) f.options = sortOptions([...(f.options ?? []), { id: newId('opt'), label: l, hue: HUES[(f.options?.length ?? 0) % HUES.length] }], f.optionSort)
					this.#fieldsChanged = true
					p = typeOf(f, this.kinds).parse(e.text, f)
				}
				if (p.value !== undefined) this.#set(r, e.field, p.value)
			}
		}, merge)
		return left
	}

	reorder(order: string[]) {
		this.#commit('Reorder', () => {
			const rank = new Map(order.map((id, i) => [id, i]))
			this.#data = [...this.#data].sort((a, b) => (rank.get(a.id) ?? Infinity) - (rank.get(b.id) ?? Infinity))
			this.#moved = true
		}, undefined, 'order')
	}

	moveRows(ids: string[], to: number) {
		this.#commit(ids.length === 1 ? 'Move row' : `Move ${ids.length} rows`, () => {
			const set = new Set(ids)
			const moving = this.data.filter((r) => set.has(r.id))
			const rest = this.data.filter((r) => !set.has(r.id))
			rest.splice(Math.max(0, Math.min(to, rest.length)), 0, ...moving)
			this.#data = rest
			this.#moved = true
		}, undefined, 'order')
	}

	setFormula(field: string, formula: string | undefined, typed: 'keep' | 'replace' = 'keep') {
		this.#commit(formula ? 'Set formula' : 'Remove formula', () => {
			const f = this.#fieldById.get(field)
			if (!f) return
			if (formula?.trim()) {
				f.formula = formula
				// A formula property takes the type of what its formula gives (FormulaRunner.resultType).
				const type = f.readOnly ? this.formulas?.resultType?.(formula, f, this.fields) : undefined
				if (type && type !== f.type) f.type = type
			} else delete f.formula
			this.#fieldsChanged = true
			if (typed === 'replace') for (const r of this.data) this.#unset(r, field)
		})
	}

	/** `init`: what the field starts with beside its type and name (a field kind's `kind` and options). Its name is the given one, else its kind's label, else its type's. */
	addField(type: FieldType, name?: string, at?: number, init?: Partial<Omit<Field, 'id' | 'type'>>) {
		const id = newId('field')
		this.#commit('Add property', () => {
			const taken = new Set(this.fields.map((f) => f.name))
			const base = name ?? init?.name ?? this.kinds?.get(init?.kind)?.label ?? TYPES[type].label
			let n = base
			for (let i = 2; taken.has(n); i++) n = `${base} ${i}`
			const f: Field = { ...(type === 'choice' || type === 'multi' ? { options: [] } : {}), ...structuredClone(init ?? {}), id, name: n, type }
			this.fields.splice(at ?? this.fields.length, 0, f)
			this.#fieldsChanged = true
			// An ID numbers the rows there are, in order; a Created or Last edited property starts empty
			// where the rows don't say when (a row's own value under the new id is kept).
			if (f.auto === 'id') {
				const made = this.fields.find((x) => x.id === id)!
				for (const r of this.#data) this.#set(r, id, this.#takeId(made))
			}
		})
		return id
	}

	updateField(id: string, patch: Partial<Omit<Field, 'id'>>) {
		const f = this.#fieldById.get(id)
		if (!f) return
		// A change of kind is a change of type too, even between two kinds stored the same way.
		const retype = (!!patch.type && patch.type !== f.type) || ('kind' in patch && patch.kind !== f.kind)
		this.#commit(retype ? 'Change type' : 'Edit property', () => {
			const old = structuredClone($state.snapshot(f)) as Field
			Object.assign(f, patch)
			this.#fieldsChanged = true
			// An option that's gone leaves the values that held it.
			if (patch.options && old.options && !retype) {
				const kept = new Set(patch.options.map((o) => o.id))
				if (old.options.some((o) => !kept.has(o.id)))
					for (const r of this.data) {
						const v = r.values[id]
						if (Array.isArray(v)) this.#set(r, id, v.filter((x) => kept.has(x)))
						else if (typeof v === 'string' && !kept.has(v)) this.#unset(r, id)
					}
			}
			// A relation that takes one page now keeps the first.
			if (!retype && old.many && !f.many && f.type === 'ref')
				for (const r of this.data) {
					const v = r.values[id]
					if (Array.isArray(v) && v.length > 1) this.#set(r, id, v[0])
				}
			if (!retype) return
			if ((f.type === 'choice' || f.type === 'multi') && !f.options) f.options = []
			// Two kinds stored the same way that write and read values the same way: the values stay as they are.
			const was = typeOf(old, this.kinds)
			const now = typeOf(f, this.kinds)
			if (old.type === f.type && was.format === now.format && was.parse === now.parse) return
			// Typed values carry over as text, read again as the new type; ones that don't fit go.
			for (const r of this.data) {
				if (!Object.hasOwn(r.values, id)) continue
				const v = $state.snapshot(r.values[id]) as Value
				let p = convertValue(v, old, f, this.kinds)
				if (p.value === undefined && p.create) {
					for (const label of p.create) f.options = sortOptions([...(f.options ?? []), { id: newId('opt'), label, hue: HUES[(f.options?.length ?? 0) % HUES.length] }], f.optionSort)
					p = convertValue(v, old, f, this.kinds)
				}
				if (p.value === undefined) this.#unset(r, id)
				else this.#set(r, id, p.value)
			}
		})
	}

	removeField(id: string) {
		this.#commit('Delete property', () => {
			this.fields = this.fields.filter((f) => f.id !== id)
			this.#fieldsChanged = true
			for (const r of this.data) this.#unset(r, id)
		})
	}

	/** Moves a property to just before `before` (null: last) in the table's own order, the one a new view starts in. */
	moveField(id: string, before: string | null) {
		const f = this.#fieldById.get(id)
		if (!f || id === before) return
		this.#commit('Move property', () => {
			const rest = this.fields.filter((x) => x.id !== id)
			const at = before === null ? -1 : rest.findIndex((x) => x.id === before)
			rest.splice(at < 0 ? rest.length : at, 0, f)
			this.fields = rest
			this.#fieldsChanged = true
		})
	}

	/** Copies a property, its settings and every row's value, just after it, named "<name> 2" (or 3, …). Returns the copy's id. */
	duplicateField(id: string) {
		const f = this.#fieldById.get(id)
		if (!f || f.primary) return undefined
		const copy = newId('field')
		this.#commit('Duplicate property', () => {
			const taken = new Set(this.fields.map((x) => x.name.toLowerCase()))
			let i = 2
			while (taken.has(`${f.name} ${i}`.toLowerCase())) i++
			const n = `${f.name} ${i}`
			const { reverse: _, ...rest } = structuredClone($state.snapshot(f)) as Field
			this.fields.splice(this.fields.indexOf(f) + 1, 0, { ...rest, id: copy, name: n })
			this.#fieldsChanged = true
			for (const r of this.data) if (Object.hasOwn(r.values, id)) this.#set(r, copy, structuredClone($state.snapshot(r.values[id])))
		})
		return copy
	}

	/** Adds an empty row (at `at`, else last) and returns its id. */
	addRow(at?: number) {
		const id = newId('row')
		this.#commit('Add row', () => {
			const row = { id, values: this.#stampNew() }
			if (this.raw) this.#data = this.#data.toSpliced(at ?? this.#data.length, 0, row)
			else this.data.splice(at ?? this.data.length, 0, row)
			this.#touch(id, 'add')
		})
		return id
	}

	removeRows(ids: string[]) {
		const set = new Set(ids)
		const deleted = Date.now()
		const gone: TrashItem[] = []
		this.#commit(ids.length === 1 ? 'Delete row' : `Delete ${ids.length} rows`, () => {
			this.#data.forEach((r, at) => {
				if (!set.has(r.id)) return
				this.#touch(r.id, 'remove')
				gone.push({ row: structuredClone($state.snapshot(r)) as MemoryRow, at, deleted })
			})
			this.#data = this.#data.filter((r) => !set.has(r.id))
			// Into the trash, newest first (a row deleted again replaces its older copy), before the change
			// is told, so it's saved with it. Undo puts the rows back from its own snapshot; `trashed` leaves out the rows that are back.
			if (gone.length) this.#trash = [...gone.reverse(), ...this.#trash.filter((t) => !set.has(t.row.id))]
		})
		for (const { row } of gone) if (this.#arrived.has(row.id)) this.#left.add(row.id)
	}

	/** Rows deleted with `removeRows`, newest first, with where they were. Kept apart from the undo steps. */
	#trash = $state.raw<TrashItem[]>([])
	/** The trash whole, as persistSource saves it and puts it back. */
	get trash(): TrashItem[] {
		const here = new Set(this.rows)
		return this.#trash.filter((t) => !here.has(t.row.id))
	}
	set trash(items: TrashItem[]) {
		this.#trash = items
	}

	/** The trash (DataSource.trashed): rows deleted and not back, newest first. */
	trashed(): TrashedRow[] {
		const here = new Set(this.rows)
		return this.#trash.filter((t) => !here.has(t.row.id)).map((t) => ({ id: t.row.id, deleted: t.deleted, values: t.row.values as Record<string, Value> }))
	}

	/** Brings rows back from the trash where they were (as near as the rows now allow), one undo step. Their pages come back with them. */
	restoreRows(ids: string[]) {
		const here = new Set(this.rows)
		const back = this.#trash.filter((t) => ids.includes(t.row.id) && !here.has(t.row.id)).sort((a, b) => a.at - b.at)
		if (!back.length) return
		this.#commit(back.length === 1 ? 'Restore row' : `Restore ${back.length} rows`, () => {
			for (const t of back) {
				const row = structuredClone(t.row)
				for (const f of this.fields) if (Object.hasOwn(row.values, f.id)) row.values[f.id] = valueForNow(row.values[f.id], f, this.kinds)
				const at = Math.min(t.at, this.#data.length)
				if (this.raw) this.#data = this.#data.toSpliced(at, 0, row)
				else this.data.splice(at, 0, row)
				this.#touch(row.id, 'add')
			}
		})
	}

	/** Deletes rows in the trash for good, pages and all. Not an undo step; the undo steps let go of them too, so none can bring them back. */
	purgeRows(ids: string[]) {
		const here = new Set(this.rows)
		const set = new Set(ids.filter((id) => !here.has(id)))
		if (!set.size) return
		this.#trash = this.#trash.filter((t) => !set.has(t.row.id))
		const without = (steps: Step[]) => steps.map((s): Step => ('order' in s.before ? s : { ...s, before: { ...s.before, rows: s.before.rows.filter((r) => !set.has(r.id)) } }))
		this.past = without(this.past)
		this.future = without(this.future)
		for (const id of set) {
			delete this.bodies[id]
			this.#touch(id, 'remove')
		}
		this.#emit({ rows: [...set], step: 'none' })
	}
}
