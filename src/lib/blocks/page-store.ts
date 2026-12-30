/**
 * A Block Tree vault's storage: one SQLite database holding a tree of pages, as Notion's. It runs
 * synchronously on an open database, as the Notes vault's store does (sqlite-store.ts): in the
 * browser in the vault's worker (sqlite-worker.ts), in tests in Node.
 *
 * - `pages`: one row per page: where it sits in the tree (parent, a fractional `ord` key), its
 *   title, whether it's in the trash, and the rest of its tree node (icon, cover) as JSON.
 * - A page's text is the editor's document, as JSON (`doc`), with an id on every block
 *   (the kit's block-ids). Sub-pages are page blocks in it that name another page.
 * - `blocks`: every block of every page, by its id, with its plain text: what search indexes
 *   (search-index.ts) and shows, and for links to a block and backlinks later. A page's rows are rewritten each time it's saved.
 *
 * - `versions`: earlier copies of a page's text (Page History), each with when it was taken. One
 *   taken on purpose (a snapshot) has a name ("" for none) and is kept until deleted; the rest are
 *   kept to a limit.
 *
 * - `records`: a database's rows, one record each: its property values as JSON, its page's text
 *   (the editor's JSON, as a page's), where it sits in the database, and when it was made and last
 *   changed. A Notes workspace's notes are these: a folder there is a database, a note a record.
 *   A record moved to the Trash stays here with when (`trashed`): it isn't one of the database's
 *   rows, isn't searched or counted, and comes back whole (Restore) until it's deleted for good.
 *   The database's own properties are kept under `db:<id>` (`kept`). A record's blocks are in
 *   `blocks` too, under `<database id>/<record id>`, so search finds notes as it finds pages.
 *
 * The vault has an id of its own (`meta`), for sync later, and says which shape of workspace it
 * holds (`shape`: a tree of pages, or notes in folders).
 */
import type { Database } from '@sqlite.org/sqlite-wasm'
import { ownText } from '@parasolui/editor/preview-json'
import { openingOf } from './opening'
import { SearchIndex, type SearchOptions, type SearchResult } from './search-index'

/** The schema's version, kept in `meta`. */
export const PAGES_SCHEMA = 3
/** What `blocks` was last filled by (blocksOf), kept in `meta`. */
const BLOCKS = '2'
/** What a workspace on this store looks like: a tree of pages (Block Tree), or folders of notes (Notes). */
export type VaultShape = 'tree' | 'notes'
/** A database whole (`keep`, a backup): its properties, its rows, and each row's page. */
type SavedDb = { v?: number; fields?: unknown[]; rows: { id: string; values: Record<string, unknown> }[]; bodies?: Record<string, unknown> }
type FieldLike = { id: string; auto?: string; primary?: boolean }
/** A database as it's opened: its properties, its rows, and the opening of each row's text (a row with none has no text). The texts themselves are read one at a time (`texts`). */
export type PeekedDb = { fields: unknown[]; order: string[]; rows: Record<string, { values: Record<string, unknown>; trashed: boolean; opening: unknown; rev: number; size: number; doc?: unknown }> }
export type OpenedDb = { v?: number; fields?: unknown[]; rows: { id: string; values: Record<string, unknown> }[]; openings: Record<string, unknown> }
/** A row's text as it's read: `rev` goes up each time it's saved. */
export type RowText = { doc: unknown; rev: number; size: number }
/**
 * What changed in a database: only this is written. A row left out is as it was; one is deleted only
 * when `removed` names it. A row's `body` left out leaves its text as it is (null takes it away);
 * `base` is the text's `rev` it was changed from.
 */
export type DbChange = { v?: number; fields?: unknown[]; rows?: { id: string; values: Record<string, unknown>; body?: unknown; base?: number }[]; order?: string[]; removed?: string[] }
/** A database's row as it goes to the Trash and comes back: its values and its page's text (left out: the text it has in the vault). */
export type RecordCopy = { id: string; values: Record<string, unknown>; body?: unknown }
/** A row in the Trash, for the Trash's list. */
export type TrashedRecord = { db: string; id: string; title: string; trashed: number }

/** A page in the tree, as the app's tree (@parasolui/tree) has it: what's stored besides its text. */
export type StoredPage = {
	id: string
	parent: string | null
	order: string
	kind: string
	title: string
	trashed?: number
	[key: string]: unknown
}

/** One block of a page, for the `blocks` table. */
/** A file kept in the vault (`files`). */
export type StoredFile = { name: string; type: string; data: Uint8Array }

export type BlockRow = { id: string; type: string; text: string }

/** An earlier copy of a page's text. `label` is set (maybe to "") for a snapshot. */
export type PageVersion = { at: number; title: string; label?: string }
/** A page keeps this many versions that aren't snapshots, none older than this many days. */
export const VERSION_LIMIT = 100
export const VERSION_DAYS = 60

const COLUMNS = new Set(['id', 'parent', 'order', 'kind', 'title', 'trashed', 'created', 'modified'])

export class PageStore {
	/** Full-text search, over everything below. */
	readonly index: SearchIndex

	constructor(
		readonly db: Database,
		private now: () => number = Date.now,
	) {
		this.db.exec(`
			CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
			CREATE TABLE IF NOT EXISTS pages (
				id TEXT PRIMARY KEY,
				parent TEXT,
				ord TEXT NOT NULL,
				kind TEXT NOT NULL,
				title TEXT NOT NULL DEFAULT '',
				trashed INTEGER,
				extra TEXT NOT NULL DEFAULT '{}',
				doc TEXT,
				created INTEGER NOT NULL,
				modified INTEGER NOT NULL
			);
			CREATE INDEX IF NOT EXISTS pages_parent ON pages (parent);
			CREATE TABLE IF NOT EXISTS blocks (
				id TEXT NOT NULL,
				page TEXT NOT NULL,
				pos INTEGER NOT NULL,
				type TEXT NOT NULL,
				text TEXT NOT NULL,
				PRIMARY KEY (page, pos)
			);
			CREATE INDEX IF NOT EXISTS blocks_id ON blocks (id);
			CREATE TABLE IF NOT EXISTS kept (key TEXT PRIMARY KEY, value TEXT NOT NULL);
			CREATE TABLE IF NOT EXISTS records (
				db TEXT NOT NULL,
				id TEXT NOT NULL,
				pos INTEGER NOT NULL,
				vals TEXT NOT NULL,
				doc TEXT,
				created INTEGER NOT NULL,
				modified INTEGER NOT NULL,
				PRIMARY KEY (db, id)
			);
			CREATE TABLE IF NOT EXISTS openings (
				db TEXT NOT NULL,
				id TEXT NOT NULL,
				doc TEXT NOT NULL,
				rev INTEGER NOT NULL,
				size INTEGER NOT NULL,
				PRIMARY KEY (db, id)
			);
			CREATE TABLE IF NOT EXISTS versions (
				page TEXT NOT NULL,
				at INTEGER NOT NULL,
				title TEXT NOT NULL DEFAULT '',
				label TEXT,
				doc TEXT NOT NULL,
				PRIMARY KEY (page, at)
			);
			CREATE TABLE IF NOT EXISTS files (
				id TEXT PRIMARY KEY,
				name TEXT NOT NULL,
				type TEXT NOT NULL,
				data BLOB NOT NULL,
				size INTEGER NOT NULL,
				created INTEGER NOT NULL
			);
		`)
		// A vault made before records had a Trash.
		if (!(this.db.selectValues("SELECT name FROM pragma_table_info('records')") as string[]).includes('trashed')) this.db.exec('ALTER TABLE records ADD COLUMN trashed INTEGER')
		// What a list needs of a record comes after its text, and reading past a long text reads all of it: the index has those instead.
		this.db.exec('CREATE INDEX IF NOT EXISTS records_list ON records (db, trashed, pos, id, created, modified)')
		if (!this.meta('vault')) {
			this.setMeta('vault', crypto.randomUUID())
			this.setMeta('created', String(this.now()))
		}
		// Blocks with no id yet weren't kept: pages that had any are read again, once.
		if (this.meta('blocks') !== BLOCKS) {
			this.db.transaction(() => {
				const read = (sql: string) => this.db.selectObjects(sql) as { key: string; doc: string }[]
				for (const r of [...read('SELECT id AS key, doc FROM pages WHERE doc IS NOT NULL'), ...read("SELECT db || '/' || id AS key, doc FROM records WHERE doc IS NOT NULL")]) {
					const blocks = blocksOf(JSON.parse(r.doc))
					if (blocks.some((b) => !b.id)) this.setBlocks(r.key, blocks)
				}
				this.setMeta('blocks', BLOCKS)
			})
		}
		this.setMeta('kind', 'blocks')
		this.setMeta('schema', String(PAGES_SCHEMA))
		this.index = new SearchIndex(this.db)
	}

	meta(key: string): string | undefined {
		return this.db.selectValue('SELECT value FROM meta WHERE key = ?', [key]) as string | undefined
	}
	/** One of the workspace's own settings (its sources), as the JSON it was saved as: it goes where the workspace goes, a backup included. */
	setting(key: string): string | undefined {
		return this.meta(`setting:${key}`)
	}
	setSetting(key: string, json: string) {
		this.setMeta(`setting:${key}`, json)
	}
	setMeta(key: string, value: string) {
		this.db.exec({
			sql: 'INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value',
			bind: [key, value],
		})
	}

	/** The workspace's shape, set once when its vault is first opened. */
	shape(set?: VaultShape): VaultShape {
		const have = this.meta('shape') as VaultShape | undefined
		if (have) return have
		this.setMeta('shape', set ?? 'tree')
		return set ?? 'tree'
	}

	/** Every page, trashed ones too, without their text: the whole tree, read once when the vault opens. */
	pages(): StoredPage[] {
		const rows = this.db.selectObjects('SELECT id, parent, ord, kind, title, trashed, extra, created, modified FROM pages') as {
			id: string
			parent: string | null
			ord: string
			kind: string
			title: string
			trashed: number | null
			extra: string
			created: number
			modified: number
		}[]
		return rows.map((r) => ({
			...JSON.parse(r.extra),
			id: r.id,
			parent: r.parent,
			order: r.ord,
			kind: r.kind,
			title: r.title,
			created: r.created,
			modified: r.modified,
			...(r.trashed !== null && { trashed: r.trashed }),
		}))
	}

	/** Adds pages, or changes them (where they are, title, icon, trash): their text is kept. */
	put(pages: StoredPage[]) {
		const now = this.now()
		this.db.transaction(() => {
			for (const p of pages) {
				const extra = Object.fromEntries(Object.entries(p).filter(([k, v]) => !COLUMNS.has(k) && v !== undefined))
				this.db.exec({
					sql: `INSERT INTO pages (id, parent, ord, kind, title, trashed, extra, created, modified) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?8)
						ON CONFLICT (id) DO UPDATE SET parent = ?2, ord = ?3, kind = ?4, title = ?5, trashed = ?6, extra = ?7, modified = ?8`,
					bind: [p.id, p.parent, p.order, p.kind, p.title ?? '', p.trashed ?? null, JSON.stringify(extra), now],
				})
				this.index.index('', p.id)
			}
		})
	}

	/** Deletes pages for good (Delete Forever), with their text and blocks. */
	drop(ids: string[]) {
		this.db.transaction(() => {
			for (const id of ids) {
				this.db.exec({ sql: 'DELETE FROM pages WHERE id = ?', bind: [id] })
				this.db.exec({ sql: 'DELETE FROM blocks WHERE page = ?', bind: [id] })
				this.db.exec({ sql: 'DELETE FROM versions WHERE page = ?', bind: [id] })
				this.index.index('', id)
			}
		})
	}

	/** A page's versions, newest first, without their text. */
	versions(page: string): PageVersion[] {
		const rows = this.db.selectObjects('SELECT at, title, label FROM versions WHERE page = ? ORDER BY at DESC', [page]) as { at: number; title: string; label: string | null }[]
		return rows.map((r) => ({ at: r.at, title: r.title, ...(r.label !== null && { label: r.label }) }))
	}
	/** A version's text (the editor's JSON); null when there's no such version. */
	version(page: string, at: number): unknown {
		const raw = this.db.selectValue('SELECT doc FROM versions WHERE page = ? AND at = ?', [page, at]) as string | undefined
		return raw ? JSON.parse(raw) : null
	}
	/**
	 * Keeps `doc` as a version of the page, taken at `at` (a snapshot when `label` is given, "" for an
	 * unnamed one), then drops the page's versions past the limits. Returns when it was taken (a
	 * millisecond on when the page already has one at `at`).
	 */
	saveVersion(page: string, at: number, doc: unknown, title: string, label?: string): number {
		while (this.db.selectValue('SELECT 1 FROM versions WHERE page = ? AND at = ?', [page, at])) at++
		this.db.exec({ sql: 'INSERT INTO versions (page, at, title, label, doc) VALUES (?, ?, ?, ?, ?)', bind: [page, at, title, label ?? null, JSON.stringify(doc)] })
		this.db.exec({ sql: 'DELETE FROM versions WHERE page = ?1 AND label IS NULL AND at < ?2', bind: [page, this.now() - VERSION_DAYS * 86_400_000] })
		this.db.exec({
			sql: 'DELETE FROM versions WHERE page = ?1 AND label IS NULL AND at NOT IN (SELECT at FROM versions WHERE page = ?1 AND label IS NULL ORDER BY at DESC LIMIT ?2)',
			bind: [page, VERSION_LIMIT],
		})
		return at
	}
	/** Names a version, which makes it a snapshot ("" leaves a snapshot unnamed). */
	nameVersion(page: string, at: number, label: string) {
		this.db.exec({ sql: 'UPDATE versions SET label = ? WHERE page = ? AND at = ?', bind: [label.trim(), page, at] })
	}
	/** A page's versions go with it to another key: a note moved to another folder is a new row there. */
	moveVersions(from: string, to: string) {
		this.db.exec({ sql: 'UPDATE OR IGNORE versions SET page = ? WHERE page = ?', bind: [to, from] })
	}
	dropVersion(page: string, at: number) {
		this.db.exec({ sql: 'DELETE FROM versions WHERE page = ? AND at = ?', bind: [page, at] })
	}

	/** A file a page holds (a recording), kept whole under an id the page's block names (`attachment:<id>`). */
	putFile(id: string, name: string, type: string, data: Uint8Array) {
		this.db.exec({ sql: 'INSERT OR REPLACE INTO files (id, name, type, data, size, created) VALUES (?, ?, ?, ?, ?, ?)', bind: [id, name, type, data, data.byteLength, this.now()] })
	}
	file(id: string): StoredFile | null {
		const r = this.db.selectObject('SELECT name, type, data FROM files WHERE id = ?', [id]) as StoredFile | undefined
		return r ?? null
	}
	dropFile(id: string) {
		this.db.exec({ sql: 'DELETE FROM files WHERE id = ?', bind: [id] })
	}

	/**
	 * A value kept under a key, as JSON: a database's rows, properties and row pages
	 * (`db:<id>`) and its saved views (`views:<id>`), saved whole by the kit's own stores.
	 */
	kept(key: string): unknown {
		if (key.startsWith('db:')) return this.loadDb(key.slice(3))
		const raw = this.db.selectValue('SELECT value FROM kept WHERE key = ?', [key]) as string | undefined
		return raw ? JSON.parse(raw) : null
	}
	keep(key: string, value: unknown) {
		if (key.startsWith('db:')) return this.saveDb(key.slice(3), value as SavedDb | null)
		if (value === null || value === undefined) this.db.exec({ sql: 'DELETE FROM kept WHERE key = ?', bind: [key] })
		else this.db.exec({ sql: 'INSERT INTO kept (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value', bind: [key, JSON.stringify(value)] })
	}

	/** A database as it was saved: its properties from `kept`, its rows and their pages from `records`. */
	private loadDb(db: string): SavedDb | null {
		const raw = this.db.selectValue('SELECT value FROM kept WHERE key = ?', [`db:${db}`]) as string | undefined
		if (!raw) return null
		const head = JSON.parse(raw) as SavedDb
		// Saved whole before there were records: its rows become records now.
		if (Array.isArray(head.rows)) this.saveDb(db, head)
		const rows = this.db.selectObjects('SELECT id, vals, doc, created, modified FROM records WHERE db = ? AND trashed IS NULL ORDER BY pos', [db]) as { id: string; vals: string; doc: string | null; created: number; modified: number }[]
		const edited = ((head.fields ?? []) as FieldLike[]).filter((f) => f.auto === 'edited')
		const bodies: Record<string, unknown> = {}
		return {
			v: head.v,
			fields: head.fields,
			rows: rows.map((r) => {
				const values = JSON.parse(r.vals) as Record<string, unknown>
				// Last edited follows the record: typing in a note's page changes it too.
				for (const f of edited) values[f.id] = new Date(r.modified).toISOString()
				if (r.doc) bodies[r.id] = JSON.parse(r.doc)
				return { id: r.id, values }
			}),
			bodies,
		}
	}
	/** A database to show: its rows, and how each one's text starts. */
	openDb(db: string): OpenedDb | null {
		const raw = this.db.selectValue('SELECT value FROM kept WHERE key = ?', [`db:${db}`]) as string | undefined
		if (!raw) return null
		const head = JSON.parse(raw) as SavedDb
		// Saved whole before there were records: its rows become records now.
		if (Array.isArray(head.rows)) this.saveDb(db, head)
		// Texts saved before openings were kept: read once, now.
		const missing = this.db.selectValues('SELECT r.id FROM records r LEFT JOIN openings o ON o.db = r.db AND o.id = r.id WHERE r.db = ? AND o.id IS NULL AND r.doc IS NOT NULL', [db]) as string[]
		if (missing.length)
			this.db.transaction(() => {
				for (const id of missing) this.setOpening(db, id, this.db.selectValue('SELECT doc FROM records WHERE db = ? AND id = ?', [db, id]) as string)
			})
		const edited = ((head.fields ?? []) as FieldLike[]).filter((f) => f.auto === 'edited')
		const rows = this.db.selectObjects('SELECT id, vals, modified FROM records WHERE db = ? AND trashed IS NULL ORDER BY pos', [db]) as { id: string; vals: string; modified: number }[]
		const openings = this.db.selectObjects('SELECT id, doc FROM openings WHERE db = ?', [db]) as { id: string; doc: string }[]
		return {
			v: head.v,
			fields: head.fields,
			rows: rows.map((r) => {
				const values = JSON.parse(r.vals) as Record<string, unknown>
				// Last edited follows the record: typing in a note's page changes it too.
				for (const f of edited) values[f.id] = new Date(r.modified).toISOString()
				return { id: r.id, values }
			}),
			openings: Object.fromEntries(openings.map((o) => [o.id, JSON.parse(o.doc)])),
		}
	}
	/** What a database and some of its rows are now, for a window that has it open: another device changed them (sync/). `texts`: the rows whose text it wants, not only how it starts. Null when it's gone. */
	peek(db: string, ids: string[], texts: string[]): PeekedDb | null {
		const fields = this.fieldsOf(db)
		if (!this.db.selectValue('SELECT 1 FROM kept WHERE key = ?', [`db:${db}`])) return null
		const edited = fields.filter((f) => f.auto === 'edited')
		const whole = new Set(texts)
		const rows: PeekedDb['rows'] = {}
		for (const id of ids) {
			const r = this.db.selectObject('SELECT r.vals, r.modified, r.trashed, o.doc, o.rev, o.size FROM records r LEFT JOIN openings o ON o.db = r.db AND o.id = r.id WHERE r.db = ? AND r.id = ?', [db, id]) as { vals: string; modified: number; trashed: number | null; doc: string | null; rev: number | null; size: number | null } | undefined
			if (!r) continue
			const values = JSON.parse(r.vals) as Record<string, unknown>
			for (const f of edited) values[f.id] = new Date(r.modified).toISOString()
			const text = whole.has(id) ? (this.db.selectValue('SELECT doc FROM records WHERE db = ? AND id = ?', [db, id]) as string | null) : null
			rows[id] = { values, trashed: r.trashed !== null, opening: r.doc ? JSON.parse(r.doc) : null, rev: r.rev ?? 0, size: r.size ?? 0, ...(text && { doc: JSON.parse(text) }) }
		}
		return { fields: fields as unknown[], order: this.db.selectValues('SELECT id FROM records WHERE db = ? AND trashed IS NULL ORDER BY pos', [db]) as string[], rows }
	}
	/** Rows' texts, by row. One that has none, or is longer than `most` characters, is left out. */
	texts(db: string, ids: string[], most = Infinity): Record<string, RowText> {
		const out: Record<string, RowText> = {}
		for (const id of ids) {
			const head = this.db.selectObject('SELECT rev, size FROM openings WHERE db = ? AND id = ?', [db, id]) as { rev: number; size: number } | undefined
			if (head && head.size > most) continue
			const doc = this.db.selectValue('SELECT doc FROM records WHERE db = ? AND id = ?', [db, id]) as string | null | undefined
			if (doc) out[id] = { doc: JSON.parse(doc), rev: head?.rev ?? 0, size: doc.length }
		}
		return out
	}
	/** Keeps how a row's text starts, and says it's a newer text than before. */
	setOpening(db: string, id: string, doc: string | null): { rev: number; size: number } {
		if (doc === null) {
			this.db.exec({ sql: 'DELETE FROM openings WHERE db = ? AND id = ?', bind: [db, id] })
			return { rev: 0, size: 0 }
		}
		const rev = this.db.selectValue(
			'INSERT INTO openings (db, id, doc, rev, size) VALUES (?1, ?2, ?3, 1, ?4) ON CONFLICT (db, id) DO UPDATE SET doc = ?3, rev = rev + 1, size = ?4 RETURNING rev',
			[db, id, JSON.stringify(openingOf(JSON.parse(doc))), doc.length],
		) as number
		return { rev, size: doc.length }
	}
	/**
	 * Saves what changed in a database. Returns the texts it was given with their new `rev`. A text
	 * changed from an older one than the vault has (another window's) is saved, and the one it
	 * replaces is kept in the row's Page History.
	 */
	change(db: string, c: DbChange): Record<string, { rev: number; size: number }> {
		const now = this.now()
		const out: Record<string, { rev: number; size: number }> = {}
		this.db.transaction(() => {
			const before = this.fieldsOf(db)
			if (c.fields) {
				this.db.exec({ sql: 'INSERT INTO kept (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value', bind: [`db:${db}`, JSON.stringify({ v: c.v, fields: c.fields })] })
				this.index.relabel(db, before, c.fields as FieldLike[])
			}
			const fields = (c.fields as FieldLike[] | undefined) ?? before
			const edited = fields.filter((f) => f.auto === 'edited').map((f) => f.id)
			const made = fields.filter((f) => f.auto === 'created').map((f) => f.id)
			const name = fields.find((f) => f.primary)?.id
			const at = new Map(c.order?.map((id, i) => [id, i]))
			const readers = new Map()
			for (const row of c.rows ?? []) {
				const was = this.db.selectObject('SELECT vals, doc, trashed FROM records WHERE db = ? AND id = ?', [db, row.id]) as { vals: string; doc: string | null; trashed: number | null } | undefined
				// A row in the Trash stays there whatever a save says (one sent just before it was trashed): only Restore brings it back.
				if (was && was.trashed !== null) continue
				const vals = JSON.stringify(Object.fromEntries(Object.entries(row.values).filter(([k]) => !edited.includes(k))))
				const doc = row.body === undefined ? (was?.doc ?? null) : row.body === null ? null : JSON.stringify(row.body)
				const rev = was?.doc ? (this.db.selectValue('SELECT rev FROM openings WHERE db = ? AND id = ?', [db, row.id]) as number | undefined) : undefined
				const text = !was || was.doc !== doc
				if (was && was.vals === vals && !text) {
					if (row.body !== undefined) out[row.id] = { rev: rev ?? 0, size: doc?.length ?? 0 }
					continue
				}
				if (was?.doc && text && row.base !== rev) this.saveVersion(`${db}/${row.id}`, now, JSON.parse(was.doc), String((name && (JSON.parse(was.vals) as Record<string, unknown>)[name]) || 'Untitled'))
				// A new record that says when it was made and last edited (a note brought in from somewhere else) keeps those times.
				const said = (ids: string[]) => ids.map((id) => Date.parse(String(row.values[id] ?? ''))).find((t) => Number.isFinite(t) && t <= now) ?? now
				if (was) this.db.exec({ sql: 'UPDATE records SET vals = ?, doc = ?, modified = ? WHERE db = ? AND id = ?', bind: [vals, doc, now, db, row.id] })
				else this.db.exec({ sql: 'INSERT INTO records (db, id, pos, vals, doc, created, modified) VALUES (?1, ?2, coalesce(?3, (SELECT max(pos) + 1 FROM records WHERE db = ?1), 0), ?4, ?5, ?6, ?7)', bind: [db, row.id, at.get(row.id) ?? null, vals, doc, said(made), said(edited)] })
				if (text) {
					this.setBlocks(`${db}/${row.id}`, doc === null ? [] : blocksOf(row.body))
					out[row.id] = this.setOpening(db, row.id, doc)
				}
				this.index.index(db, row.id, readers)
			}
			if (at.size) {
				const pos = this.db.selectObjects('SELECT id, pos FROM records WHERE db = ? AND trashed IS NULL', [db]) as { id: string; pos: number }[]
				for (const r of pos) if (at.has(r.id) && at.get(r.id) !== r.pos) this.db.exec({ sql: 'UPDATE records SET pos = ? WHERE db = ? AND id = ?', bind: [at.get(r.id)!, db, r.id] })
			}
			for (const id of c.removed ?? []) this.forget(db, id)
		})
		return out
	}
	/** Deletes a row that isn't in the Trash, with its text (its versions stay: a note that moved took them along). */
	private forget(db: string, id: string) {
		if (!this.db.selectValue('SELECT 1 FROM records WHERE db = ? AND id = ? AND trashed IS NULL', [db, id])) return
		this.db.exec({ sql: 'DELETE FROM records WHERE db = ? AND id = ?', bind: [db, id] })
		this.db.exec({ sql: 'DELETE FROM openings WHERE db = ? AND id = ?', bind: [db, id] })
		this.db.exec({ sql: 'DELETE FROM blocks WHERE page = ?', bind: [`${db}/${id}`] })
		this.index.index(db, id)
	}
	/** Copies a database, its rows and their texts, to a new id (Duplicate). */
	copyDb(from: string, to: string) {
		const saved = this.loadDb(from)
		if (saved) this.saveDb(to, saved)
	}
	/** Saves a database whole: a row that isn't in `saved` is deleted. For a new one (a copy, one from before there were records); the app's own saves are `change`. null deletes it. */
	private saveDb(db: string, saved: SavedDb | null) {
		const now = this.now()
		this.db.transaction(() => {
			if (!saved) {
				this.db.exec({ sql: 'DELETE FROM kept WHERE key = ?', bind: [`db:${db}`] })
				this.db.exec({ sql: 'DELETE FROM records WHERE db = ?', bind: [db] })
				this.db.exec({ sql: 'DELETE FROM openings WHERE db = ?', bind: [db] })
				this.db.exec({ sql: "DELETE FROM blocks WHERE page LIKE ? || '/%'", bind: [db] })
				this.db.exec({ sql: "DELETE FROM versions WHERE page LIKE ? || '/%'", bind: [db] })
				this.index.dropDatabase(db)
				return
			}
			const fields = this.fieldsOf(db)
			const head = JSON.stringify({ v: saved.v, fields: saved.fields })
			this.db.exec({ sql: 'INSERT INTO kept (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value', bind: [`db:${db}`, head] })
			this.index.relabel(db, fields, (saved.fields ?? []) as FieldLike[])
			const readers = new Map()
			const edited = new Set(((saved.fields ?? []) as FieldLike[]).filter((f) => f.auto === 'edited').map((f) => f.id))
			const made = ((saved.fields ?? []) as FieldLike[]).filter((f) => f.auto === 'created').map((f) => f.id)
			const all = this.db.selectObjects('SELECT id, pos, vals, doc, trashed FROM records WHERE db = ?', [db]) as { id: string; pos: number; vals: string; doc: string | null; trashed: number | null }[]
			const had = new Map(all.filter((r) => r.trashed === null).map((r) => [r.id, r]))
			// A row in the Trash stays there whatever a save says (one sent just before it was trashed): only Restore brings it back.
			const binned = new Set(all.filter((r) => r.trashed !== null).map((r) => r.id))
			saved.rows.forEach((row, pos) => {
				if (binned.has(row.id)) return
				const vals = JSON.stringify(edited.size ? Object.fromEntries(Object.entries(row.values).filter(([k]) => !edited.has(k))) : row.values)
				const body = saved.bodies?.[row.id]
				const doc = body == null ? null : JSON.stringify(body)
				const was = had.get(row.id)
				had.delete(row.id)
				if (was && was.vals === vals && was.doc === doc) {
					if (was.pos !== pos) this.db.exec({ sql: 'UPDATE records SET pos = ? WHERE db = ? AND id = ?', bind: [pos, db, row.id] })
					return
				}
				// A new record that says when it was made and last edited (a note brought in from somewhere else) keeps those times.
				const said = (ids: string[]) => {
					const at = ids.map((id) => Date.parse(String(row.values[id] ?? ''))).find((t) => Number.isFinite(t) && t <= now)
					return was ? now : (at ?? now)
				}
				this.db.exec({
					sql: `INSERT INTO records (db, id, pos, vals, doc, created, modified) VALUES (?1, ?2, ?3, ?4, ?5, ?7, ?6)
						ON CONFLICT (db, id) DO UPDATE SET pos = ?3, vals = ?4, doc = ?5, modified = ?6`,
					bind: [db, row.id, pos, vals, doc, said([...edited]), said(made)],
				})
				if (was?.doc !== doc) {
					this.setBlocks(`${db}/${row.id}`, blocksOf(body))
					this.setOpening(db, row.id, doc)
				}
				this.index.index(db, row.id, readers)
			})
			for (const id of had.keys()) this.forget(db, id)
		})
	}
	/** A page's or row's blocks, as its text now has them. */
	setBlocks(page: string, blocks: BlockRow[]) {
		this.db.exec({ sql: 'DELETE FROM blocks WHERE page = ?', bind: [page] })
		blocks.forEach((b, pos) => this.db.exec({ sql: 'INSERT INTO blocks (id, page, pos, type, text) VALUES (?, ?, ?, ?, ?)', bind: [b.id, page, pos, b.type, b.text] }))
	}
	/**
	 * The notes of a vault that kept Markdown files (a Notes workspace before it kept records): each
	 * `.md` file's path, text and times, once. Afterwards (and in a vault that never had any) none.
	 */
	oldNotes(): { path: string; text: string; created: number; modified: number }[] {
		if (this.meta('notes-imported')) return []
		this.setMeta('notes-imported', String(this.now()))
		if (!this.db.selectValue("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'entries'")) return []
		return this.db.selectObjects("SELECT path, text, created, modified FROM entries WHERE kind = 'file' AND text IS NOT NULL AND lower(path) LIKE '%.md'") as { path: string; text: string; created: number; modified: number }[]
	}

	/**
	 * Move to Trash: the rows are kept as they are now (a row not saved yet is saved by this), marked
	 * with when. They leave the database's rows, search and counts until `restoreRecords`.
	 */
	trashRecords(db: string, rows: RecordCopy[], at = this.now()) {
		const edited = new Set(this.fieldsOf(db).filter((f) => f.auto === 'edited').map((f) => f.id))
		this.db.transaction(() => {
			for (const row of rows) {
				const vals = JSON.stringify(Object.fromEntries(Object.entries(row.values).filter(([k]) => !edited.has(k))))
				// A text that wasn't read in the window that trashed it is as the vault has it.
				const doc = row.body === undefined ? ((this.db.selectValue('SELECT doc FROM records WHERE db = ? AND id = ?', [db, row.id]) as string | null | undefined) ?? null) : row.body === null ? null : JSON.stringify(row.body)
				this.db.exec({
					sql: `INSERT INTO records (db, id, pos, vals, doc, created, modified, trashed) VALUES (?1, ?2, 0, ?3, ?4, ?5, ?5, ?5)
						ON CONFLICT (db, id) DO UPDATE SET vals = ?3, doc = ?4, trashed = ?5`,
					bind: [db, row.id, vals, doc, at],
				})
				// What it holds now may not have been saved before: Restore finds it by this.
				if (row.body !== undefined) {
					this.setBlocks(`${db}/${row.id}`, blocksOf(row.body))
					this.setOpening(db, row.id, doc)
				}
				this.index.index(db, row.id)
			}
		})
	}
	/** Restore: the rows leave the Trash, and are handed back to go in the database again. */
	restoreRecords(db: string, ids: string[]): RecordCopy[] {
		const edited = this.fieldsOf(db).filter((f) => f.auto === 'edited')
		const out: RecordCopy[] = []
		this.db.transaction(() => {
			for (const id of ids) {
				const r = this.db.selectObject('SELECT vals, doc, modified FROM records WHERE db = ? AND id = ? AND trashed IS NOT NULL', [db, id]) as { vals: string; doc: string | null; modified: number } | undefined
				if (!r) continue
				this.db.exec({ sql: 'UPDATE records SET trashed = NULL WHERE db = ? AND id = ?', bind: [db, id] })
				const values = JSON.parse(r.vals) as Record<string, unknown>
				for (const f of edited) values[f.id] = new Date(r.modified).toISOString()
				out.push({ id, values, ...(r.doc && { body: JSON.parse(r.doc) }) })
			}
		})
		return out
	}
	/** Delete Forever: trashed rows go for good, with their blocks and versions. */
	purgeRecords(db: string, ids: string[]) {
		this.db.transaction(() => {
			for (const id of ids) {
				this.db.exec({ sql: 'DELETE FROM records WHERE db = ? AND id = ? AND trashed IS NOT NULL', bind: [db, id] })
				this.db.exec({ sql: 'DELETE FROM openings WHERE db = ? AND id = ?', bind: [db, id] })
				this.db.exec({ sql: 'DELETE FROM blocks WHERE page = ?', bind: [`${db}/${id}`] })
				this.db.exec({ sql: 'DELETE FROM versions WHERE page = ?', bind: [`${db}/${id}`] })
				this.index.index(db, id)
			}
		})
	}
	/** Every row in the Trash, newest first, with its name (its database's primary property). */
	trashedRecords(): TrashedRecord[] {
		const rows = this.db.selectObjects('SELECT db, id, vals, trashed FROM records WHERE trashed IS NOT NULL ORDER BY trashed DESC') as { db: string; id: string; vals: string; trashed: number }[]
		const primary = new Map<string, string | undefined>()
		return rows.map((r) => {
			if (!primary.has(r.db)) primary.set(r.db, this.fieldsOf(r.db).find((f) => f.primary)?.id)
			const name = primary.get(r.db)
			const title = name ? (JSON.parse(r.vals) as Record<string, unknown>)[name] : ''
			return { db: r.db, id: r.id, title: typeof title === 'string' ? title : '', trashed: r.trashed }
		})
	}
	/** A database's properties, as they were last saved. */
	fieldsOf(db: string): FieldLike[] {
		const raw = this.db.selectValue('SELECT value FROM kept WHERE key = ?', [`db:${db}`]) as string | undefined
		return raw ? (((JSON.parse(raw) as SavedDb).fields ?? []) as FieldLike[]) : []
	}

	/** How many records each database has (not those in the Trash): for a sidebar's counts. */
	recordCounts(): Record<string, number> {
		const rows = this.db.selectObjects('SELECT db, count(*) AS n FROM records WHERE trashed IS NULL GROUP BY db') as { db: string; n: number }[]
		return Object.fromEntries(rows.map((r) => [r.db, r.n]))
	}

	/** A page's text: the editor's JSON, or null when it has none yet. */
	doc(id: string): unknown {
		const raw = this.db.selectValue('SELECT doc FROM pages WHERE id = ?', [id]) as string | null | undefined
		return raw ? JSON.parse(raw) : null
	}

	/** Saves a page's text, and its blocks' text for search. */
	setDoc(id: string, doc: unknown, blocks: BlockRow[]) {
		this.db.transaction(() => {
			this.db.exec({
				sql: 'UPDATE pages SET doc = ?, modified = ? WHERE id = ?',
				bind: [doc === null ? null : JSON.stringify(doc), this.now(), id],
			})
			this.setBlocks(id, blocks)
			this.index.index('', id)
		})
	}

	/** The notes and pages (not in the Trash) that have the words of `query`, best first, and how many there are. */
	search(query: string, options: SearchOptions = {}): SearchResult {
		return this.index.search(query, options)
	}
	/** Brings the search index up to date, `most` notes at a time. True while there's more to do. */
	catchUp(most?: number): boolean {
		return this.index.catchUp(most)
	}
}

/**
 * The blocks of an editor document (ProseMirror JSON), outermost first, each with its id (the
 * kit's block-ids) and its text. A block gets its id when an editor first opens the page, so one
 * brought in, captured or transcribed since has none: at the top of the page it's listed with ''.
 * Others without an id (inline content, a page's own wrapper) are walked through, not listed.
 */
export function blocksOf(doc: unknown): BlockRow[] {
	type J = {
		type?: string
		attrs?: { id?: unknown }
		text?: string
		content?: J[]
	}
	const out: BlockRow[] = []
	const text = (n: J): string => ownText(n) + (n.content ?? []).map((c) => (c.type === 'text' || !c.attrs?.id ? text(c) : '')).join('')
	const walk = (n: J, top = false) => {
		const id = n.attrs?.id
		if (typeof id === 'string' && id) out.push({ id, type: n.type ?? '', text: text(n) })
		else if (top && text(n)) out.push({ id: '', type: n.type ?? '', text: text(n) })
		for (const c of n.content ?? []) if (c.type !== 'text') walk(c)
	}
	if (doc && typeof doc === 'object') for (const c of (doc as J).content ?? []) walk(c, true)
	return out
}
