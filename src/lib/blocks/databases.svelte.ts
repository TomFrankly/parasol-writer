/**
 * A Block Tree's databases. A database is a node of the tree (kind `database`), so it has a place,
 * a name and an icon as a page does. Its rows, properties and each row's page are the kit's
 * MemorySource, kept in the vault row by row (dbStore), and its saved views
 * are the kit's persistedViews (`views:<id>`). Each is opened the first time it's shown.
 *
 * An inline database lives inside one page (made from that page's `/` menu) and is shown by a
 * database block there. Any other is a page of its own; a block that shows it is a linked view.
 */
import { persistedViews, type MemoryRow, type PersistedViews } from '@parasolui/views'
import { hasRow, makeView, primaryField, setRefResolver, type Field, type ViewConfig, type ViewKind } from '@parasolui/views/core'
import { DbSource, dbKind, dbOfKind, mirror, refParts, refTo, rollupOf, type DbWorld } from './db-source.svelte'
import { workspaceKey } from '../workspace/workspaces.svelte'
import { dbStore, type DbStore } from './db-store'
import type { RecordCopy, TrashedRecord } from './page-store'

/** One open database. `loaded` turns true once what the vault kept is in the source. */
export class Db {
	loaded = $state(false)
	constructor(
		readonly id: string,
		readonly source: DbSource,
		readonly views: PersistedViews,
		readonly ready: Promise<void>,
		/** Writes the rows and properties to the vault now (they're otherwise saved a moment after a change). Rejects if they can't be. */
		readonly save: () => Promise<void> | void = () => {},
	) {
		void ready.then(() => (this.loaded = true))
	}
}
/** What a new database starts with; left out, a Name, Tags and the page's icon and cover. */
export type DbSeed = { fields: Field[]; rows: MemoryRow[]; bodies?: Record<string, unknown>; views?: (fields: Field[]) => ViewConfig[] }

export const PAGE_FIELDS: Field[] = [
	{ id: 'icon', name: 'Icon', type: 'text', pageIcon: true },
	{ id: 'cover', name: 'Cover', type: 'image', pageCover: true, readOnly: true },
]
const NEW_FIELDS = (): Field[] => [{ id: 'name', name: 'Name', type: 'text', primary: true }, { id: 'tags', name: 'Tags', type: 'multi', icon: 'lucide:tag', options: [] }, ...PAGE_FIELDS]

const VIEW_NAMES: Record<ViewKind, string> = { table: 'Table', board: 'Board', list: 'List', gallery: 'Gallery', calendar: 'Calendar', graph: 'Graph' }

type Call = <T = unknown>(op: string, ...args: unknown[]) => Promise<T>

export class Databases {
	#open = new Map<string, Db>()
	/** What saves each open database. */
	#stores = new Map<string, DbStore>()
	/** What was sent to the vault and hasn't been answered. */
	#sending = new Set<Promise<unknown>>()
	/** Goes up as databases open or are forgotten, so what reads `get` reads again. */
	#rev = $state(0)
	/** The databases as each source sees them: which there are, and one's source once it's read. */
	readonly world: DbWorld = {
		list: () => this.nodes(),
		source: (db) => {
			if (!this.nodes().some((n) => n.id === db)) return null
			const d = this.get(db)
			return d.loaded ? d.source : null
		},
	}
	constructor(
		private call: () => Call | null,
		/** Every database that isn't in the trash, from the tree. */
		private nodes: () => { id: string; name: string; icon?: string }[] = () => [],
		/** A database's rows or values changed (a row renamed, added, removed), or one was read. */
		private changed: () => void = () => {},
		/** A row's page was edited: its text as it was before. */
		private edited: (db: string, row: string, before: unknown) => void = () => {},
		/** A database couldn't be read (nothing in it is saved then, so nothing is written over what's there), or a save of it failed. */
		private failed: (db: string, what: 'read' | 'save' | 'text', row?: string) => void = () => {},
		/** Whether a row's page is open in a tab. */
		private open: (db: string, row: string) => boolean = () => false,
	) {
		// Relations: the kit asks one resolver what a ref is called, opens it and finds rows to link.
		const title = (s: DbSource, row: string) => {
			const f = primaryField(s)
			const v = f ? s.cell(row, f.id).value : ''
			return typeof v === 'string' ? v : ''
		}
		const hits = (q: string, kinds?: readonly string[]) => {
			const dbs: string[] = kinds?.length ? kinds.map((k) => dbOfKind(k)).filter((d): d is string => !!d) : this.nodes().map((n) => n.id)
			const query = q.trim().toLowerCase()
			return dbs.flatMap((db) => {
				const s = this.world.source(db)
				return s ? s.rows.map((row) => ({ id: refTo(db, row), name: title(s, row) || 'Untitled', kind: dbKind(db) })).filter((h) => !query || h.name.toLowerCase().includes(query)) : []
			})
		}
		setRefResolver({
			resolve: (id) => {
				const at = refParts(id)
				if (!at) return null
				const s = this.world.source(at.db)
				if (!s) return this.nodes().some((n) => n.id === at.db) ? { name: '', kind: dbKind(at.db) } : { name: 'Deleted', kind: dbKind(at.db), gone: true }
				if (!hasRow(s, at.row)) return { name: 'Deleted', kind: dbKind(at.db), gone: true }
				const icon = s.fields.find((f) => f.pageIcon)
				const pic = icon ? s.cell(at.row, icon.id).value : null
				return { name: title(s, at.row) || 'Untitled', kind: dbKind(at.db), ...(typeof pic === 'string' && pic && { icon: pic }) }
			},
			// No `open`: a click on a relation's chip is a click on the value, which opens the picker (the linked pages open from there).
			search: hits,
			groupList: (kinds) => hits('', kinds).map((h) => h.id),
			kindInfo: (kind) => {
				const n = this.nodes().find((x) => dbKind(x.id) === kind)
				return n ? { label: n.name, icon: n.icon ?? 'lucide:database' } : null
			},
		})
	}
	/** Goes up when a row goes to the Trash, comes back or is deleted for good: the Trash's list reads again. */
	trashRev = $state(0)
	/** Each database's rows trashed in this session: one that's back in its source (an undo) leaves the vault's Trash too. */
	#gone = new Map<string, Set<string>>()
	#goneOf(db: string) {
		if (!this.#gone.has(db)) this.#gone.set(db, new Set())
		return this.#gone.get(db)!
	}
	/** The rows in the Trash, newest first, of the databases that aren't in it themselves. */
	async trashed(): Promise<TrashedRecord[]> {
		const call = this.call()
		if (!call) return []
		const live = new Set(this.nodes().map((n) => n.id))
		return (await call<TrashedRecord[]>('trashedRecords')).filter((r) => live.has(r.db))
	}
	/** Restore: the row is in its database again, with its page (where it was, when it was trashed in this session; else last). */
	async restore(db: string, row: string) {
		const call = this.call()
		if (!call) return
		const d = this.get(db)
		await d.ready
		this.#goneOf(db).delete(row)
		const [rec] = await call<RecordCopy[]>('restoreRecords', db, [row])
		if (!hasRow(d.source, row)) {
			if (d.source.trashed().some((t) => t.id === row)) d.source.restoreRows([row])
			else if (rec) {
				// Put back, not edited: nothing is stamped.
				d.source.quiet = true
				d.source.put([{ id: rec.id, values: rec.values as MemoryRow['values'] }])
				if (rec.body) d.source.setBody(row, rec.body)
				d.source.quiet = false
			}
		}
		this.trashRev++
	}
	/** Delete Forever: a trashed row goes from the vault. */
	async purge(db: string, row: string) {
		this.#goneOf(db).delete(row)
		await this.call()?.('purgeRecords', db, [row])
		this.#open.get(db)?.source.purgeRows([row])
		this.trashRev++
	}

	/** A database changed: the other side of its two-way relations follows, and the others' rollups are worked out again. */
	#follow(db: Db, fieldsTouched: (id: string) => boolean) {
		if (!db.source.mirroring) {
			for (const f of db.source.fields) {
				if (f.type !== 'ref' || !f.reverse || !fieldsTouched(f.id)) continue
				const other = this.world.source(f.reverse.db)
				if (other) mirror(db.source, f.id, other)
			}
		}
		queueMicrotask(() => {
			for (const o of this.#open.values()) if (o !== db && o.loaded && o.source.fields.some((f) => rollupOf(f))) o.source.recalculate()
		})
	}

	/** The database, opened if it isn't yet. `seed` is what a new one starts with (else its first view is of `kind`). */
	get(id: string, seed?: DbSeed, kind: ViewKind = 'table'): Db {
		void this.#rev
		const have = this.#open.get(id)
		if (have) return have
		const call = this.call()
		const made = new DbSource(id, seed?.fields ?? NEW_FIELDS(), seed?.rows ?? [], this.world)
		const gone = this.#goneOf(id)
		const source = made
		const store =
			call &&
			dbStore(id, source, (op, ...args) => (op === 'change' ? this.#send(call, op, ...args) : call(op, ...args)), (row) => gone.has(row), (what, e) => {
				if (what === 'save') console.error('Block Tree: a database couldn’t be saved', e)
				this.failed(id, what)
			})
		if (store) this.#stores.set(id, store)
		const ready = store?.ready ?? Promise.resolve()
		// A new database's seed is saved once the vault has answered (nothing kept yet). A failure is said by `failed`.
		if (seed) store?.saveAll().catch(() => {})
		// Until what the vault kept is in, pages are being filled in, not edited: Last edited isn't stamped.
		source.quiet = true
		void ready.then(() => (source.quiet = false))
		if (seed?.bodies) for (const [row, doc] of Object.entries(seed.bodies)) source.setBody(row, doc)
		const views = persistedViews(
			workspaceKey(`parasol-writer:db-views:${id}`),
			() => source.fields,
			() => seed?.views?.(source.fields) ?? [makeView(source.fields, { name: VIEW_NAMES[kind], kind })],
			call ? { store: { load: () => call<ViewConfig[] | null>('kept', `views:${id}`), save: (all) => this.#keep(call, `views:${id}`, all) } } : {},
		)
		const db = new Db(id, source, views, ready, () => store?.flush())
		source.held = (row) => this.open(id, row)
		source.unread = (row) => this.failed(id, 'text', row)
		source.edited = (row, before) => this.edited(id, row, before)
		// A deleted row goes to the vault's Trash as it is now (its last edits may not be saved yet).
		source.toTrash = (rows) => {
			for (const r of rows) gone.add(r.id)
			void call?.('trashRecords', id, rows, Date.now()).then(() => this.trashRev++)
		}
		source.subscribe((c) => {
			if (!db.loaded) return
			this.changed()
			// A trashed row that's back (Undo): it leaves the Trash before the database is saved with it.
			const back = gone.size ? source.rows.filter((r) => gone.has(r)) : []
			if (back.length) {
				for (const r of back) gone.delete(r)
				void call?.('restoreRecords', id, back).then(() => this.trashRev++)
			}
			// Rows added or removed, or an unlisted change: every relation is checked; else those whose values changed.
			const all = !c.changes || c.fields || c.changes.some((x) => x.kind !== 'update')
			const touched = new Set(c.changes?.flatMap((x) => x.fields))
			this.#follow(db, (f) => all || touched.has(f))
		})
		// A reader that opened it (a derived) doesn't depend on state made while it ran, so it's told this way.
		void ready.then(() => (this.#rev++, this.changed()))
		this.#open.set(id, db)
		return db
	}
	/** Another device changed these rows of a database (its properties and order may have changed too): an open one shows them. */
	async take(id: string, rows: string[]) {
		const store = this.#stores.get(id)
		if (!store) return
		const gone = this.#goneOf(id)
		const read = await store.take(rows, (row, on) => void (on ? gone.add(row) : gone.delete(row)))
		if (!read) this.#forget(id)
		else this.changed()
	}
	/** Another device changed a database's views. */
	async takeViews(id: string) {
		await this.#open.get(id)?.views.refresh()
	}
	/** Lets go of a database without touching the vault: it's opened again when it's next shown, or it was deleted on another device. */
	#forget(id: string) {
		this.#open.delete(id)
		this.#stores.get(id)?.stop(true)
		this.#stores.delete(id)
		this.#rev++
	}
	forget = (id: string): void => this.#forget(id)
	/** Sends `value` to the vault under `key`, and remembers it until the vault answers. */
	#keep = (call: Call, key: string, value: unknown) => this.#send<void>(call, 'keep', key, value)
	#send<T>(call: Call, op: string, ...args: unknown[]): Promise<T> {
		const sent = call<T>(op, ...args)
		const done = () => this.#sending.delete(sent)
		this.#sending.add(sent)
		sent.then(done, done)
		return sent
	}
	/** Every change so far is in the vault: those still waiting for their pause are sent now. Throws if one couldn't be kept. */
	async saveNow() {
		await Promise.all([...this.#stores.values()].map((s) => s.flush()))
		await Promise.all(this.#sending)
	}
	/** Copies a database's rows, properties, row pages and views to another id (Duplicate). */
	async copy(from: string, to: string) {
		const call = this.call()
		if (!call) return
		const open = this.#open.get(from)
		if (open?.loaded) await this.saveNow()
		await call('copyDb', from, to)
		await call('keep', `views:${to}`, open?.loaded ? $state.snapshot(open.views.saved) : await call('kept', `views:${from}`))
	}
	/** The open database a property belongs to (the property as the views hand it over). */
	ofField(field: Field): Db | null {
		void this.#rev
		for (const d of this.#open.values()) if (d.source.fields.some((f) => f === field || f.id === field.id)) return d
		return null
	}
	/** Forgets what's open (the vault changed in another tab). */
	clear() {
		this.#open.clear()
		for (const s of this.#stores.values()) s.stop()
		this.#stores.clear()
		this.#rev++
	}
	/** Deletes a database's rows and views from the vault (Delete Forever). */
	drop(id: string) {
		this.#open.delete(id)
		this.#stores.get(id)?.stop(true)
		this.#stores.delete(id)
		const call = this.call()
		void call?.('keep', `db:${id}`, null)
		void call?.('keep', `views:${id}`, null)
	}
}
