/**
 * Full-text search for a vault's notes and pages: SQLite's FTS5, in the vault's own database.
 *
 * - `search_notes`: one row per note (a database's record) or page (`db` is '' for one), with what
 *   it was called and when it had last changed when it was indexed.
 * - `search_index`: its words (title, tags, text), under the same rowid. It keeps no copy of the
 *   text (`content=''`): what a match shows is read from `blocks`.
 *
 * Everything here comes from the vault's other tables, so it is never backed up: it's made again
 * by `catchUp`, which indexes whatever isn't as the index has it. That covers a vault from before
 * there was an index, a restored backup, and changes made by a version that didn't have one. A
 * save indexes its own notes, and never fails because the index did.
 */
import type { Database } from '@sqlite.org/sqlite-wasm'
import { around, queryWords } from '../workspace/note-search'

/** What the index is made with: a change to it makes every vault's again. */
const VERSION = '1'
/** The tables of the index, FTS5's own among them: a backup leaves them out. */
export const isSearchTable = (name: string) => name === 'search_notes' || name === 'search_words' || /^search_index(_|$)/.test(name)

/** A search match: the note's or page's id, its title, the text around what matched, and when it last changed. */
export type PageHit = { id: string; title: string; snippet: string; modified: number }
export type SearchOptions = {
	limit?: number
	/** Only the notes in this database (a folder's id), or with this tag. */
	db?: string
	tag?: string
	/** Only pages, not databases' rows; or only the rows of folders (notes). */
	pages?: boolean
	notes?: boolean
}
export type SearchResult = { hits: PageHit[]; total: number }

type Row = { rowid: number; db: string; id: string }
type Field = { id: string; primary?: boolean; options?: { id: string; label: string }[] }
/** How a database's rows are read for the index: its name property, and its tags' labels by their ids. */
type Reader = { primary?: string; tags: Map<string, string> }

/** Writing with no spaces between words: a word typed is looked for inside the ones indexed. */
const UNSPACED = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}\p{Script=Myanmar}]/u
/** At most this many of the index's words stand in for one typed. */
const INSIDE_LIMIT = 300

/** Lower case without accents, one character for one, so a place in it is the same place in the text. */
export const fold = (s: string) => Array.from({ length: s.length }, (_, i) => s[i]!.normalize('NFD')[0]!.toLowerCase()[0] ?? s[i]!).join('')
const quote = (s: string) => `"${s.replaceAll('"', '""')}"`
const isWord = /[\p{L}\p{N}]/u

const LIVE = `((n.db = '' AND p.id IS NOT NULL AND p.trashed IS NULL) OR (n.db <> '' AND r.id IS NOT NULL AND r.trashed IS NULL AND d.id IS NOT NULL AND d.trashed IS NULL))`
const JOINED = `search_index f JOIN search_notes n ON n.rowid = f.rowid
	LEFT JOIN pages p ON n.db = '' AND p.id = n.id
	LEFT JOIN records r ON n.db <> '' AND r.db = n.db AND r.id = n.id
	LEFT JOIN pages d ON n.db <> '' AND d.id = n.db`

export class SearchIndex {
	/** The index's words, read once and kept until something is indexed. */
	private words: string[] | null = null
	/** Whether everything has been looked at since the vault opened. */
	private caught = false
	/** A write to the index failed: it is made again rather than trusted. */
	private broken = false

	constructor(private db: Database) {
		try {
			this.make()
		} catch (e) {
			this.failed(e)
		}
	}

	private get version() {
		return this.db.selectValue("SELECT value FROM meta WHERE key = 'search'") as string | undefined
	}
	/** The index's tables, made when they aren't there, or were made another way. */
	private make(again = false) {
		if (again || this.version !== VERSION) this.db.exec('DROP TABLE IF EXISTS search_words; DROP TABLE IF EXISTS search_index; DROP TABLE IF EXISTS search_notes')
		this.db.exec(`
			CREATE TABLE IF NOT EXISTS search_notes (
				rowid INTEGER PRIMARY KEY,
				db TEXT NOT NULL,
				id TEXT NOT NULL,
				title TEXT NOT NULL,
				tags TEXT NOT NULL,
				modified INTEGER NOT NULL,
				UNIQUE (db, id)
			);
			CREATE VIRTUAL TABLE IF NOT EXISTS search_index USING fts5(title, tags, text, content='', contentless_delete=1, tokenize='unicode61 remove_diacritics 2', prefix='2 3');
			CREATE VIRTUAL TABLE IF NOT EXISTS search_words USING fts5vocab(search_index, 'row');
		`)
		this.db.exec({ sql: "INSERT INTO meta (key, value) VALUES ('search', ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value", bind: [VERSION] })
		this.words = null
		this.broken = false
		this.caught = false
	}
	private failed(e: unknown) {
		console.error('Search: the index couldn’t be written, and will be made again', e)
		this.broken = true
		this.caught = false
		// Should the app close first, the next visit makes it again.
		try {
			this.db.exec("DELETE FROM meta WHERE key = 'search'")
		} catch {
			/* the save it was part of says what went wrong */
		}
	}

	/**
	 * Indexes up to `most` of the notes and pages that aren't as the index has them, and lets go of
	 * those that are gone. True while there may be more to do.
	 */
	catchUp(most = Infinity): boolean {
		if (this.broken) this.make(true)
		if (this.caught) return false
		const limit = Number.isFinite(most) ? most : -1
		const due = this.db.selectObjects(
			`SELECT * FROM (
				SELECT '' AS db, p.id AS id FROM pages p LEFT JOIN search_notes n ON n.db = '' AND n.id = p.id WHERE n.rowid IS NULL OR n.modified <> p.modified
				UNION ALL
				SELECT r.db, r.id FROM records r LEFT JOIN search_notes n ON n.db = r.db AND n.id = r.id WHERE n.rowid IS NULL OR n.modified <> r.modified
			) LIMIT ?`,
			[limit],
		) as { db: string; id: string }[]
		this.db.transaction(() => {
			const readers = new Map<string, Reader>()
			for (const d of due) this.write(d.db, d.id, readers)
			if (due.length !== most)
				for (const r of this.db.selectObjects(`SELECT n.rowid AS rowid, n.db AS db, n.id AS id FROM search_notes n
					LEFT JOIN pages p ON n.db = '' AND p.id = n.id LEFT JOIN records r ON n.db <> '' AND r.db = n.db AND r.id = n.id
					WHERE p.id IS NULL AND r.id IS NULL`) as Row[]) this.erase(r.rowid)
		})
		if (due.length === most) return true
		this.caught = true
		return false
	}

	/** Indexes a note or page again, from what the vault now has of it (gone from the index when the vault has none). */
	index(db: string, id: string, readers?: Map<string, Reader>) {
		if (this.broken) return
		try {
			this.write(db, id, readers)
		} catch (e) {
			this.failed(e)
		}
	}
	/** A database is gone, with all its rows. */
	dropDatabase(db: string) {
		if (this.broken) return
		try {
			for (const rowid of this.db.selectValues('SELECT rowid FROM search_notes WHERE db = ?', [db]) as number[]) this.erase(rowid)
		} catch (e) {
			this.failed(e)
		}
	}
	/** A database's properties changed: rows are indexed again when their name is another property, or a tag of theirs has a new label. */
	relabel(db: string, before: readonly Field[], after: readonly Field[]) {
		if (this.broken) return
		try {
			const was = readerOf(before)
			const is = readerOf(after)
			const readers = new Map([[db, is]])
			const all = was.primary !== is.primary
			const changed = [...was.tags].filter(([id, label]) => is.tags.get(id) !== label).map(([id]) => id)
			const rows = new Set<string>()
			if (all) for (const id of this.db.selectValues('SELECT id FROM records WHERE db = ?', [db]) as string[]) rows.add(id)
			else for (const tag of changed) for (const id of this.db.selectValues('SELECT id FROM records WHERE db = ? AND instr(vals, ?) > 0', [db, JSON.stringify(tag)]) as string[]) rows.add(id)
			for (const id of rows) this.write(db, id, readers)
		} catch (e) {
			this.failed(e)
		}
	}

	private erase(rowid: number) {
		this.db.exec({ sql: 'DELETE FROM search_index WHERE rowid = ?', bind: [rowid] })
		this.db.exec({ sql: 'DELETE FROM search_notes WHERE rowid = ?', bind: [rowid] })
		this.words = null
	}
	private write(db: string, id: string, readers = new Map<string, Reader>()): void {
		const had = this.db.selectValue('SELECT rowid FROM search_notes WHERE db = ? AND id = ?', [db, id]) as number | undefined
		let title: string
		let tags = ''
		let modified: number
		if (db) {
			const r = this.db.selectObject('SELECT vals, modified FROM records WHERE db = ? AND id = ?', [db, id]) as { vals: string; modified: number } | undefined
			if (!r) return void (had !== undefined && this.erase(had))
			let read = readers.get(db)
			if (!read) {
				const raw = this.db.selectValue('SELECT value FROM kept WHERE key = ?', [`db:${db}`]) as string | undefined
				readers.set(db, (read = readerOf(raw ? ((JSON.parse(raw) as { fields?: Field[] }).fields ?? []) : [])))
			}
			const vals = JSON.parse(r.vals) as Record<string, unknown>
			const name = read.primary ? vals[read.primary] : ''
			title = typeof name === 'string' ? name : ''
			const own = Array.isArray(vals.tags) ? vals.tags : []
			tags = own.map((t) => read.tags.get(String(t)) ?? String(t)).join('\n')
			modified = r.modified
		} else {
			const p = this.db.selectObject('SELECT title, modified FROM pages WHERE id = ?', [id]) as { title: string; modified: number } | undefined
			if (!p) return void (had !== undefined && this.erase(had))
			title = p.title
			modified = p.modified
		}
		const text = (this.db.selectValues('SELECT text FROM blocks WHERE page = ? ORDER BY pos', [db ? `${db}/${id}` : id]) as string[]).join('\n')
		if (had !== undefined) this.db.exec({ sql: 'DELETE FROM search_index WHERE rowid = ?', bind: [had] })
		// A tag is kept between line breaks, to be looked up whole.
		this.db.exec({
			sql: 'INSERT INTO search_notes (rowid, db, id, title, tags, modified) VALUES (?1, ?2, ?3, ?4, ?5, ?6) ON CONFLICT (db, id) DO UPDATE SET title = ?4, tags = ?5, modified = ?6',
			bind: [had ?? null, db, id, title, tags && `\n${tags.toLowerCase()}\n`, modified],
		})
		const rowid = had ?? (this.db.selectValue('SELECT rowid FROM search_notes WHERE db = ? AND id = ?', [db, id]) as number)
		this.db.exec({ sql: 'INSERT INTO search_index (rowid, title, tags, text) VALUES (?, ?, ?, ?)', bind: [rowid, title, tags, text] })
		this.words = null
	}

	/** The index's words that have `word` inside them, the shortest first. */
	private inside(word: string): string[] {
		this.words ??= this.db.selectValues('SELECT term FROM search_words') as string[]
		return this.words
			.filter((w) => w.includes(word))
			.sort((a, b) => a.length - b.length)
			.slice(0, INSIDE_LIMIT)
	}
	/** What FTS5 is asked for the words typed: each has to be there, as a word's start (`within`: or anywhere in one). */
	private match(words: string[], within: boolean): string {
		return words
			.map((w) => {
				// A word that ends in a sign ("C++", "hello,") is whole.
				const start = `${quote(w)}${isWord.test(w.at(-1)!) ? '*' : ''}`
				if (!within && !UNSPACED.test(w)) return start
				const more = /^[\p{L}\p{N}\p{M}]+$/u.test(w) ? this.inside(fold(w)) : []
				return more.length ? `(${[start, ...more.map(quote)].join(' OR ')})` : start
			})
			.join(' AND ')
	}

	/**
	 * The notes and pages with every word of `query` in their title, tags or text: those named so
	 * first, then those whose name starts so, those with all of it in the title, then the best matches. A word counts from its
	 * start; when nothing has it so, from inside words too. "Quotes" keep words together.
	 */
	search(query: string, options: SearchOptions = {}): SearchResult {
		try {
			return this.find(query, options)
		} catch (e) {
			// A damaged index is made again, once: everything in it is in the vault's other tables.
			this.failed(e)
			return this.find(query, options)
		}
	}
	private find(query: string, { limit = 50, db, tag, pages, notes }: SearchOptions): SearchResult {
		const words = queryWords(query).filter((w) => isWord.test(w))
		if (!words.length) return { hits: [], total: 0 }
		while (this.catchUp());
		const where = [LIVE]
		const only: string[] = []
		if (pages) where.push("n.db = ''")
		if (notes) where.push("json_extract(d.extra, '$.folder') = 1")
		if (db) where.push('n.db = ?'), only.push(db)
		if (tag) where.push('instr(n.tags, ?) > 0'), only.push(`\n${tag.toLowerCase()}\n`)
		const count = (m: string) => this.db.selectValue(`SELECT count(*) FROM ${JOINED} WHERE search_index MATCH ? AND ${where.join(' AND ')}`, [m, ...only]) as number
		let match = this.match(words, false)
		let total = count(match)
		if (!total) total = count((match = this.match(words, true)))
		if (!total) return { hits: [], total }
		const rows = this.db.selectObjects(
			`SELECT n.db AS db, n.id AS id, n.title AS title, coalesce(p.modified, r.modified) AS modified FROM ${JOINED}
			 WHERE search_index MATCH ? AND ${where.join(' AND ')}
			 ORDER BY lower(n.title) = ? DESC, instr(lower(n.title), ?) = 1 DESC, f.rowid IN (SELECT rowid FROM search_index WHERE search_index MATCH ?) DESC, bm25(search_index, 10, 6, 1), modified DESC LIMIT ?`,
			[match, ...only, query.trim().toLowerCase(), query.trim().toLowerCase(), `{title} : (${match})`, limit],
		) as { db: string; id: string; title: string; modified: number }[]
		return { hits: rows.map((r) => ({ id: r.db ? `${r.db}/${r.id}` : r.id, title: r.title, snippet: this.snippet(r.db ? `${r.db}/${r.id}` : r.id, words), modified: r.modified })), total }
	}

	/** The text around the words: the block with them side by side as typed, else one with the first of them it has, else the opening one. */
	private snippet(page: string, words: string[]): string {
		const blocks = (w: string) => this.db.selectValues('SELECT text FROM blocks WHERE page = ? AND instr(lower(text), ?) > 0 ORDER BY pos LIMIT 20', [page, w]) as string[]
		const show = (text: string, w: string) => {
			const low = fold(text)
			const at = startOf(low, fold(w))
			return at < 0 ? null : around(text.replace(/\s/g, ' '), at)
		}
		const tries = words.length > 1 ? [words.join(' '), ...words] : words
		for (const w of tries) {
			const found = blocks(w)
			const best = found.find((t) => atStart(fold(t), fold(w))) ?? found[0]
			const text = best && show(best, w)
			if (text) return text
		}
		// SQLite's lower() knows only plain letters: a word with others is looked for here.
		const opening = this.db.selectValues("SELECT text FROM blocks WHERE page = ? AND text <> '' ORDER BY pos LIMIT 300", [page]) as string[]
		for (const w of tries)
			for (const t of opening) {
				const text = show(t, w)
				if (text) return text
			}
		return around((opening[0] ?? '').replace(/\s/g, ' '), 0)
	}
}

/** Where `w` starts a word of `text`, or -1. */
function atWord(text: string, w: string): number {
	for (let at = text.indexOf(w); at >= 0; at = text.indexOf(w, at + 1)) if (!at || !isWord.test(text[at - 1]!)) return at
	return -1
}
const atStart = (text: string, w: string) => atWord(text, w) >= 0
const startOf = (text: string, w: string) => (atStart(text, w) ? atWord(text, w) : text.indexOf(w))

function readerOf(fields: readonly Field[]): Reader {
	return { primary: fields.find((f) => f.primary)?.id, tags: new Map((fields.find((f) => f.id === 'tags')?.options ?? []).map((o) => [o.id, o.label])) }
}
