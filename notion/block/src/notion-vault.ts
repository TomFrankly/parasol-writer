/**
 * A Notes workspace kept in Notion, behind the calls Writer makes to its own vault (page-store.ts).
 * Writer's app runs unchanged over this: the build puts it where `openVault` is (vite.config.ts).
 *
 * - One Notion database holds every note. A folder is an option of its Folder property; what Notion
 *   has no place for (a folder's id, icon and place in the sidebar, views, a cover's framing) is kept
 *   under `writer-notion:` in storage, which settings-sync.ts keeps in the Preferences database.
 * - A note's row in Writer has the page's id, but for one made (or moved to another folder) here,
 *   which keeps the id Writer gave it, in this browser.
 * - What Notion says later than Writer was told goes to Writer as its sync's news does (`onsync`).
 */
import { iconOf } from '@parasolui/ui/icon-value'
import { keyBetween } from '@parasolui/tree'
import { NOTE_FIELDS } from '../../../src/lib/blocks/notes'
import type { DbChange, OpenedDb, PeekedDb, RecordCopy, RowText, StoredPage, TrashedRecord } from '../../../src/lib/blocks/page-store'
import type { SearchOptions, SearchResult } from '../../../src/lib/blocks/search-index'
import { around, queryWords } from '../../../src/lib/workspace/note-search'
import type { Cache } from './cache'
import { fileOf, NoteTexts } from './note-texts'
import type { NoteSettings } from './note-settings'
import type { Bodies, NoteRow, Rows, RowsState } from './types'

type Values = Record<string, unknown>
type Field = { id: string; options?: { id: string; label: string; hue?: string }[]; [key: string]: unknown }
type Picture = { src: string; [key: string]: unknown }
/** A folder's option in Notion: its name (null for the notes that have none), and names it had whose notes may not have followed yet. */
type Option = { name: string | null; was?: string[] }
type Folders = { nodes: StoredPage[]; options: Record<string, Option> }
type Tags = { id: string; label: string; hue?: string }[]
type Trashed = { page: string; row: string; db: string; title: string; at: number; note: NoteRow }

const KEYS = { folders: 'writer-notion:folders', views: 'writer-notion:views', properties: 'writer-notion:properties', tags: 'writer-notion:tags', covers: 'writer-notion:covers', ids: 'writer-notion:ids', trash: 'writer-notion:trash', setting: 'writer-notion:setting:' }
const NO_FOLDER = 'No Folder'
/** How long what was set here stands against an older answer from Notion. */
const MINE = 20_000
/** How many notes' texts are read ahead for the lists and search, and how far apart. */
const AHEAD = 200
const GAP = 500

/** The same id for the same name, on every device. */
export function idFor(name: string): string {
	let hex = ''
	for (let salt = 0; hex.length < 32; salt++) {
		let h = 2166136261 ^ salt
		for (const c of `${salt}:${name}`) h = Math.imul(h ^ c.codePointAt(0)!, 16777619) >>> 0
		h = Math.imul(h ^ (h >>> 15), 2246822507) >>> 0
		hex += h.toString(16).padStart(8, '0')
	}
	return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-8${hex.slice(17, 20)}-${hex.slice(20, 32)}`
}
const bare = (url: string) => url.split('?')[0]
const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null)
/** Notion's options have no commas. */
const optionName = (title: string) => title.replaceAll(',', ' ').replace(/\s+/g, ' ').trim().slice(0, 100)
/** Notion says only the minute a page was made; the seconds come from its id, so the time tells two notes apart. */
const createdOf = (n: NoteRow) => {
	const at = Date.parse(n.created ?? '')
	const id = [...n.id].reduce((h, c) => (Math.imul(h, 31) + c.charCodeAt(0)) >>> 0, 7)
	return new Date((Number.isFinite(at) ? Math.floor(at / 60_000) * 60_000 : 0) + (id % 60_000)).toISOString()
}

export type Connection = { rows: Rows; bodies: Bodies }

export class NotionVault {
	/** The notes as Notion has them, what was set here put over them. */
	#notes = new Map<string, NoteRow>()
	#mine = new Map<string, Map<keyof NoteRow, { value: unknown; until: number }>>()
	/** What Writer was last told of each note, and the folder it was in. */
	#told = new Map<string, { db: string; values: string; edited: string }>()
	#made = new Map<string, number>()
	/** When a note was made, as Writer has it. */
	#created = new Map<string, string>()
	#files = new Map<string, File>()
	#folders!: Folders
	#ids!: Record<string, string>
	#rows = new Map<string, string>()
	#trash!: Trashed[]
	readonly texts: NoteTexts
	#connection: Promise<Connection>
	#stopped = false

	constructor(
		connection: Promise<Connection>,
		private cache: Cache,
		private storage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>,
		private onsync: (keys: string[]) => void,
		tell: (message: string) => void = () => {},
		private settings?: NoteSettings,
	) {
		this.#connection = connection
		// The texts are asked for before Notion has answered: each call waits for it.
		const later = new Proxy({} as Bodies, { get: (_, op: keyof Bodies) => async (...args: unknown[]) => ((await connection).bodies[op] as (...a: unknown[]) => unknown)(...args) })
		this.texts = new NoteTexts(later, cache, (page) => this.#textChanged(page), (src) => this.#files.get(src.replace(/^attachment:/, '')) ?? null, tell)
	}

	#read<T>(key: string, none: T): T {
		try {
			return (JSON.parse(this.storage.getItem(key) ?? 'null') as T | null) ?? none
		} catch {
			return none
		}
	}
	#keep(key: string, value: unknown) {
		try {
			this.storage.setItem(key, JSON.stringify(value))
		} catch {
			// No room, or none allowed: it lasts until the window closes.
		}
	}

	/** Reads what the last visit kept, or waits for Notion the first time; then follows Notion. */
	async open(): Promise<void> {
		this.#ids = this.#read(KEYS.ids, {})
		for (const [row, page] of Object.entries(this.#ids)) this.#rows.set(page, row)
		this.#trash = this.#read(KEYS.trash, [])
		const [kept] = await Promise.all([this.cache.state<NoteRow[]>('notes'), this.texts.start()])
		this.#folders = this.#read(KEYS.folders, { nodes: [], options: {} })
		if (kept) this.#take(kept)
		const first = new Promise<void>((done, fail) => {
			void this.#connection.then(({ rows }) => {
				rows.watch((s) => {
					if (this.#stopped || s.status === 'loading') return
					if (s.status === 'error') return fail(new Error(s.error ?? 'The notes couldn’t be read from Notion.'))
					this.#take(s.rows, s)
					this.cache.keepState('notes', s.rows)
					done()
				})
			}, fail)
		})
		if (kept) first.catch((e) => console.error('Notion couldn’t be reached', e))
		else await first
		void first.then(() => this.#readAhead(), () => {})
	}
	stop() {
		this.#stopped = true
	}

	// ── Folders ──

	#folderKeep() {
		this.#keep(KEYS.folders, this.#folders)
	}
	/** The folder for a note's option; one Writer hasn't seen is made. */
	#folderOf(option: string | null, made?: string[]): string {
		const all = Object.entries(this.#folders.options)
		const have = all.find(([, o]) => o.name === option) ?? (option === null ? undefined : all.find(([, o]) => o.was?.includes(option)))
		if (have) return have[0]
		const id = idFor(`folder:${option ?? ''}`)
		this.#addNode({ id, kind: 'database', title: option ?? NO_FOLDER, folder: true } as Partial<StoredPage>)
		this.#folders.options[id] = { name: option }
		made?.push(id)
		return id
	}
	#addNode(node: Partial<StoredPage>) {
		const last = this.#folders.nodes.filter((n) => n.parent === null).map((n) => n.order).sort().at(-1) ?? null
		this.#folders.nodes = [...this.#folders.nodes.filter((n) => n.id !== node.id), { parent: null, order: keyBetween(last, null), ...node } as StoredPage]
	}
	#nodes(): StoredPage[] {
		const all = idFor('all-notes')
		if (!this.#folders.nodes.some((n) => n.kind === 'all-notes')) {
			this.#addNode({ id: all, kind: 'all-notes', title: 'All Notes', icon: 'lucide:files' } as Partial<StoredPage>)
			this.#folderKeep()
		}
		if (!this.#folders.nodes.some((n) => n.kind === 'database' && !n.trashed)) {
			this.#folderOf('Notes')
			this.#folderKeep()
		}
		return this.#folders.nodes
	}
	/** The folder ids and names that are different after another device changed them. */
	refresh(key: string) {
		if (key === KEYS.folders) {
			const was = this.#folders
			this.#folders = this.#read(KEYS.folders, { nodes: [], options: {} })
			this.#nodes()
			const ids = new Set([...was.nodes, ...this.#folders.nodes].map((n) => n.id))
			this.onsync([...ids].filter((id) => !same(was.nodes.find((n) => n.id === id), this.#folders.nodes.find((n) => n.id === id))).map((id) => `page:${id}`))
			this.#take([...this.#notes.values()])
		} else if (key === KEYS.views) this.onsync(Object.keys(this.#read<Record<string, unknown>>(KEYS.views, {})).map((db) => `kept:views:${db}`))
		else if (key === KEYS.properties || key === KEYS.tags) this.#fieldsChanged()
		else if (key === KEYS.covers) this.#take([...this.#notes.values()])
	}
	#dbs = () => Object.keys(this.#folders.options)
	#fieldsChanged = () => this.onsync(this.#dbs().map((db) => `db:${db}`))

	async #put(pages: StoredPage[]) {
		const renamed: string[] = []
		for (const p of pages) {
			const { created: _c, modified: _m, ...node } = p
			this.#folders.nodes = [...this.#folders.nodes.filter((n) => n.id !== p.id), node as StoredPage]
			if (p.kind !== 'database') continue
			const o = this.#folders.options[p.id]
			// The folder for notes with none stays that until it's given a name.
			if (o?.name === null && p.title === NO_FOLDER) continue
			const taken = new Set(Object.entries(this.#folders.options).flatMap(([id, x]) => (id !== p.id && x.name ? [x.name.toLowerCase()] : [])))
			const wish = optionName(p.title) || 'Untitled Folder'
			let name = wish
			for (let n = 2; taken.has(name.toLowerCase()); n++) name = `${wish} ${n}`
			if (o?.name === name) continue
			// An earlier name another folder had is this one's now.
			for (const x of Object.values(this.#folders.options)) if (x.was) x.was = x.was.filter((w) => w !== name)
			const ofIt = [...this.#notes.values()].some((n) => this.#folderOf(n.folder) === p.id)
			this.#folders.options[p.id] = { name, ...(ofIt && o?.name && { was: [...new Set([...(o.was ?? []), o.name])] }) }
			if (ofIt) renamed.push(p.id)
			if (o?.name === null && ofIt) this.#folders.options[p.id].was = []
			if (o?.name === null) for (const n of this.#notes.values()) if (n.folder === null) this.#set(n.id, 'folder', name)
		}
		this.#folderKeep()
		for (const db of renamed) await this.#follow(db)
	}
	/** Notes still under a name their folder had get the one it has. */
	async #follow(db: string) {
		const { rows } = await this.#connection
		for (const n of [...this.#notes.values()]) {
			const now = this.#folders.options[db]?.name
			const said = this.#mine.get(n.id)?.get('folder')
			if (!now || this.#folderOf(n.folder) !== db || (n.folder === now && !said)) continue
			this.#set(n.id, 'folder', now)
			await rows.move(n.id, now)
		}
	}
	/** A folder deleted for good: its notes go to Notion's trash. */
	async #dropFolders(ids: string[]) {
		const { bodies } = await this.#connection
		for (const id of ids) {
			const notes = [...this.#notes.values()].filter((n) => this.#folderOf(n.folder) === id)
			for (const n of notes) {
				await bodies.trash(n.id, true)
				this.#notes.delete(n.id)
				this.#told.delete(n.id)
			}
			this.#folders.nodes = this.#folders.nodes.filter((n) => n.id !== id)
			delete this.#folders.options[id]
		}
		this.#folderKeep()
	}

	// ── Notes ──

	#row = (page: string): string => this.#rows.get(page) ?? page
	#page(row: string): string | undefined {
		return this.#ids[row] ?? (this.#notes.has(row) && this.#row(row) === row ? row : undefined)
	}
	/** Writer's id for a page, when it isn't the page's own. */
	#name(page: string, row: string) {
		const was = this.#rows.get(page)
		if (was) delete this.#ids[was]
		if (row === page) this.#rows.delete(page)
		else {
			this.#rows.set(page, row)
			this.#ids[row] = page
		}
		this.#keep(KEYS.ids, this.#ids)
	}
	/** Sets a note's property here at once; an older answer from Notion doesn't put it back. */
	#set<K extends keyof NoteRow>(page: string, key: K, value: NoteRow[K]) {
		const n = this.#notes.get(page)
		if (n) this.#notes.set(page, { ...n, [key]: value })
		const mine = this.#mine.get(page) ?? new Map()
		mine.set(key, { value, until: Date.now() + MINE })
		this.#mine.set(page, mine)
	}

	#tags = (): Tags => this.#read<Tags>(KEYS.tags, [])
	#tagId = (label: string, tags: Tags) => tags.find((t) => t.label === label)?.id ?? label
	#values(n: NoteRow, tags = this.#tags(), covers = this.#read<Record<string, Picture>>(KEYS.covers, {})): Values {
		const framed = covers[n.id]
		return {
			name: n.title,
			tags: n.tags.map((t) => this.#tagId(t.label, tags)),
			created: this.#created.get(n.id) ?? createdOf(n),
			edited: n.edited ?? createdOf(n),
			...(n.icon && { icon: n.icon }),
			...(n.cover && { cover: framed && bare(framed.src) === bare(n.cover) ? { ...framed, src: n.cover } : { src: n.cover } }),
		}
	}
	/** What a note's values are compared by: not when it was edited, and a signed address without its signature. */
	#key(values: Values): string {
		const { edited: _e, created: _c, icon, cover, ...rest } = values
		const i = iconOf(icon)
		const c = cover as Picture | undefined
		return JSON.stringify({ name: rest.name ?? '', tags: rest.tags ?? [], icon: i?.type === 'picture' ? bare(i.src) : i, cover: c ? { src: bare(c.src), focus: c.focus, zoom: c.zoom } : null })
	}
	#tell(n: NoteRow) {
		const values = this.#values(n)
		this.#told.set(n.id, { db: this.#folderOf(n.folder), values: this.#key(values), edited: String(values.edited) })
	}

	/** Takes in the rows as Notion has them, and tells Writer what's different from what it has. */
	#take(rows: NoteRow[], from?: RowsState) {
		const now = Date.now()
		const keys = new Set<string>()
		const madeFolders: string[] = []
		const next = new Map<string, NoteRow>()
		const binned = new Map(this.#trash.map((t) => [t.page, t]))
		for (const said of rows) {
			const t = binned.get(said.id)
			if (t) {
				if (now - t.at < MINE) continue
				// Put back in Notion.
				this.#trash = this.#trash.filter((x) => x !== t)
				this.#keep(KEYS.trash, this.#trash)
			}
			let n = said
			for (const [key, m] of this.#mine.get(said.id) ?? []) {
				const there = key === 'cover' && said.cover && m.value ? bare(said.cover) === bare(String(m.value)) : key === 'tags' ? same(said.tags.map((x) => x.label), (m.value as NoteRow['tags']).map((x) => x.label)) : same(said[key], m.value)
				if (there || (now > m.until && from)) this.#mine.get(said.id)!.delete(key)
				else n = { ...n, [key]: m.value }
			}
			next.set(n.id, n)
		}
		// Made here a moment ago, and not in Notion's answer yet.
		for (const [page, at] of this.#made) {
			if (next.has(page) || now - at > MINE) {
				if (from) this.#made.delete(page)
			} else if (this.#notes.has(page)) next.set(page, this.#notes.get(page)!)
		}
		const before = this.#notes
		this.#notes = next

		const tags = this.#tags()
		const fresh = [...new Map([...next.values()].flatMap((n) => n.tags).map((t) => [t.label, t])).values()].filter((t) => !tags.some((x) => x.label === t.label))
		if (fresh.length) {
			this.#keep(KEYS.tags, [...tags, ...fresh.map((t) => ({ id: t.label, label: t.label, hue: t.hue }))])
			this.#dbs().forEach((db) => keys.add(`db:${db}`))
		}
		const covers = this.#read<Record<string, Picture>>(KEYS.covers, {})
		for (const n of next.values()) {
			const db = this.#folderOf(n.folder, madeFolders)
			const row = this.#row(n.id)
			// An uploaded cover's address is known only now.
			if (n.cover && covers[n.id]?.src === 'upload' && !this.#mine.get(n.id)?.has('cover')) {
				covers[n.id] = { ...covers[n.id], src: bare(n.cover) }
				this.#keep(KEYS.covers, covers)
			}
			this.settings?.at(n.id, `${db}/${row}`)
			// (What the last visit kept may be older than what this browser last sent.)
			if (from) this.settings?.take(n.id, n.settings)
			const values = this.#values(n, undefined, covers)
			const told = this.#told.get(n.id)
			const late = told && Math.abs(Date.parse(String(values.edited)) - Date.parse(told.edited)) > 90_000
			if (told && told.db !== db) keys.add(`rec:${told.db}/${row}`)
			if (!told || told.db !== db || told.values !== this.#key(values) || late) keys.add(`rec:${db}/${row}`)
			this.#told.set(n.id, { db, values: this.#key(values), edited: told && !late ? told.edited : String(values.edited) })
			const was = before.get(n.id)
			if (from && n.edited !== (this.texts.heads.get(n.id)?.edited ?? was?.edited) && this.texts.known(n.id)) this.#checkSoon(n.id, n.edited)
		}
		for (const [page, t] of this.#told)
			if (!next.has(page)) {
				keys.add(`rec:${t.db}/${this.#row(page)}`)
				this.#told.delete(page)
			}
		if (madeFolders.length) {
			this.#folderKeep()
			// Its page first: Writer opens a folder only once it's in the tree.
			this.onsync(madeFolders.map((id) => `page:${id}`))
		}
		if (keys.size) this.onsync([...keys])
	}

	/** Its text may have changed in Notion: read again once nothing here has touched it for a moment. */
	#soon = new Map<string, ReturnType<typeof setTimeout>>()
	#checkSoon(page: string, edited: string | null) {
		clearTimeout(this.#soon.get(page))
		this.#soon.set(
			page,
			setTimeout(() => {
				this.#soon.delete(page)
				if (this.texts.saving(page)) this.#checkSoon(page, edited)
				else void this.texts.check(page, edited)
			}, 2500),
		)
	}
	#textChanged(page: string) {
		const n = this.#notes.get(page)
		if (n) this.onsync([`text:${this.#folderOf(n.folder)}/${this.#row(page)}`])
	}
	/** The newest notes' texts are read one after the other, for the lists' previews and for search. */
	async #readAhead() {
		const want = [...this.#notes.values()].sort((a, b) => (b.edited ?? '').localeCompare(a.edited ?? '')).slice(0, AHEAD)
		for (const n of want) {
			if (this.#stopped) return
			const head = this.texts.heads.get(n.id)
			if (this.texts.known(n.id) || (head && head.edited === n.edited)) continue
			await this.texts.check(n.id, n.edited)
			await new Promise((r) => setTimeout(r, GAP))
		}
	}

	#opening = (page: string): unknown => this.texts.heads.get(page)?.opening ?? { type: 'doc', content: [] }
	#fields(db: string): Field[] {
		const kept = this.#read<Record<string, Field[]>>(KEYS.properties, {})[db] ?? []
		const own = NOTE_FIELDS() as unknown as Field[]
		const at = (f: Field) => kept.findIndex((k) => k.id === f.id)
		const all = own.map((f) => ({ ...f, ...kept.find((k) => k.id === f.id), ...(f.id === 'tags' && { options: this.#tags() }) }) as Field)
		return kept.length ? all.sort((a, b) => (at(a) + 1 || 99) - (at(b) + 1 || 99)) : all
	}
	#in = (db: string): NoteRow[] => [...this.#notes.values()].filter((n) => this.#folderOf(n.folder) === db).sort((a, b) => (a.created ?? '').localeCompare(b.created ?? '') || a.id.localeCompare(b.id))

	#openDb(db: string): OpenedDb | null {
		if (!this.#folders.options[db]) return null
		const notes = this.#in(db)
		notes.forEach((n) => this.#tell(n))
		return { v: 1, fields: this.#fields(db), rows: notes.map((n) => ({ id: this.#row(n.id), values: this.#values(n) })), openings: Object.fromEntries(notes.map((n) => [this.#row(n.id), this.#opening(n.id)])) }
	}
	async #peek(db: string, ids: string[], texts: string[]): Promise<PeekedDb | null> {
		if (!this.#folders.options[db]) return null
		const docs = await this.#texts(db, texts)
		const rows: PeekedDb['rows'] = {}
		for (const id of ids) {
			const page = this.#page(id)
			const n = page && this.#notes.get(page)
			if (!n || this.#folderOf(n.folder) !== db) continue
			const t = docs[id]
			rows[id] = { values: this.#values(n), trashed: false, opening: this.#opening(n.id), rev: t?.rev ?? this.texts.rev(n.id), size: t?.size ?? 0, ...(t && { doc: t.doc }) }
		}
		return { fields: this.#fields(db), order: this.#in(db).map((n) => this.#row(n.id)), rows }
	}
	async #texts(_db: string, ids: string[], most = Infinity): Promise<Record<string, RowText>> {
		const out: Record<string, RowText> = {}
		const line = [...ids]
		const next = async () => {
			for (let id = line.shift(); id !== undefined; id = line.shift()) {
				const page = this.#page(id)
				if (!page) continue
				const t = await this.texts.read(page)
				if (t.size <= most) out[id] = t
			}
		}
		await Promise.all([next(), next(), next()])
		return out
	}

	async #change(db: string, c: DbChange): Promise<Record<string, { rev: number; size: number }>> {
		const out: Record<string, { rev: number; size: number }> = {}
		const { rows, bodies } = await this.#connection
		const labels = new Map(this.#tags().map((t) => [t.id, t.label]))
		if (c.fields) await this.#changeFields(db, c.fields as Field[], labels)
		const failed: unknown[] = []
		for (const row of c.rows ?? []) {
			try {
				await this.#changeRow(db, row, labels, rows, bodies, out)
			} catch (e) {
				failed.push(e)
			}
		}
		for (const id of c.removed ?? []) {
			const page = this.#page(id)
			const n = page && this.#notes.get(page)
			// One that moved to another folder is that folder's now.
			if (n && this.#folderOf(n.folder) === db) await this.#bin(n, bodies)
		}
		// Writer sends all of it again; what did go through is then the same as here.
		if (failed.length) throw failed[0]
		return out
	}
	async #changeRow(db: string, row: NonNullable<DbChange['rows']>[number], labels: Map<string, string>, rows: Rows, bodies: Bodies, out: Record<string, { rev: number; size: number }>) {
		const v = row.values
		const title = String(v.name ?? '')
		const option = this.#folders.options[db]?.name ?? null
		let page = this.#page(row.id)
		if (!page) {
			// A note moved to this folder comes as a new row that was made when the old one was.
			const moved = [...this.#notes.values()].find((n) => v.created && (this.#created.get(n.id) ?? createdOf(n)) === v.created)
			if (moved) this.#name((page = moved.id), row.id)
		}
		if (!page) {
			page = await rows.create(title, option)
			const made: NoteRow = { id: page, title, folder: option, tags: [], icon: null, cover: null, created: new Date().toISOString(), edited: new Date().toISOString() }
			this.#made.set(page, Date.now())
			this.#name(page, row.id)
			this.#notes.set(page, made)
			this.texts.made(page)
			out[row.id] = { rev: this.texts.rev(page), size: 0 }
		}
		if (v.created) this.#created.set(page, String(v.created))
		const n = () => this.#notes.get(page!)!
		if (n().folder !== option && this.#folderOf(n().folder) !== db) {
			this.#set(page, 'folder', option)
			await rows.move(page, option)
		}
		this.settings?.at(page, `${db}/${row.id}`)
		if (title !== n().title) {
			await rows.rename(page, title)
			this.#set(page, 'title', title)
		}
		const tags = (Array.isArray(v.tags) ? v.tags : []).map((id) => labels.get(String(id)) ?? String(id))
		if (!same([...tags].sort(), n().tags.map((t) => t.label).sort())) {
			await rows.tag(page, tags)
			const hues = this.#tags()
			this.#set(page, 'tags', tags.map((label) => ({ label, hue: hues.find((t) => t.label === label)?.hue ?? 'gray' })))
		}
		const icon = iconOf(v.icon)
		if (!same(icon, n().icon) && !(icon?.type === 'picture' && n().icon?.type === 'picture' && bare(icon.src) === bare((n().icon as { src: string }).src))) {
			const file = icon?.type === 'picture' ? fileOf(icon.src, 'icon') : null
			await bodies.setIcon(page, file ?? icon)
			this.#set(page, 'icon', icon)
			// Notion's address for it comes with its next answer.
			if (file) this.#mine.get(page)?.delete('icon')
		}
		await this.#changeCover(page, (v.cover as Picture | undefined) ?? null, n(), bodies)
		if (row.body !== undefined) out[row.id] = await this.texts.save(page, row.body, row.base)
		// Changed meanwhile by an answer from Notion: what Writer has is what it sent.
		const has = this.#notes.get(page)
		if (has) this.#told.set(page, { db, values: this.#key(v), edited: String(v.edited ?? has.edited) })
	}
	async #changeCover(page: string, cover: Picture | null, n: NoteRow, bodies: Bodies) {
		const covers = this.#read<Record<string, Picture>>(KEYS.covers, {})
		const had = covers[page]
		if (cover ? !n.cover || bare(cover.src) !== bare(n.cover) : n.cover) {
			const file = cover ? fileOf(cover.src, 'cover') : null
			await bodies.setCover(page, file ?? cover?.src ?? null)
			this.#set(page, 'cover', cover?.src ?? null)
			if (file) this.#mine.get(page)?.delete('cover')
			if (cover) covers[page] = file ? { ...cover, src: 'upload', thumb: undefined, srcset: undefined } : cover
			else delete covers[page]
		} else if (cover) {
			const { src: _s, ...rest } = cover
			if (Object.keys(rest).length) covers[page] = { ...cover, src: bare(cover.src) === cover.src ? cover.src : bare(cover.src) }
			else delete covers[page]
		}
		if (!same(had, covers[page])) this.#keep(KEYS.covers, covers)
	}
	/** A folder's properties changed: how they're shown is kept, and a tag added or renamed is every folder's. */
	async #changeFields(db: string, fields: Field[], labels: Map<string, string>) {
		const all = this.#read<Record<string, Field[]>>(KEYS.properties, {})
		const kept = fields.map(({ options: _o, ...f }) => f as Field)
		if (!same(all[db], kept)) this.#keep(KEYS.properties, { ...all, [db]: kept })
		const options = fields.find((f) => f.id === 'tags')?.options
		if (!options) return
		const tags = this.#tags()
		const renamed: [string, string][] = []
		const next = [...options.map((o) => ({ id: o.id, label: optionName(o.label), ...(o.hue && { hue: o.hue }) }))]
		for (const o of next) {
			labels.set(o.id, o.label)
			const was = tags.find((t) => t.id === o.id)
			if (was && was.label !== o.label) renamed.push([was.label, o.label])
		}
		// One this folder no longer has stays while another folder's notes have it.
		const used = new Set([...this.#notes.values()].flatMap((n) => (this.#folderOf(n.folder) === db ? [] : n.tags.map((t) => t.label))))
		for (const t of tags) if (!next.some((o) => o.id === t.id) && used.has(t.label)) next.push(t as (typeof next)[number])
		if (same(tags, next)) return
		this.#keep(KEYS.tags, next)
		setTimeout(() => this.onsync(this.#dbs().filter((x) => x !== db).map((x) => `db:${x}`)))
		if (!renamed.length) return
		const { rows } = await this.#connection
		for (const n of [...this.#notes.values()]) {
			const to = n.tags.map((t) => ({ ...t, label: renamed.find(([from]) => from === t.label)?.[1] ?? t.label }))
			if (same(to, n.tags)) continue
			this.#set(n.id, 'tags', to)
			await rows.tag(n.id, to.map((t) => t.label))
		}
	}

	// ── Trash: Notion's own, with a list here of what went to it from this browser ──

	async #bin(n: NoteRow, bodies: Bodies) {
		await bodies.trash(n.id, true)
		this.#notes.delete(n.id)
		this.#told.delete(n.id)
		this.#trash = [{ page: n.id, row: this.#row(n.id), db: this.#folderOf(n.folder), title: n.title, at: Date.now(), note: n }, ...this.#trash.filter((t) => t.page !== n.id)].slice(0, 200)
		this.#keep(KEYS.trash, this.#trash)
	}
	async #trashRecords(db: string, rows: RecordCopy[]) {
		const { bodies } = await this.#connection
		for (const r of rows) {
			// Its last words may not be saved, or it may be so new that Notion hasn't got it.
			if (r.body !== undefined || !this.#page(r.id)) await this.#change(db, { rows: [{ id: r.id, values: r.values, ...(r.body && { body: r.body }) }] }).catch((e) => console.error('The last change to a note couldn’t be saved before it was moved to the Trash', e))
			const n = this.#notes.get(this.#page(r.id) ?? '')
			if (n) await this.#bin(n, bodies)
		}
	}
	async #restoreRecords(db: string, ids: string[]): Promise<RecordCopy[]> {
		const { bodies } = await this.#connection
		const out: RecordCopy[] = []
		for (const id of ids) {
			const t = this.#trash.find((x) => x.db === db && x.row === id)
			if (!t) continue
			await bodies.trash(t.page, false)
			this.#trash = this.#trash.filter((x) => x !== t)
			this.#keep(KEYS.trash, this.#trash)
			this.#notes.set(t.page, t.note)
			this.#made.set(t.page, Date.now())
			this.#tell(t.note)
			out.push({ id, values: this.#values(t.note), body: (await this.texts.read(t.page)).doc })
		}
		return out
	}
	#purge(db: string, ids: string[]) {
		for (const t of this.#trash) if (t.db === db && ids.includes(t.row)) this.texts.forget(t.page)
		this.#trash = this.#trash.filter((t) => t.db !== db || !ids.includes(t.row))
		this.#keep(KEYS.trash, this.#trash)
	}

	// ── Search: titles, tags, and the texts read so far ──

	#search(query: string, { limit = 50, db, tag, pages }: SearchOptions = {}): SearchResult {
		const words = queryWords(query)
		if (!words.length || pages) return { hits: [], total: 0 }
		const trashed = new Set(this.#folders.nodes.filter((n) => n.trashed).map((n) => n.id))
		const found = [...this.#notes.values()].flatMap((n) => {
			const at = this.#folderOf(n.folder)
			if ((db && at !== db) || trashed.has(at) || (tag && !n.tags.some((t) => t.label.toLowerCase() === tag.toLowerCase()))) return []
			const text = this.texts.heads.get(n.id)?.words ?? ''
			const [title, low, tags] = [n.title.toLowerCase(), text.toLowerCase(), n.tags.map((t) => t.label.toLowerCase()).join(' ')]
			if (!words.every((w) => title.includes(w) || low.includes(w) || tags.includes(w))) return []
			const inText = low.indexOf(words.find((w) => low.includes(w)) ?? '\0')
			return [{ rank: words.filter((w) => title.includes(w)).length, id: `${at}/${this.#row(n.id)}`, title: n.title, snippet: around(text.replace(/\s/g, ' '), Math.max(0, inText)), modified: Date.parse(n.edited ?? '') || 0 }]
		})
		found.sort((a, b) => b.rank - a.rank || b.modified - a.modified)
		return { hits: found.slice(0, limit).map(({ rank: _r, ...h }) => h), total: found.length }
	}

	#kept(key: string): unknown {
		if (key.startsWith('views:')) return this.#read<Record<string, unknown>>(KEYS.views, {})[key.slice(6)] ?? null
		return null
	}
	async #keepKey(key: string, value: unknown) {
		if (key.startsWith('views:')) {
			const { [key.slice(6)]: _was, ...rest } = this.#read<Record<string, unknown>>(KEYS.views, {})
			this.#keep(KEYS.views, value ? { ...rest, [key.slice(6)]: value } : rest)
		} else if (key.startsWith('db:') && value === null) await this.#dropFolders([key.slice(3)])
	}

	#ops: Record<string, (...args: never[]) => unknown> = {
		shape: () => 'notes',
		pages: () => this.#nodes(),
		put: (pages: StoredPage[]) => this.#put(pages),
		drop: (ids: string[]) => this.#dropFolders(ids),
		openDb: (db: string) => this.#openDb(db),
		peek: (db: string, ids: string[], texts: string[]) => this.#peek(db, ids, texts),
		texts: (db: string, ids: string[], most?: number) => this.#texts(db, ids, most),
		change: (db: string, c: DbChange) => this.#change(db, c),
		kept: (key: string) => this.#kept(key),
		keep: (key: string, value: unknown) => this.#keepKey(key, value),
		recordCounts: () => Object.fromEntries(this.#dbs().map((db) => [db, this.#in(db).length])),
		trashRecords: (db: string, rows: RecordCopy[]) => this.#trashRecords(db, rows),
		restoreRecords: (db: string, ids: string[]) => this.#restoreRecords(db, ids),
		purgeRecords: (db: string, ids: string[]) => this.#purge(db, ids),
		trashedRecords: (): TrashedRecord[] => this.#trash.map((t) => ({ db: t.db, id: t.row, title: t.title, trashed: t.at })),
		search: (query: string, options?: SearchOptions) => this.#search(query, options),
		catchUp: () => false,
		oldNotes: () => [],
		setting: (key: string) => this.storage.getItem(KEYS.setting + key) ?? undefined,
		setSetting: (key: string, json: string) => this.storage.setItem(KEYS.setting + key, json),
		putFile: (id: string, name: string, type: string, data: Uint8Array) => void this.#files.set(id, new File([data as BlobPart], name, { type })),
		file: async (id: string) => {
			const f = this.#files.get(id)
			return f ? { name: f.name, type: f.type, data: new Uint8Array(await f.arrayBuffer()) } : null
		},
		dropFile: (id: string) => void this.#files.delete(id),
		// Notion keeps a page's history itself.
		versions: () => [],
		version: () => null,
		saveVersion: (_page: string, at: number) => at,
		nameVersion: () => {},
		dropVersion: () => {},
		moveVersions: () => {},
	}
	/** Changes go one after the other, as they were made: a note leaves a folder after it's in the next one. */
	#writing: Promise<unknown> = Promise.resolve()
	/** One of the vault's calls. What goes in and out is a copy, as it is through Writer's worker. */
	async call<T>(op: string, ...args: unknown[]): Promise<T> {
		const run = this.#ops[op] as ((...a: unknown[]) => unknown) | undefined
		if (!run) throw new Error(`A workspace in Notion can’t do this (${op}).`)
		const given = args.map((a) => structuredClone(a))
		if (!/^(put|drop|change|keep|trashRecords|restoreRecords)$/.test(op)) return structuredClone(await run(...given)) as T
		const done = this.#writing.then(() => run(...given))
		this.#writing = done.catch(() => {})
		return structuredClone(await done) as T
	}
	answers = (op: string): boolean => op in this.#ops
	/** The page a note is in Notion. */
	pageOf = (row: string): string | undefined => this.#page(row)
}
