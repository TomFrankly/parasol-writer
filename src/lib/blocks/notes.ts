/**
 * A Notes workspace on the Block Tree's store: a folder is a database (a node of kind `database`
 * with `folder`), a note is one of its records (properties, and a page of blocks). What makes it
 * Notes is its shape: flat folders of notes shown as a list with the open note beside it, no pages
 * inside pages. A database made there (Tasks) is the same thing with other properties and views.
 */
import { makeView, type Field } from '@parasolui/views/core'
import { PAGE_FIELDS, type DbSeed } from './databases.svelte'
import { keptHere } from '../place'

/** A folder's properties: what every note has. */
export const NOTE_FIELDS = (): Field[] => [
	{ id: 'name', name: 'Name', type: 'text', primary: true },
	{ id: 'tags', name: 'Tags', type: 'multi', icon: 'lucide:tag', options: [] },
	{ id: 'created', name: 'Created', type: 'date', auto: 'created', readOnly: true },
	{ id: 'edited', name: 'Last edited', type: 'date', auto: 'edited', readOnly: true },
	...PAGE_FIELDS,
]

/** A folder's first views: its notes as a list, newest edit first, and as a table of their properties. */
export const folderViews = (f: Field[]) => [makeView(f, { name: 'Notes', kind: 'list', sorts: [{ field: 'edited', dir: 'desc' }] }), makeView(f, { name: 'Table', kind: 'table' })]

export const folderSeed = (): DbSeed => ({ fields: NOTE_FIELDS(), rows: [], views: folderViews })

const text = (t: string, bold = false) => ({ type: 'text', text: t, ...(bold && { marks: [{ type: 'strong' }] }) })
const p = (...parts: (string | ReturnType<typeof text>)[]) => ({ type: 'paragraph', content: parts.map((x) => (typeof x === 'string' ? text(x) : x)) })
const bullet = (...parts: (string | ReturnType<typeof text>)[]) => ({ type: 'flat_list_item', attrs: { kind: 'bullet', depth: 0, checked: false }, content: parts.map((x) => (typeof x === 'string' ? text(x) : x)) })

/** A new Notes workspace's first folder, with a note that says how it works. */
export function firstFolder(): DbSeed {
	const now = new Date().toISOString()
	return {
		fields: NOTE_FIELDS().map((f) => (f.id === 'tags' ? { ...f, options: [{ id: 'welcome', label: 'welcome', hue: 'blue' as const }] } : f)),
		rows: [{ id: 'welcome', values: { name: 'Welcome', tags: ['welcome'], created: now, edited: now, icon: '👋' } }],
		bodies: {
			welcome: {
				type: 'doc',
				content: [
					p(`Your notes are kept in a database ${keptHere()}. No account needed. Everything you write here is saved as you type.`),
					bullet('A ', text('folder', true), ' holds notes. Pick one in the sidebar to see its notes as a list, with the open note beside it.'),
					bullet('A note has ', text('properties', true), ' above its text: Tags, Created and Last edited to start with. Add your own to a folder, and every note in it has them.'),
					bullet('A folder can also be shown as a table, a board, a gallery or a calendar: add a view from its tabs.'),
					bullet('A ', text('database', true), ' is a folder set up for something else, like tasks. Add one from the + beside Databases.'),
					p('Delete this note whenever you like.'),
				],
			},
		},
		views: folderViews,
	}
}
