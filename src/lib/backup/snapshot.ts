/**
 * A backup snapshot of a vault's database, without its images, recordings and other files: those
 * are written once each to the backup folder's `media`, named by the SHA-256 of their bytes. A
 * snapshot is a whole database, so any one restores on its own; only the media is shared.
 *
 * Media is in a vault in two ways, and both come out:
 * - Files kept as bytes (a recording, an attachment): the row's bytes go, and `backup_media` in
 *   the snapshot says which row had which hash.
 * - Pictures kept in a page's text as `data:` addresses, as the editor keeps them: each address
 *   keeps its start and has its bytes replaced by `parasol-media:<hash>`; `backup_inline` lists the hashes.
 *
 * The search index stays out (blocks/search-index.ts): it is made again when the backup is opened. So do
 * sync's tables (sync/vault-sync.ts): what's put back is a workspace of its own.
 *
 * Runs on the vault's open database, in its worker (sqlite-worker.ts); the tests run it in Node.
 */
import type { Database } from '@sqlite.org/sqlite-wasm'
import { isSearchTable } from '../blocks/search-index'
import { isSyncTable } from '../sync/tables'

/** The tables that hold file bytes: the column that changes when a row's bytes do, and the row's file name. */
const BLOB_TABLES = [
	{ table: 'entries', stamp: 'modified', name: 'path' },
	{ table: 'files', stamp: 'created', name: 'name' },
] as const

/** A row that holds bytes. `key` changes when its bytes do, so a hash is worked out once per version. */
export type BlobRow = { table: string; id: string; name: string; key: string }
/** A snapshot's media: the row, and its bytes' hash. */
export type MediaRef = { table: string; id: string; name: string; hash: string }
/** A row whose text holds `data:` pictures, by column. `key` changes when the text does. */
export type TextRow = { table: string; column: string; rowid: number; key: string }
/** A picture taken out of a text: its hash, and the start of its address (`data:image/png;base64,`). */
export type Inline = { hash: string; head: string }
/** A row's text with its pictures taken out, and the pictures. */
export type StrippedText = { text: string; media: Inline[] }

const MARK = 'parasol-media:'
/** A `data:` address worth taking out: base64, and at least a kilobyte of it. */
const DATA_URL = /(data:[a-z0-9.+-]+\/[a-z0-9.+-]+(?:;[a-z0-9=.+-]+)*;base64,)([A-Za-z0-9+/]{1024,}={0,2})/gi
const MARKED = /parasol-media:([0-9a-f]{64})/g
const EXT: Record<string, string> = { 'image/png': '.png', 'image/jpeg': '.jpg', 'image/gif': '.gif', 'image/webp': '.webp', 'image/avif': '.avif', 'image/svg+xml': '.svg', 'audio/mp4': '.m4a', 'audio/mpeg': '.mp3', 'audio/webm': '.webm', 'video/mp4': '.mp4', 'application/pdf': '.pdf' }
/** A file name for a picture taken out of a text, from its address's type. */
export const inlineName = (head: string) => `image${EXT[/^data:([^;]+)/.exec(head)?.[1].toLowerCase() ?? ''] ?? ''}`

function fromBase64(b64: string): Uint8Array {
	const bin = atob(b64)
	const out = new Uint8Array(bin.length)
	for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
	return out
}
export function toBase64(bytes: Uint8Array): string {
	let bin = ''
	for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
	return btoa(bin)
}

/** Takes the `data:` pictures out of a text. `keep` gets each picture's bytes, to write to the media folder. */
export async function stripText(text: string, keep?: (hash: string, head: string, bytes: Uint8Array) => void): Promise<StrippedText> {
	const media: Inline[] = []
	const parts: string[] = []
	let at = 0
	for (const m of text.matchAll(DATA_URL)) {
		const bytes = fromBase64(m[2])
		// Only what comes back the same: an address written another way stays in the text.
		if (toBase64(bytes) !== m[2]) continue
		const hash = await sha256(bytes)
		keep?.(hash, m[1], bytes)
		media.push({ hash, head: m[1] })
		// The address keeps its start (its type); only its bytes go.
		parts.push(text.slice(at, m.index), m[1], MARK, hash)
		at = m.index + m[0].length
	}
	parts.push(text.slice(at))
	return { text: parts.join(''), media }
}

const columnsOf = (db: Database, table: string, schema = 'main') => db.selectObjects(`PRAGMA ${schema}.table_info("${table}")`) as { name: string; type: string; notnull: number }[]
const OURS = new Set(['backup_media', 'backup_inline'])

/**
 * Every row whose text holds a `data:` picture. A row's key holds what changes when its text does
 * (`modified`, or a version's page and time); a table with neither is read every time (`run`).
 */
export function textRows(db: Database, run: string, mark = ';base64,'): TextRow[] {
	const rows: TextRow[] = []
	for (const table of tablesOf(db)) {
		if (OURS.has(table) || isSearchTable(table) || isSyncTable(table)) continue
		const cols = columnsOf(db, table)
		const stamp = cols.some((c) => c.name === 'modified') ? '"modified"' : table === 'versions' ? `"page" || '@' || "at"` : `'${run}'`
		for (const c of cols) {
			if (c.type.toUpperCase() !== 'TEXT') continue
			const found = db.selectObjects(`SELECT rowid AS r, length("${c.name}") AS n, ${stamp} AS s FROM "${table}" WHERE "${c.name}" LIKE ?`, [`%${mark}%`]) as { r: number; n: number; s: string | number }[]
			for (const f of found) rows.push({ table, column: c.name, rowid: f.r, key: `${table}:${c.name}:${f.r}:${f.n}:${f.s}` })
		}
	}
	return rows
}

export const readText = (db: Database, table: string, column: string, rowid: number): string => db.selectValue(`SELECT "${column}" FROM "${table}" WHERE rowid = ?`, [rowid]) as string

const tablesOf = (db: Database, schema = 'main') => db.selectValues(`SELECT name FROM ${schema}.sqlite_master WHERE type = 'table'`) as string[]

/** Every row of the vault that holds bytes. */
export function blobRows(db: Database): BlobRow[] {
	const have = new Set(tablesOf(db))
	const rows: BlobRow[] = []
	for (const t of BLOB_TABLES) {
		if (!have.has(t.table)) continue
		const found = db.selectObjects(`SELECT id, ${t.name} AS name, size, ${t.stamp} AS stamp FROM ${t.table} WHERE data IS NOT NULL AND length(data) > 0`) as { id: string; name: string; size: number; stamp: number }[]
		for (const r of found) rows.push({ table: t.table, id: r.id, name: r.name, key: `${t.table}:${r.id}:${r.size}:${r.stamp}` })
	}
	return rows
}

/** What a copy says when a row changed after its hash was worked out: the caller works it out again. */
export const CHANGED = 'The vault changed while the backup was being made'

export const readBlob = (db: Database, table: string, id: string): Uint8Array => {
	if (!BLOB_TABLES.some((t) => t.table === table)) throw new Error(`No files in ${table}`)
	return db.selectValue(`SELECT data FROM ${table} WHERE id = ?`, [id]) as Uint8Array
}

export async function sha256(bytes: Uint8Array): Promise<string> {
	const digest = await crypto.subtle.digest('SHA-256', bytes as BufferSource)
	return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

/**
 * The database as a snapshot: a copy with every row's bytes taken out and listed in `backup_media`.
 * `hashOf` gives a row's hash by its key; every row of `blobRows` must have one. `exportSchema`
 * turns an attached database into its file's bytes (sqlite3_js_db_export). Nothing awaits, so
 * the copy is of one moment.
 */
export function strippedCopy(
	db: Database,
	hashOf: (key: string) => string | undefined,
	exportSchema: (schema: string) => Uint8Array,
	texts: { run: string; of: (key: string) => StrippedText | undefined } = { run: '', of: () => undefined },
): { bytes: Uint8Array; media: MediaRef[]; inline: Inline[] } {
	const rows = blobRows(db)
	const media: MediaRef[] = rows.map((r) => {
		const hash = hashOf(r.key)
		if (!hash) throw new Error(CHANGED)
		return { table: r.table, id: r.id, name: r.name, hash }
	})
	// The rows whose text has pictures to take out, each with its text ready.
	const stripped = textRows(db, texts.run).map((r) => {
		const got = texts.of(r.key)
		if (!got) throw new Error(CHANGED)
		return { ...r, ...got }
	})
	const inline = new Map<string, string>()
	for (const s of stripped) for (const m of s.media) inline.set(m.hash, m.head)
	db.exec("ATTACH ':memory:' AS snap")
	try {
		db.exec('CREATE TABLE snap.backup_rows (t TEXT NOT NULL, c TEXT NOT NULL, r INTEGER NOT NULL, PRIMARY KEY (t, c, r))')
		for (const s of stripped) db.exec({ sql: 'INSERT INTO snap.backup_rows (t, c, r) VALUES (?, ?, ?)', bind: [s.table, s.column, s.rowid] })
		const objects = (db.selectObjects("SELECT type, name, sql FROM main.sqlite_master WHERE name NOT LIKE 'sqlite_%' AND sql IS NOT NULL") as { type: string; name: string; sql: string }[]).filter((o) => !isSearchTable(o.name) && !isSyncTable(o.name))
		const odd = objects.find((o) => (o.type !== 'table' && o.type !== 'index') || /^CREATE VIRTUAL/i.test(o.sql))
		if (odd) throw new Error(`The backup can’t copy ${odd.name}`)
		for (const o of objects.filter((x) => x.type === 'table')) {
			db.exec(o.sql.replace(/^CREATE TABLE\s+/i, 'CREATE TABLE snap.'))
			const cols = columnsOf(db, o.name)
			const blob = BLOB_TABLES.some((t) => t.table === o.name)
			const taken = new Set(stripped.filter((s) => s.table === o.name).map((s) => s.column))
			const names = cols.map((c) => `"${c.name}"`).join(', ')
			// A row's bytes go: empty where the column must hold something, else nothing. A text with pictures is left out here and put in below, without them.
			const values = cols
				.map((c) => {
					if (blob && c.name === 'data') return c.notnull ? "CASE WHEN data IS NULL THEN NULL ELSE x'' END" : 'NULL'
					if (taken.has(c.name)) return `CASE WHEN EXISTS (SELECT 1 FROM snap.backup_rows b WHERE b.t = '${o.name}' AND b.c = '${c.name}' AND b.r = main."${o.name}".rowid) THEN '' ELSE "${c.name}" END`
					return `"${c.name}"`
				})
				.join(', ')
			db.exec(`INSERT INTO snap."${o.name}" (rowid, ${names}) SELECT rowid, ${values} FROM main."${o.name}"`)
		}
		for (const s of stripped) db.exec({ sql: `UPDATE snap."${s.table}" SET "${s.column}" = ? WHERE rowid = ?`, bind: [s.text, s.rowid] })
		db.exec('DROP TABLE snap.backup_rows')
		db.exec('CREATE TABLE snap.backup_inline (hash TEXT PRIMARY KEY, head TEXT NOT NULL)')
		for (const [hash, head] of inline) db.exec({ sql: 'INSERT INTO snap.backup_inline (hash, head) VALUES (?, ?)', bind: [hash, head] })
		for (const o of objects.filter((x) => x.type === 'index')) db.exec(o.sql.replace(/^CREATE (UNIQUE\s+)?INDEX\s+/i, (_m, u: string | undefined) => `CREATE ${u ?? ''}INDEX snap.`))
		db.exec('CREATE TABLE snap.backup_media (tbl TEXT NOT NULL, id TEXT NOT NULL, hash TEXT NOT NULL, PRIMARY KEY (tbl, id))')
		for (const m of media) db.exec({ sql: 'INSERT INTO snap.backup_media (tbl, id, hash) VALUES (?, ?, ?)', bind: [m.table, m.id, m.hash] })
		// The table dropped above leaves empty pages: out they go.
		db.exec('VACUUM snap')
		return { bytes: exportSchema('snap'), media, inline: [...inline].map(([hash, head]) => ({ hash, head })) }
	} finally {
		db.exec('DETACH snap')
	}
}

/** What a restored snapshot still needs from the media folder: each row, and its bytes' hash. Empty for a whole backup. */
export function mediaWanted(db: Database): { table: string; id: string; hash: string }[] {
	if (!tablesOf(db).includes('backup_media')) return []
	return (db.selectObjects('SELECT tbl, id, hash FROM backup_media') as { tbl: string; id: string; hash: string }[]).map((r) => ({ table: r.tbl, id: r.id, hash: r.hash }))
}

/** A text with these pictures put back, as base64 by hash. Any other `parasol-media:` in it is the text's own. */
export const fillText = (text: string, pictures: ReadonlyMap<string, string>) => text.replace(MARKED, (whole, hash: string) => pictures.get(hash) ?? whole)

/** Puts a row's bytes back. */
export function putMedia(db: Database, table: string, id: string, bytes: Uint8Array) {
	if (!BLOB_TABLES.some((t) => t.table === table)) return
	db.exec({ sql: `UPDATE ${table} SET data = ? WHERE id = ?`, bind: [bytes, id] })
}

/** The pictures a restored snapshot's texts still need from the media folder, by hash. */
export function inlineWanted(db: Database): string[] {
	if (!tablesOf(db).includes('backup_inline')) return []
	return db.selectValues('SELECT hash FROM backup_inline') as string[]
}

/** Puts the pictures back in the texts, as the `data:` addresses they were. Says how many the folder didn't have. */
export function fillInline(db: Database, got: Map<string, Uint8Array | null>): number {
	if (!tablesOf(db).includes('backup_inline')) return 0
	const ours = new Set(db.selectValues('SELECT hash FROM backup_inline') as string[])
	const urls = new Map<string, string>()
	const missing = new Set<string>()
	for (const r of textRows(db, '', MARK)) {
		const text = readText(db, r.table, r.column, r.rowid).replace(MARKED, (whole, hash: string) => {
			if (!ours.has(hash)) return whole
			const bytes = got.get(hash)
			if (!bytes) return missing.add(hash), whole
			if (!urls.has(hash)) urls.set(hash, toBase64(bytes))
			return urls.get(hash)!
		})
		db.exec({ sql: `UPDATE "${r.table}" SET "${r.column}" = ? WHERE rowid = ?`, bind: [text, r.rowid] })
	}
	return missing.size
}

/** The snapshot is a whole vault again. */
export const mediaDone = (db: Database) => db.exec('DROP TABLE IF EXISTS backup_media; DROP TABLE IF EXISTS backup_inline')
