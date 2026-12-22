/**
 * Keeps one database in the vault for the kit's persistSource: opens it with how each row's text
 * starts, reads a text when it's asked for, and saves only what changed. A row is deleted from the
 * vault only when it was here and went from here, never because this window hasn't got it.
 */
import type { SourceChange } from '@parasolui/views/core'
import type { DbSource } from './db-source.svelte'
import type { DbChange, OpenedDb, RowText } from './page-store'

/** One call to the vault. A change is followed until it's answered (Databases' `saveNow` waits for it). */
type Call = <T = unknown>(op: string, ...args: unknown[]) => Promise<T>
type Values = Record<string, unknown>

const same = (a: Values, b: Values): boolean => {
	const keys = Object.keys(b)
	return Object.keys(a).length === keys.length && keys.every((k) => a[k] === b[k] || JSON.stringify(a[k]) === JSON.stringify(b[k]))
}

export function dbStore(id: string, source: DbSource, call: Call, trashed: (row: string) => boolean) {
	/** What the vault has, as this window last read or wrote it. */
	let got: OpenedDb | null = null
	let known: Map<string, Values> | null = null
	let fields = ''
	let order = ''
	/** Rows whose values may have changed since the last save, or every one (a property changed). */
	let touched = new Set<string>()
	let all = true
	let last: Promise<void> = Promise.resolve()

	source.subscribe((c: SourceChange) => {
		// What the vault had is in the source now: only what changes from here on is saved.
		if (got && !known && c.outside) {
			const here = new Set(source.rows)
			known = new Map(got.rows.filter((r) => here.has(r.id)).map((r) => [r.id, { ...r.values }]))
			touched.clear()
			all = false
			return
		}
		if (!c.changes || c.fields) all = true
		for (const x of c.changes ?? []) touched.add(x.row)
	})
	source.texts = (rows, most) => call<Record<string, RowText>>('texts', id, rows, ...(most ? [most] : []))

	async function save(): Promise<void> {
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
		all = false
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
				for (const [row, r] of Object.entries(revs)) source.saved(row, r)
			} catch (e) {
				// Still to be saved, with what changed since.
				for (const r of before.touched) touched.add(r)
				for (const r of before.texts) source.unsavedTexts.add(r)
				all ||= before.all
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

	return {
		async load(): Promise<unknown> {
			got = await call<OpenedDb | null>('openDb', id)
			if (!got) return null
			fields = JSON.stringify(got.fields)
			order = got.rows.map((r) => r.id).join('\n')
			source.opened(got.openings)
			return { v: got.v ?? 1, fields: got.fields, rows: got.rows }
		},
		/** One save at a time: each sends what changed since the one before it. */
		save(): Promise<void> {
			const next = last.then(save, save)
			last = next.catch(() => {})
			return next
		},
	}
}
