/**
 * A Block Tree vault's storage: one SQLite database holding a tree of pages, as Notion's. It runs
 * synchronously on an open database, as the Notes vault's store does (sqlite-store.ts): in the
 * browser in the vault's worker (sqlite-worker.ts), in tests in Node.
 *
 * - `pages`: one row per page: where it sits in the tree (parent, a fractional `ord` key), its
 *   title, whether it's in the trash, and the rest of its tree node (icon, cover) as JSON.
 * - A page's text is the editor's document, as JSON (`doc`), with an id on every block
 *   (the kit's block-ids). Sub-pages are page blocks in it that name another page.
 * - `blocks`: every block of every page, by its id, with its plain text: for search now, and for
 *   links to a block and backlinks later. A page's rows are rewritten each time it's saved.
 *
 * - `versions`: earlier copies of a page's text (Page History), each with when it was taken. One
 *   taken on purpose (a snapshot) has a name ("" for none) and is kept until deleted; the rest are
 *   kept to a limit.
 *
 * The vault has an id of its own (`meta`), as a Notes vault does, for sync later.
 */
import type { Database } from '@sqlite.org/sqlite-wasm'

/** The schema's version, kept in `meta`. */
export const PAGES_SCHEMA = 1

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
export type BlockRow = { id: string; type: string; text: string }

/** An earlier copy of a page's text. `label` is set (maybe to "") for a snapshot. */
export type PageVersion = { at: number; title: string; label?: string }
/** A page keeps this many versions that aren't snapshots, none older than this many days. */
export const VERSION_LIMIT = 100
export const VERSION_DAYS = 60

/** A search match: the page, and the text around what matched. */
export type PageHit = { id: string; snippet: string }

const COLUMNS = new Set(['id', 'parent', 'order', 'kind', 'title', 'trashed', 'created', 'modified'])

export class PageStore {
	constructor(
		private db: Database,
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
			CREATE TABLE IF NOT EXISTS versions (
				page TEXT NOT NULL,
				at INTEGER NOT NULL,
				title TEXT NOT NULL DEFAULT '',
				label TEXT,
				doc TEXT NOT NULL,
				PRIMARY KEY (page, at)
			);
		`)
		if (!this.meta('vault')) {
			this.setMeta('vault', crypto.randomUUID())
			this.setMeta('created', String(this.now()))
		}
		this.setMeta('kind', 'blocks')
		this.setMeta('schema', String(PAGES_SCHEMA))
	}

	meta(key: string): string | undefined {
		return this.db.selectValue('SELECT value FROM meta WHERE key = ?', [key]) as string | undefined
	}
	private setMeta(key: string, value: string) {
		this.db.exec({
			sql: 'INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value',
			bind: [key, value],
		})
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
	dropVersion(page: string, at: number) {
		this.db.exec({ sql: 'DELETE FROM versions WHERE page = ? AND at = ?', bind: [page, at] })
	}

	/**
	 * A value kept under a key, as JSON: a database's rows, properties and row pages
	 * (`db:<id>`) and its saved views (`views:<id>`), saved whole by the kit's own stores.
	 */
	kept(key: string): unknown {
		const raw = this.db.selectValue('SELECT value FROM kept WHERE key = ?', [key]) as string | undefined
		return raw ? JSON.parse(raw) : null
	}
	keep(key: string, value: unknown) {
		if (value === null || value === undefined) this.db.exec({ sql: 'DELETE FROM kept WHERE key = ?', bind: [key] })
		else this.db.exec({ sql: 'INSERT INTO kept (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value', bind: [key, JSON.stringify(value)] })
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
			this.db.exec({ sql: 'DELETE FROM blocks WHERE page = ?', bind: [id] })
			blocks.forEach((b, pos) =>
				this.db.exec({
					sql: 'INSERT INTO blocks (id, page, pos, type, text) VALUES (?, ?, ?, ?, ?)',
					bind: [b.id, id, pos, b.type, b.text],
				}),
			)
		})
	}

	/** Pages whose text has `query` in it (not in the trash), with the text around it. */
	search(query: string, limit = 20): PageHit[] {
		const q = query.trim().toLowerCase()
		if (!q) return []
		const rows = this.db.selectObjects(
			`SELECT b.page AS id, b.text AS text FROM blocks b JOIN pages p ON p.id = b.page
			 WHERE p.trashed IS NULL AND instr(lower(b.text), ?) > 0 ORDER BY p.modified DESC LIMIT ?`,
			[q, limit * 4],
		) as { id: string; text: string }[]
		const hits = new Map<string, PageHit>()
		for (const r of rows) {
			if (hits.has(r.id)) continue
			const at = r.text.toLowerCase().indexOf(q)
			const from = Math.max(0, at - 40)
			hits.set(r.id, {
				id: r.id,
				snippet: (from > 0 ? '…' : '') + r.text.slice(from, at + q.length + 60).trim(),
			})
			if (hits.size >= limit) break
		}
		return [...hits.values()]
	}
}

/**
 * The blocks of an editor document (ProseMirror JSON), outermost first, each with its id (the
 * kit's block-ids) and its text. Blocks without an id (inline content, a page's own wrapper) are
 * walked through, not listed.
 */
export function blocksOf(doc: unknown): BlockRow[] {
	type J = {
		type?: string
		attrs?: { id?: unknown }
		text?: string
		content?: J[]
	}
	const out: BlockRow[] = []
	const text = (n: J): string => (n.text ?? '') + (n.content ?? []).map((c) => (c.type === 'text' || !c.attrs?.id ? text(c) : '')).join('')
	const walk = (n: J) => {
		const id = n.attrs?.id
		if (typeof id === 'string' && id) out.push({ id, type: n.type ?? '', text: text(n) })
		for (const c of n.content ?? []) if (c.type !== 'text') walk(c)
	}
	if (doc && typeof doc === 'object') walk(doc as J)
	return out
}
