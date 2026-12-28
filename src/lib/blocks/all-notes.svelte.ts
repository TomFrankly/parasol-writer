/**
 * All Notes: every folder's notes as one read-only source for the kit's views (a list by default),
 * each row a note keyed by its row key (`<folder id>/<note id>`). It's rebuilt when a folder's
 * notes change. Search, sort and filter (by tag, by folder) are the view's own.
 */
import { MemorySource, type MemoryRow, type PersistedViews, persistedViews } from '@parasolui/views'
import { makeView, primaryField, type Field } from '@parasolui/views/core'
type Option = NonNullable<Field['options']>[number]
import { workspaceKey } from '../workspace/workspaces.svelte'
import type { IconValue } from '@parasolui/ui/icon-value'
import { chipHue } from '../workspace/icons.svelte'
import type { Db } from './databases.svelte'
import { firstLook } from './view-look'

export type NoteFolder = { id: string; name: string; icon: IconValue; db: Db }

const fields = (folders: NoteFolder[], tags: Option[]): Field[] => [
	{ id: 'name', name: 'Name', type: 'text', primary: true, readOnly: true },
	{ id: 'folder', name: 'Folder', type: 'choice', icon: 'lucide:folder', readOnly: true, options: folders.map((f) => ({ id: f.id, label: f.name, hue: chipHue(f.icon) })) },
	{ id: 'tags', name: 'Tags', type: 'multi', icon: 'lucide:tag', readOnly: true, options: tags },
	{ id: 'created', name: 'Created', type: 'date', readOnly: true },
	{ id: 'edited', name: 'Last edited', type: 'date', readOnly: true },
	{ id: 'icon', name: 'Icon', type: 'text', pageIcon: true, readOnly: true },
]

/** The gathered rows, whose previews are read from the folder each note is in. */
class Gathered extends MemorySource {
	folders = new Map<string, Db>()
	previewBody(key: string): unknown {
		const at = key.indexOf('/')
		return this.folders.get(key.slice(0, at))?.source.previewBody(key.slice(at + 1)) ?? null
	}
}

export class AllNotes {
	readonly source = new Gathered(fields([], []), [])
	readonly views: PersistedViews
	constructor() {
		this.views = persistedViews(
			workspaceKey('parasol-writer:all-notes-views'),
			() => this.source.fields,
			() => [firstLook(makeView(this.source.fields, { name: 'All Notes', kind: 'list', sorts: [{ field: 'edited', dir: 'desc' }] }))],
		)
	}
	#last = ''
	/** The folders' notes as this source's rows and properties (read in a derived, so it follows them). */
	collect(folders: NoteFolder[], keep?: (key: string, tags: string[]) => boolean): { rows: MemoryRow[]; fields: Field[] } {
		const tags = new Map<string, Option>()
		const rows: MemoryRow[] = []
		this.source.folders = new Map(folders.map((f) => [f.id, f.db]))
		for (const f of folders) {
			if (!f.db.loaded) continue
			const s = f.db.source
			const name = primaryField(s)
			const has = (id: string) => s.fields.some((x) => x.id === id)
			for (const o of s.fields.find((x) => x.id === 'tags')?.options ?? []) if (!tags.has(o.label.toLowerCase())) tags.set(o.label.toLowerCase(), { ...o, id: o.label.toLowerCase() })
			const label = new Map((s.fields.find((x) => x.id === 'tags')?.options ?? []).map((o) => [o.id, o.label.toLowerCase()]))
			for (const row of s.rows) {
				const v = (id: string) => (has(id) ? s.cell(row, id).value : null)
				const t = v('tags')
				const named = Array.isArray(t) ? t.map((x) => label.get(String(x)) ?? String(x)) : []
				if (keep && !keep(`${f.id}/${row}`, named)) continue
				rows.push({
					id: `${f.id}/${row}`,
					values: { name: name ? (s.cell(row, name.id).value as string) : '', folder: f.id, tags: named, created: v('created') as string | null, edited: v('edited') as string | null, icon: v('icon') as string | null },
				})
			}
		}
		return { rows, fields: fields(folders, [...tags.values()]) }
	}
	/** Puts what `collect` read into the source, when it differs from what's there. */
	fill(got: { rows: MemoryRow[]; fields: Field[] }) {
		const key = JSON.stringify(got)
		if (key === this.#last) return
		this.#last = key
		this.source.load(got.rows, got.fields)
	}
}
