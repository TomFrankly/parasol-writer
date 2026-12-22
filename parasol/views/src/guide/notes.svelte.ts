/**
 * An app whose rows are in its own database tables, with the properties' settings kept by the kit:
 * docs/guides/database-app.md shows the regions of this file.
 */
import { MemorySource, persistSource, type MemoryRow, type SourceStore } from '@parasolui/views'
import type { Choice, Field } from '@parasolui/views/core'

/** The app's folders table. */
export type FolderTable = { all: Choice[]; save(folders: Choice[]): void }

// #region source
const fields = (folders: Choice[]): Field[] => [
	{ id: 'title', name: 'Title', type: 'text', primary: true },
	{ id: 'cover', name: 'Cover', type: 'image', pageCover: true },
	{ id: 'folder', name: 'Folder', type: 'choice', options: folders },
	{ id: 'words', name: 'Words', type: 'number' },
]

export class NotesSource extends MemorySource {
	#folders: FolderTable
	constructor(rows: MemoryRow[], folders: FolderTable) {
		super(fields(folders.all), rows)
		this.#folders = folders
	}
	updateField(id: string, patch: Partial<Omit<Field, 'id'>>) {
		// Folders are rows in a table of the app's own.
		if (id === 'folder' && patch.options) this.#folders.save(patch.options)
		// Everything else is the kit's to handle: the cover's height, a number's format, a name.
		super.updateField(id, patch)
	}
}
// #endregion

// #region settings
/** The notes, with the property settings from last time already on them. Throws when those can't be read. */
export async function openNotes(rows: MemoryRow[], folders: FolderTable, store: SourceStore) {
	const notes = persistSource(new NotesSource(rows, folders), {
		key: 'notes:settings',
		only: 'settings',
		store,
		// The folders table has these already.
		skip: (field, setting) => field === 'folder' && setting === 'options',
	})
	await notes.ready
	if (notes.error) throw notes.error
	return notes.source
}
// #endregion
