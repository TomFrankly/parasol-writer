/**
 * A Notes workspace on the Block Tree's store: a folder is a database (a node of kind `database`
 * with `folder`), a note is one of its records (properties, and a page of blocks). What makes it
 * Notes is its shape: flat folders of notes shown as a list with the open note beside it, no pages
 * inside pages. A database made there (Tasks) is the same thing with other properties and views.
 */
import { makeView, type Field } from '@parasolui/views/core'
import { PAGE_FIELDS, type DbSeed } from './databases.svelte'
import { firstLook } from './view-look'

/** A folder's properties: what every note has. */
export const NOTE_FIELDS = (): Field[] => [
	{ id: 'name', name: 'Name', type: 'text', primary: true },
	{ id: 'tags', name: 'Tags', type: 'multi', icon: 'lucide:tag', options: [] },
	{ id: 'created', name: 'Created', type: 'date', auto: 'created', readOnly: true },
	{ id: 'edited', name: 'Last edited', type: 'date', auto: 'edited', readOnly: true },
	...PAGE_FIELDS,
]

/** A folder's first views: its notes as a list, newest edit first, and as a table of their properties. */
export const folderViews = (f: Field[]) => [firstLook(makeView(f, { name: 'Notes', kind: 'list', sorts: [{ field: 'edited', dir: 'desc' }] })), makeView(f, { name: 'Table', kind: 'table' })]

export const folderSeed = (): DbSeed => ({ fields: NOTE_FIELDS(), rows: [], views: folderViews })

/** A new Notes workspace's first folder: Welcome, and Block Examples when there is one (starter/index.ts). */
export function firstFolder(docs: { welcome: unknown; examples: unknown | null }): DbSeed {
	const now = Date.now()
	// Welcome is the newest, so it's at the top of the list.
	const note = (id: string, name: string, icon: string, ago: number) => {
		const at = new Date(now - ago).toISOString()
		return { id, values: { name, tags: ['welcome'], created: at, edited: at, icon } }
	}
	return {
		fields: NOTE_FIELDS().map((f) => (f.id === 'tags' ? { ...f, options: [{ id: 'welcome', label: 'welcome', hue: 'blue' as const }] } : f)),
		rows: [note('welcome', 'Welcome', '👋', 0), ...(docs.examples ? [note('examples', 'Block Examples', '🧱', 60_000)] : [])],
		bodies: { welcome: docs.welcome, ...(docs.examples ? { examples: docs.examples } : {}) },
		views: folderViews,
	}
}
