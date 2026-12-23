/**
 * Folders and tags that are pages of a database, related to the notes. Between the databases as Notion
 * gives them (`Tables`: sdk.ts, or a stand-in) and the vault, which knows a note's one folder and its tags.
 *
 * What a note is related to and Writer doesn't show as its folder or a tag is never taken off it.
 */
import type { Layout } from './layout'
import type { NoteRow, Place, Rows, RowsState, Tag } from './types'

/** A page of the tags or folders database. */
export type LinkPage = { id: string; title: string; type?: string | null; parent?: string | null; archived?: boolean; emoji?: string }
/** What a note is related to, by page id. `cut`: Notion gave only some of them. */
export type Links = { ids: string[]; cut?: boolean }
/** A note as its database has it: `folder` and `tags` are filled in where those are options. */
export type RawNote = Omit<NoteRow, 'also'> & { folderLinks?: Links; tagLinks?: Links }
export type RawState = { status: 'loading' | 'ready' | 'error'; error?: string; more: boolean; notes: RawNote[]; tags: LinkPage[]; folders: LinkPage[]; morePages?: boolean }
export type NoteSet = { title?: string; settings?: string; folder?: string | null; tags?: string[]; folderLinks?: string[]; tagLinks?: string[] }
export type Where = 'tags' | 'folders'

export interface Tables {
	watch(onchange: (state: RawState) => void): () => void
	create(set: NoteSet): Promise<string>
	update(id: string, set: NoteSet): Promise<void>
	createPage(where: Where, page: { title: string; type?: string | null; parent?: string | null }): Promise<string>
	updatePage(where: Where, id: string, page: { title?: string; parent?: string | null }): Promise<void>
	/** Notion's own archive: the page is kept, and leaves the database's lists. */
	archivePage(where: Where, id: string): Promise<void>
	open(id: string): Promise<void>
}

/** How long links set here stand against an older answer from Notion. */
const MINE = 20_000
const same = (a: string[], b: string[]) => a.length === b.length && a.every((x, i) => x === b[i])

/** Each page's name in Writer, where two tags can't have the same one. */
function named(pages: LinkPage[]): Map<string, string> {
	const out = new Map<string, string>()
	const taken = new Set<string>()
	for (const p of [...pages].sort((a, b) => a.id.localeCompare(b.id))) {
		const title = p.title.trim() || 'Untitled'
		let name = title
		for (let n = 2; taken.has(name.toLowerCase()); n++) name = `${title} (${n})`
		taken.add(name.toLowerCase())
		out.set(p.id, name)
	}
	return out
}

/** The notes with their folder and tags, and the lists of both. */
export function relate(raw: Pick<RawState, 'notes' | 'tags' | 'folders' | 'morePages'>, layout: Layout): Pick<RowsState, 'rows' | 'folders' | 'tags' | 'morePlaces'> {
	const isFolder = (p: LinkPage) => layout.folders === 'database' || (!!p.type && layout.folderTypes.includes(p.type))
	const folderPages = layout.folders === 'select' ? [] : (layout.folders === 'database' ? raw.folders : raw.tags).filter(isFolder)
	const folders = new Map(folderPages.map((p) => [p.id, p]))
	const tags = new Map(layout.tags === 'database' ? raw.tags.map((p) => [p.id, p]) : [])
	const names = named([...tags.values()])
	const usedFolders = new Set<string>()
	const usedTags = new Set<string>()

	const rows = raw.notes.map(({ folderLinks, tagLinks, ...n }): NoteRow => {
		const row: NoteRow = { ...n }
		const from = layout.folders === 'tags' ? tagLinks : folderLinks
		let mine: string | null = null
		if (layout.folders !== 'select') {
			const inside = (from?.ids ?? []).filter((id) => folders.has(id))
			mine = row.folder = inside[0] ?? null
			if (inside.length > 1) row.also = inside.slice(1)
			if (mine) usedFolders.add(mine)
		}
		if (layout.tags === 'database') {
			row.tags = (tagLinks?.ids ?? []).filter((id) => id !== mine && tags.has(id)).map((id): Tag => ({ key: id, label: names.get(id)!, hue: 'gray' }))
			row.tags.forEach((t) => usedTags.add(t.key!))
		}
		return row
	})
	// Something archived is listed only while a note still has it. A folder is a tag only for the notes that are in another one too.
	const place = (p: LinkPage, title: string): Place => ({ key: p.id, title, ...(p.emoji && { emoji: p.emoji }), ...(layout.parents && folders.has(p.id) && { parent: p.parent && p.parent !== p.id && folders.has(p.parent) ? p.parent : null }) })
	const shown = folderPages.filter((p) => !p.archived || usedFolders.has(p.id))
	return {
		rows,
		morePlaces: raw.morePages,
		...(layout.folders !== 'select' && { folders: shown.map((p) => place(p, p.title.trim() || 'Untitled')) }),
		...(layout.tags === 'database' && { tags: [...tags.values()].filter((p) => usedTags.has(p.id) || (!p.archived && !folders.has(p.id))).map((p) => ({ key: p.id, title: names.get(p.id)! })) }),
	}
}

export function rowsOver(tables: Tables, layout: Layout): Rows {
	let last: RawState | null = null
	const related = layout.folders !== 'select' || layout.tags !== 'select'
	const folderKey = layout.folders === 'tags' ? 'tagLinks' : 'folderLinks'
	const at: Where = layout.folders === 'tags' ? 'tags' : 'folders'

	/** What was set here, until Notion's answer has it. */
	type Mine = { folderLinks?: string[]; tagLinks?: string[]; until: number }
	const mine = new Map<string, Mine>()
	const pages = new Map<string, { where: Where; page: Partial<LinkPage>; made: boolean; until: number }>()

	function over(n: RawNote): RawNote {
		const m = mine.get(n.id)
		if (!m) return n
		const there = (['folderLinks', 'tagLinks'] as const).every((k) => !m[k] || same(m[k], n[k]?.ids ?? []))
		if (there || Date.now() > m.until) return (mine.delete(n.id), n)
		return { ...n, ...(m.folderLinks && { folderLinks: { ids: m.folderLinks } }), ...(m.tagLinks && { tagLinks: { ids: m.tagLinks } }) }
	}
	function pagesOver(where: Where, list: LinkPage[]): LinkPage[] {
		const out = new Map(list.map((p) => [p.id, p]))
		for (const [id, m] of pages) {
			if (m.where !== where) continue
			const p = out.get(id)
			const there = p && Object.entries(m.page).every(([k, v]) => (p[k as keyof LinkPage] ?? null) === (v ?? null))
			if (there || Date.now() > m.until) pages.delete(id)
			else if (p || m.made) out.set(id, { id, title: '', ...p, ...m.page })
		}
		return [...out.values()]
	}
	/** One note as it's shown, and what it's related to. One made a moment ago may not be in Notion's list. */
	function note(id: string) {
		const raw = over(last?.notes.find((n) => n.id === id) ?? ({ id, tags: [], folder: null } as unknown as RawNote))
		return { raw, row: relate({ notes: [raw], tags: pagesOver('tags', last?.tags ?? []), folders: pagesOver('folders', last?.folders ?? []) }, layout).rows[0] }
	}
	function idsOf(raw: RawNote, key: 'folderLinks' | 'tagLinks'): string[] {
		// Written back, a shortened list would take the rest off the note.
		if (raw[key]?.cut) throw new Error('This note is related to more pages than Notion lists here. Change its folder and tags in Notion.')
		return raw[key]?.ids ?? []
	}
	async function link(id: string, key: 'folderLinks' | 'tagLinks', ids: string[]) {
		const was = mine.get(id)
		mine.set(id, { ...was, [key]: ids, until: Date.now() + MINE })
		try {
			await tables.update(id, { [key]: ids })
		} catch (e) {
			if (was) mine.set(id, was)
			else mine.delete(id)
			throw e
		}
	}
	async function make(where: Where, page: { title: string; type?: string | null; parent?: string | null }) {
		const id = await tables.createPage(where, page)
		pages.set(id, { where, page, made: true, until: Date.now() + MINE })
		return id
	}
	async function change(where: Where, id: string, page: { title?: string; parent?: string | null }) {
		const was = pages.get(id)
		pages.set(id, { where, made: !!was?.made, page: { ...was?.page, ...page }, until: Date.now() + MINE })
		try {
			await tables.updatePage(where, id, page)
		} catch (e) {
			if (was) pages.set(id, was)
			else pages.delete(id)
			throw e
		}
	}

	return {
		watch: (onchange) =>
			tables.watch((s) => {
				if (s.status !== 'ready') return onchange({ status: s.status, error: s.error, rows: [], more: s.more })
				last = s
				onchange({ status: 'ready', more: s.more, ...(related ? relate({ ...s, notes: s.notes.map(over), tags: pagesOver('tags', s.tags), folders: pagesOver('folders', s.folders) }, layout) : { rows: s.notes }) })
			}),
		create: async (title, folder) => {
			if (layout.folders === 'select') return tables.create({ title, folder })
			const ids = folder ? [folder] : []
			const id = await tables.create({ title, ...(folder && { [folderKey]: ids }) })
			mine.set(id, { [folderKey]: ids, until: Date.now() + MINE })
			return id
		},
		rename: (id, title) => tables.update(id, { title }),
		setSettings: (id, settings) => tables.update(id, { settings }),
		open: (id) => tables.open(id),
		move: async (id, folder) => {
			if (layout.folders === 'select') return tables.update(id, { folder })
			const { raw, row } = note(id)
			// The new one first, as a note in several folders is shown in the first.
			await link(id, folderKey, [...(folder ? [folder] : []), ...idsOf(raw, folderKey).filter((x) => x !== row.folder && x !== folder)])
		},
		tag: async (id, tags) => {
			if (layout.tags === 'select') return tables.update(id, { tags })
			const { raw, row } = note(id)
			const had = row.tags.map((t) => t.key!)
			const now = idsOf(raw, 'tagLinks').filter((x) => !had.includes(x) || tags.includes(x))
			await link(id, 'tagLinks', [...now, ...tags.filter((t) => !now.includes(t))])
		},
		...(layout.folders !== 'select' && {
			folderPages: {
				make: (title, parent) => make(at, { title, ...(layout.folders === 'tags' && { type: layout.folderTypes[0] }), ...(layout.parents && parent && { parent }) }),
				change: (id, page) => change(at, id, page),
				archive: (id) => tables.archivePage(at, id),
			},
		}),
		...(layout.tags === 'database' && {
			tagPages: {
				make: (title) => make('tags', { title, ...(layout.tagType && { type: layout.tagType }) }),
				change: (id, page) => change('tags', id, page),
			},
		}),
	}
}
