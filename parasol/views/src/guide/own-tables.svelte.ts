/**
 * An app that keeps its notes in a SQLite table of its own and saves them with `saveQueue`:
 * docs/guides/database-app.md shows the regions of this file.
 */
import { saveQueue, type Change } from '@parasolui/ui/unsaved'

export type Note = { id: string; title: string; page: unknown }
/** The app's calls to its database, which runs in a worker. */
export type NotesTable = { all(): Promise<Note[]>; save(changes: Change<Note>[], left: boolean): Promise<unknown> }

// #region queue
export async function openTable(table: NotesTable) {
	const queue = saveQueue<Note>({ key: 'notes', save: (changes, left) => table.save(changes, left) })
	// What the last visit couldn't save goes in first, so the rows read next have it.
	await queue.ready
	const notes = $state(await table.all())
	return {
		notes,
		edit(note: Note, change: Partial<Note>) {
			Object.assign(note, change)
			queue.put(note.id, () => note)
		},
		remove(note: Note) {
			const at = notes.indexOf(note)
			if (at < 0) return
			notes.splice(at, 1)
			queue.remove(note.id)
		},
		flush: queue.flush,
	}
}
// #endregion

// #region sql
export const TABLE = 'create table if not exists notes (id text primary key, json text, at integer not null)'
export const SAVE = `insert into notes values (?, ?, ?)
	on conflict (id) do update set json = excluded.json, at = excluded.at`
/** For what an earlier visit left: written only where it's newer than the row. */
export const SAVE_LEFT = `${SAVE} where excluded.at > at`
export const ALL = 'select json from notes where json is not null'
// #endregion
