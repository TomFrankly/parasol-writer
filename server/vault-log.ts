/**
 * One workspace on the server: its items, each with the number of its last change
 * (src/lib/sync/protocol.ts). Runs on a Durable Object's own SQLite (server/vault-object.ts), and in
 * the tests on SQLite in Node.
 *
 * A query is billed for every row it reads, so each one here goes by a key or an index.
 */
import { BATCH, BATCH_ITEMS, HASH, KEY, MOST_VALUE, type Change, type Item, type Pulled, type Pushed } from '../src/lib/sync/protocol'

/** The part of a Durable Object's storage this needs. */
export type Storage = {
	sql: { exec(query: string, ...bind: (string | number | null)[]): { toArray(): Record<string, unknown>[] } }
	transactionSync<T>(run: () => T): T
}

/** A row holds at most 2 MB, and a character is up to 3 bytes: longer values go on in `parts`. */
const PART = 600_000
export class BadChange extends Error {}

/** `text` in pieces of at most PART characters, never cut inside a pair that makes one character. */
function pieces(text: string): string[] {
	const out: string[] = []
	for (let at = 0; at < text.length; ) {
		let end = Math.min(at + PART, text.length)
		const last = text.charCodeAt(end - 1)
		if (end < text.length && last >= 0xd800 && last < 0xdc00) end--
		out.push(text.slice(at, end))
		at = end
	}
	return out
}

type Row = { key: string; seq: number; by: string; value: string | null; parts: number; media: string | null; size: number }

export class VaultLog {
	constructor(private storage: Storage) {}

	private rows<T>(query: string, ...bind: (string | number | null)[]): T[] {
		return this.storage.sql.exec(query, ...bind).toArray() as T[]
	}

	/** Makes the workspace. Until then, and after it's deleted, it doesn't exist (`exists`). */
	create() {
		this.storage.transactionSync(() => {
			for (const sql of [
				'CREATE TABLE IF NOT EXISTS state (id INTEGER PRIMARY KEY CHECK (id = 1), seq INTEGER NOT NULL)',
				'CREATE TABLE IF NOT EXISTS items (key TEXT PRIMARY KEY, seq INTEGER NOT NULL, by TEXT NOT NULL, value TEXT, parts INTEGER NOT NULL, media TEXT, size INTEGER NOT NULL) WITHOUT ROWID',
				'CREATE UNIQUE INDEX IF NOT EXISTS items_seq ON items (seq)',
				'CREATE TABLE IF NOT EXISTS parts (key TEXT NOT NULL, n INTEGER NOT NULL, value TEXT NOT NULL, PRIMARY KEY (key, n)) WITHOUT ROWID',
				'CREATE TABLE IF NOT EXISTS media (hash TEXT PRIMARY KEY, size INTEGER NOT NULL) WITHOUT ROWID',
				'INSERT OR IGNORE INTO state (id, seq) VALUES (1, 0)',
			])
				this.storage.sql.exec(sql)
		})
	}
	exists(): boolean {
		return this.rows("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'state'").length > 0
	}
	seq(): number {
		return this.rows<{ seq: number }>('SELECT seq FROM state WHERE id = 1')[0].seq
	}

	private whole(r: Row): Item {
		let value = r.value
		if (r.parts) value += this.rows<{ value: string }>('SELECT value FROM parts WHERE key = ? ORDER BY n', r.key).map((p) => p.value).join('')
		return { key: r.key, seq: r.seq, value, ...(r.media && { media: JSON.parse(r.media) as string[] }) }
	}

	/** Takes a device's changes, all or none (a bad one throws). One made from an older item than the server's is refused, with the server's. */
	push(device: string, changes: Change[]): Pushed {
		if (!Array.isArray(changes) || changes.length > BATCH_ITEMS) throw new BadChange('Too many changes at once.')
		for (const c of changes) {
			if (typeof c?.key !== 'string' || !KEY.test(c.key) || !Number.isInteger(c.base) || c.base < 0) throw new BadChange('A change without a key.')
			if (c.value !== null && (typeof c.value !== 'string' || c.value.length > MOST_VALUE)) throw new BadChange(`${c.key} is too long to sync.`)
			if (c.media !== undefined && (!Array.isArray(c.media) || !c.media.every((h) => typeof h === 'string' && HASH.test(h)))) throw new BadChange(`${c.key} names a file that can’t be one.`)
		}
		return this.storage.transactionSync(() => {
			const from = this.seq()
			let seq = from
			const done: Pushed['done'] = []
			const refused: Item[] = []
			for (const c of changes) {
				const now = this.rows<Row>('SELECT * FROM items WHERE key = ?', c.key)[0]
				if (now && now.seq !== c.base) {
					// The same as the server has (sent twice, as the answer was lost): done already.
					const have = this.whole(now)
					if (have.value === c.value) done.push({ key: c.key, seq: now.seq })
					else refused.push(now.by === device ? { key: c.key, seq: now.seq, value: null, mine: true } : have)
					continue
				}
				// Deleted before the server ever had it.
				if (!now && c.value === null) {
					done.push({ key: c.key, seq: 0 })
					continue
				}
				const [first = '', ...more] = c.value === null ? [] : pieces(c.value)
				if (now?.parts) this.storage.sql.exec('DELETE FROM parts WHERE key = ?', c.key)
				more.forEach((p, n) => this.storage.sql.exec('INSERT INTO parts (key, n, value) VALUES (?, ?, ?)', c.key, n, p))
				this.storage.sql.exec(
					'INSERT INTO items (key, seq, by, value, parts, media, size) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7) ON CONFLICT (key) DO UPDATE SET seq = ?2, by = ?3, value = ?4, parts = ?5, media = ?6, size = ?7',
					c.key, ++seq, device, c.value === null ? null : first, more.length, c.media?.length ? JSON.stringify(c.media) : null, c.value?.length ?? 0,
				)
				done.push({ key: c.key, seq })
			}
			if (seq !== from) this.storage.sql.exec('UPDATE state SET seq = ? WHERE id = 1', seq)
			return { done, refused, seq }
		})
	}

	/** Every item changed after `since`, oldest change first, as many as fit in one answer. `whole` sends the device its own changes' values too. */
	pull(device: string, since: number, whole = false): Pulled {
		const heads = this.rows<{ key: string; by: string; size: number; seq: number }>('SELECT key, by, size, seq FROM items WHERE seq > ? ORDER BY seq LIMIT ?', since, BATCH_ITEMS + 1)
		const items: Item[] = []
		let size = 0
		for (const h of heads.slice(0, BATCH_ITEMS)) {
			const mine = !whole && h.by === device
			if (!mine && items.length && size + h.size > BATCH) break
			if (mine) items.push({ key: h.key, seq: h.seq, value: null, mine: true })
			else {
				size += h.size
				items.push(this.whole(this.rows<Row>('SELECT * FROM items WHERE key = ?', h.key)[0]))
			}
		}
		return { items, seq: this.seq(), more: items.length < heads.length }
	}

	/** Which of these files the workspace doesn't have yet. */
	missing(hashes: string[]): string[] {
		return hashes.filter((h) => !this.rows('SELECT 1 FROM media WHERE hash = ?', h).length)
	}
	addMedia(hash: string, size: number) {
		this.storage.sql.exec('INSERT OR REPLACE INTO media (hash, size) VALUES (?, ?)', hash, size)
	}
	media(): { media: number; mediaSize: number } {
		const [r] = this.rows<{ n: number; size: number | null }>('SELECT count(*) AS n, sum(size) AS size FROM media')
		return { media: r.n, mediaSize: r.size ?? 0 }
	}
}
