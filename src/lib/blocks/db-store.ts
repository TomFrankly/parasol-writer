/**
 * Keeps one database in the vault: opens it with how each row's text starts, reads a text when it's
 * asked for, and saves only what changed. A row is deleted from the vault only when it was here and
 * went from here, never because this window hasn't got it.
 *
 * The kit's persistSource does this for a source that's whole in memory: it reads the store again
 * before a save and compares every page, which here would read (and let go of) every text. So the
 * saving is Writer's, on the kit's SaveLine: one save at a time, a moment after the last change and
 * at least every 1.5 s, tried again until it's through.
 */
import { askBeforeLeaving, SaveLine } from '@parasolui/ui/unsaved'
import type { Field, SourceChange } from '@parasolui/views/core'
import type { MemoryRow } from '@parasolui/views'
import type { DbSource } from './db-source.svelte'
import { merge3 } from '../sync/merge'
import type { DbChange, OpenedDb, PeekedDb, RowText } from './page-store'

/** One call to the vault. A change is followed until it's answered (Databases' `saveNow` waits for it). */
type Call = <T = unknown>(op: string, ...args: unknown[]) => Promise<T>
type Values = Record<string, unknown>

const same = (a: Values, b: Values): boolean => {
	const keys = Object.keys(b)
	return Object.keys(a).length === keys.length && keys.every((k) => a[k] === b[k] || JSON.stringify(a[k]) === JSON.stringify(b[k]))
}

export type DbStore = {
	/** Settles once what the vault has is in the source, or couldn't be read (`onError` has said so, and nothing is saved then). */
	ready: Promise<void>
	/** Saves what's waiting and settles once the vault has it. Rejects when it can't be saved. */
	flush(): Promise<void>
	/** Saves everything here, changed or not (a new database's first rows). */
	saveAll(): Promise<void>
	/**
	 * These rows (and the properties and the order) changed in the vault on another device: they show
	 * here. What was changed here and isn't saved yet is put together with it, and saved after. False
	 * when what's here was never read from the vault, so it has to be opened again.
	 */
	take(rows: string[], trash: (row: string, on: boolean) => void): Promise<boolean>
	/** Stops saving, once what's waiting is sent; `drop` leaves that out (the database is deleted). */
	stop(drop?: boolean): void
}

/** Another device's changes are going into the vault: saves wait for it, or one could put back what it replaces. */
let held: Promise<void> | null = null
/** Runs `go` with every save here waiting until it's done. Nothing in it may wait for a save. */
export async function holdSaves<T>(go: () => Promise<T>): Promise<T> {
	while (held) await held
	let done!: () => void
	held = new Promise((r) => (done = r))
	try {
		return await go()
	} finally {
		held = null
		done()
	}
}

/** `onError`: the database couldn't be read, or saving it starts failing. */
export function dbStore(id: string, source: DbSource, call: Call, trashed: (row: string) => boolean, onError: (what: 'read' | 'save', error: unknown) => void): DbStore {
	/** What the vault has, as this window last read or wrote it. */
	let got: OpenedDb | null = null
	let known: Map<string, Values> | null = null
	let fields = ''
	let order = ''
	/** Rows whose values may have changed since the last save, or every one (a property changed). */
	let touched = new Set<string>()
	let all = true
	/** Something here hasn't been sent. */
	let waiting = false
	/** The vault has answered; `unread` when it couldn't be read. */
	let opened = false
	let unread: { error: unknown } | null = null
	/** What the vault had is being put in the source: no change to save. */
	let filling = false
	/** A save on its way to the vault, and another device's changes on their way in: one waits for the other. */
	let sending: Promise<void> | null = null
	let taking: Promise<unknown> | null = null

	/** The rows a new database starts with: they give way to what the vault has. */
	const seed = new Set(source.rows)

	const line = new SaveLine({ waiting: () => waiting && opened && !unread, send: save, onError: (e) => onError('save', e) })
	const unsubscribe = source.subscribe((c: SourceChange) => {
		if (filling) return
		if (!c.changes || c.fields) all = true
		for (const x of c.changes ?? []) touched.add(x.row)
		waiting = true
		if (opened && !unread) line.changed()
	})
	// A change the vault didn't take: closing the window asks.
	const unask = typeof window === 'undefined' ? () => {} : askBeforeLeaving(() => waiting && line.error !== null)
	source.texts = (rows, most) => call<Record<string, RowText>>('texts', id, rows, ...(most ? [most] : []))

	/** Puts what the vault has in the source. Rows added while it was answering stay, after its own. */
	async function open(): Promise<void> {
		got = await call<OpenedDb | null>('openDb', id)
		if (!got) return
		const have = new Set(got.rows.map((r) => r.id))
		const added = (source.plain(source.data) as MemoryRow[]).filter((r) => !seed.has(r.id) && !have.has(r.id))
		const texts = added.flatMap((r) => (source.textIsHere(r.id) && source.plainText(r.id) ? [[r.id, source.plainText(r.id)] as const] : []))
		fields = JSON.stringify(got.fields)
		order = got.rows.map((r) => r.id).join('\n')
		known = new Map(got.rows.map((r) => [r.id, { ...r.values }]))
		filling = true
		try {
			source.opened(got.openings)
			source.load(got.rows as MemoryRow[], got.fields as Field[])
		} finally {
			filling = false
		}
		touched.clear()
		all = waiting = false
		if (added.length) source.put(added)
		for (const [row, doc] of texts) source.setBody(row, doc)
	}

	async function save(): Promise<void> {
		for (let wait = held ?? taking; wait; wait = held ?? taking) await wait.catch(() => {})
		const now = saveNow()
		sending = now.catch(() => {})
		try {
			await now
		} finally {
			sending = null
		}
	}
	async function saveNow(): Promise<void> {
		// Rows the vault had that never got into the source aren't known here, so they're never "gone".
		const had = (known ??= new Map())
		const gone = () => {
			const here = new Set(source.rows)
			return [...had.keys()].filter((r) => !here.has(r))
		}
		// A row taken away for good (its adding was undone, it moved) may come back by Undo or Redo: its text is kept here.
		const away = gone().filter((r) => !trashed(r))
		source.pin(away)
		if (away.some((r) => !source.textIsHere(r))) await Promise.allSettled(away.map((r) => source.loadBody(r)))
		// From here to the call nothing waits, so what's sent is of one moment.
		const left = gone()
		const removed = left.filter((r) => !trashed(r))
		const rows: NonNullable<DbChange['rows']> = []
		for (const r of source.data) {
			const row = r.id
			const was = had.get(row)
			const text = source.unsavedTexts.has(row) || (!was && source.textIsHere(row))
			if (was && !text && !all && !touched.has(row)) continue
			const values = source.plain(r.values)
			if (was && !text && same(was, values)) continue
			const base = source.revs.get(row)
			rows.push({ id: row, values, ...(text && { body: source.plainText(row), ...(base !== undefined && { base }) }) })
		}
		const nowFields = source.plain(source.fields)
		const fieldsText = JSON.stringify(nowFields)
		const ids = source.rows
		const nowOrder = ids.join('\n')
		const before = { touched, all, texts: new Set(source.unsavedTexts) }
		touched = new Set()
		all = waiting = false
		source.unsavedTexts.clear()
		const change: DbChange = {
			...((!got || fieldsText !== fields) && { v: 1, fields: nowFields }),
			...(rows.length && { rows }),
			...(nowOrder !== order && { order: [...ids] }),
			...(removed.length && { removed }),
		}
		if (Object.keys(change).length) {
			try {
				const revs = await call<Record<string, { rev: number; size: number }>>('change', id, change)
				const sent = new Map(rows.map((r) => [r.id, r.body]))
				for (const [row, r] of Object.entries(revs)) source.saved(row, r, sent.get(row))
			} catch (e) {
				// Still to be saved, with what changed since.
				for (const r of before.touched) touched.add(r)
				for (const r of before.texts) source.unsavedTexts.add(r)
				all ||= before.all
				waiting = true
				throw e
			}
		}
		got ??= { rows: [], openings: {} }
		for (const r of left) had.delete(r)
		for (const r of rows) had.set(r.id, r.values)
		fields = fieldsText
		order = nowOrder
		source.trim()
	}

	const ready = open()
		.catch((error: unknown) => {
			unread = { error }
			console.error(`Couldn’t read the database ${id}, so changes to it aren’t saved in this visit.`, error)
			onError('read', error)
		})
		.then(() => {
			opened = true
			if (waiting && !unread) line.changed()
		})
	const flush = async (): Promise<void> => {
		await ready
		if (unread) {
			if (waiting) throw unread.error
			return
		}
		await line.flush()
	}
	async function take(ids: string[], trash: (row: string, on: boolean) => void): Promise<boolean> {
		while (taking ?? sending) await (taking ?? sending)?.catch(() => {})
		const now = takeNow(ids, trash)
		taking = now
		try {
			return await now
		} finally {
			taking = null
		}
	}
	async function takeNow(ids: string[], trash: (row: string, on: boolean) => void): Promise<boolean> {
		await ready
		if (unread) return true
		if (!known || !got) return false
		const had = known
		const now = await call<PeekedDb | null>('peek', id, ids, ids.filter((r) => source.textIsHere(r)))
		// Its page goes too, and takes this with it.
		if (!now) return true
		// Changed here since the last save, and elsewhere: joined as sync joins two devices' (it's loaded only then).
		const both = ids.filter((r) => source.unsavedTexts.has(r))
		const join = both.length ? (await import('../sync/merge-text')).mergeText : null
		// From here nothing waits, so what's here stays as it is until it's done.
		const plain = new Map((source.plain(source.data) as MemoryRow[]).map((r) => [r.id, r]))
		const nowFields = JSON.stringify(now.fields)
		const here = JSON.stringify(source.plain(source.fields))
		const next = here === fields ? now.fields : (merge3(JSON.parse(fields), JSON.parse(here), now.fields) as unknown[])
		const orderHere = source.rows.join('\n')
		const gone: string[] = []
		const put: MemoryRow[] = []
		const [wasQuiet, wasMirroring] = [source.quiet, source.mirroring]
		// Not an edit: nothing is stamped, saved or copied to the other side of a relation (that comes too).
		filling = source.quiet = source.mirroring = true
		try {
			for (const row of ids) {
				const r = now.rows[row]
				if (!r || r.trashed) {
					if (plain.has(row)) gone.push(row)
					if (r) trash(row, true)
					had.delete(row)
					continue
				}
				trash(row, false)
				const [mine, before] = [plain.get(row)?.values as Values | undefined, had.get(row)]
				const values = mine && before && !same(before, mine) ? (merge3(before, mine, r.values) as Values) : r.values
				// Taken away here a moment ago, and not saved yet.
				if (!mine && before) continue
				put.push({ id: row, values: values as MemoryRow['values'] })
				had.set(row, { ...r.values })
			}
			if (gone.length) source.departed(gone)
			if (put.length) source.put(put)
			for (const row of ids) {
				const r = now.rows[row]
				if (!r || r.trashed || source.revs.get(row) === r.rev) continue
				if (!source.unsavedTexts.has(row)) source.arrived(row, { doc: r.doc, opening: r.opening, rev: r.rev, size: r.size })
				else if (join && r.doc) {
					const m = join({ key: row, seq: 0, base: source.textBefore(row), mine: source.plainText(row), theirs: r.doc, mineAt: Date.now(), theirsAt: 0 })
					source.arrived(row, { doc: m.doc, opening: r.opening, rev: r.rev, size: r.size })
					if (m.lost) void call('saveVersion', `${id}/${row}`, Date.now(), m.lost.doc, 'Untitled', m.lost.label)
				}
			}
			// A new order, unless it was changed here too: rows only here come after.
			const moved = orderHere === order && now.order.join('\n') !== source.rows.join('\n')
			if (moved || nowFields !== fields) {
				const all = new Map((source.plain(source.data) as MemoryRow[]).map((r) => [r.id, r]))
				const list = moved ? [...now.order.flatMap((r): MemoryRow[] => (all.has(r) ? [all.get(r)!] : [])), ...[...all.values()].filter((r) => !now.order.includes(r.id))] : [...all.values()]
				source.load(list, nowFields !== fields ? (next as Field[]) : undefined)
			}
			fields = nowFields
			order = now.order.join('\n')
		} finally {
			filling = false
			source.quiet = wasQuiet
			source.mirroring = wasMirroring
		}
		if (waiting) line.changed()
		return true
	}
	return {
		ready,
		flush,
		take,
		async saveAll() {
			await ready
			all = waiting = true
			await flush()
		},
		stop(drop = false) {
			unsubscribe()
			unask()
			if (drop) waiting = false
			line.stop()
		},
	}
}
