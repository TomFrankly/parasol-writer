/**
 * Sends a MemorySource's value changes to where they're kept (a server, a file), through a
 * SyncTracker (`@parasolui/ui/sync`), and marks the cells while they save (optimistic).
 *
 *   const sync = new SyncTracker({ toaster })
 *   const { source } = syncWrites(new MemorySource(FIELDS, rows), { sync, save: (edits) => api.patch(edits) })
 *   <ViewHost {source} … />  <SyncStatus {sync} />
 *
 * Every change to stored values (an edit, a paste, a fill, an undo) shows at once, as always, and
 * runs one save with its values (`Edit`s: a value, or `revert` for a value taken away). While it
 * saves, its cells are marked pending (their values dimmed); if it fails they're marked failed (a
 * red corner, as Google Sheets marks an error), the tracker's toast offers Retry and Revert, and
 * Revert writes the last saved values back. Offline, saves wait and go when the browser is back.
 *
 * Only values: rows added or removed, fields and pages are the app's to save (`sync.run`). Changes
 * that came from outside (`source.load`, `source.put`) are taken as saved, except in a cell whose edit is still
 * waiting or failed: the edit stays on screen. Revert leaves alone a cell changed again since.
 */
import { sameValue } from '@parasolui/ui/merge-values'
import type { SyncTracker } from '@parasolui/ui/sync'
import type { CellSync, Edit, Value } from '../core/model'
import type { MemorySource } from './memory.svelte'

export type SyncWritesOptions = {
	sync: SyncTracker
	/** Sends one change's values. Throw (or reject) when they didn't save. */
	save: (edits: Edit[]) => unknown
}

/** The tracker's key for one cell. */
export const cellKey = (row: string, field: string) => `${row}\u001f${field}`

export function syncWrites<S extends MemorySource>(source: S, { sync, save }: SyncWritesOptions): { source: S & { readonly sync: CellSync }; stop: () => void } {
	// What's saved, by row and field (missing: no stored value).
	const saved = new Map<string, Record<string, Value>>()
	const keep = (rows: { id: string; values: Record<string, Value> }[]) => {
		for (const r of rows) saved.set(r.id, { ...r.values })
	}
	keep($state.snapshot(source.data) as { id: string; values: Record<string, Value> }[])

	const cells: CellSync = { cellState: (row, field) => sync.mark(cellKey(row, field)) }
	Object.defineProperty(source, 'sync', { value: cells, configurable: true })

	/** Each cell's newest edit that hasn't saved. */
	const unsaved = new Map<string, Edit>()
	const shows = (e: Edit) => {
		const r = source.data.find((r) => r.id === e.row)
		if (!r) return false
		return Object.hasOwn(r.values, e.field) ? !e.revert && sameValue($state.snapshot(r.values[e.field]), e.value) : !!e.revert
	}

	let reverting = false
	/** Changes the source without sending it. */
	const quietly = (change: () => void) => {
		reverting = true
		try {
			change()
		} finally {
			reverting = false
		}
	}
	const stop = source.subscribe((change) => {
		if (reverting) return
		const rows = new Map(source.data.map((r) => [r.id, r]))
		if (change.outside) {
			keep(($state.snapshot(source.data) as { id: string; values: Record<string, Value> }[]).filter((r) => !change.rows || change.rows.includes(r.id)))
			// Rows loaded over an edit that hasn't saved: the edit goes back on top.
			const covered = [...unsaved.values()].filter((e) => rows.has(e.row) && !shows(e))
			if (covered.length) quietly(() => source.write(covered, 'Edit'))
			return
		}
		const edits: Edit[] = []
		for (const c of change.changes ?? []) {
			if (c.kind !== 'update') continue
			const r = rows.get(c.row)
			if (!r) continue
			for (const field of c.fields) {
				edits.push(Object.hasOwn(r.values, field) ? { row: c.row, field, value: $state.snapshot(r.values[field]) as Value } : { row: c.row, field, revert: true })
			}
		}
		if (!edits.length) return
		for (const e of edits) unsaved.set(cellKey(e.row, e.field), e)
		const settle = () => {
			for (const e of edits) if (unsaved.get(cellKey(e.row, e.field)) === e) unsaved.delete(cellKey(e.row, e.field))
		}
		const name = (id: string) => source.fields.find((f) => f.id === id)?.name ?? id
		void sync.run({
			label: edits.length === 1 ? name(edits[0].field) : `${edits.length} values`,
			keys: edits.map((e) => cellKey(e.row, e.field)),
			save: async () => {
				await save(edits)
				for (const e of edits) {
					const was = saved.get(e.row) ?? {}
					if (e.revert) delete was[e.field]
					else was[e.field] = e.value
					saved.set(e.row, was)
				}
				settle()
			},
			revert: () => {
				// Back to what's saved now, where this edit is still what's shown.
				const before = edits.filter(shows).map(({ row, field }): Edit => {
					const was = saved.get(row)
					return was && Object.hasOwn(was, field) ? { row, field, value: was[field] } : { row, field, revert: true }
				})
				quietly(() => source.write(before, 'Revert'))
				settle()
			},
		})
	})

	return {
		source: source as S & { readonly sync: CellSync },
		stop: () => {
			stop()
			delete (source as { sync?: CellSync }).sync
		},
	}
}
