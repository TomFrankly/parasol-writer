/**
 * A synced workspace's own side of sync, in its database: which items changed here since the server
 * last had them, and putting in what changed elsewhere (docs/sync-plan.md). It runs beside the
 * workspace's store (blocks/page-store.ts), in the vault's worker, and in tests in Node. It never
 * talks to the server itself: the main tab does (engine.svelte.ts).
 *
 * An item is one small part of the workspace, so two devices rarely change the same one:
 * - `page:<id>` a page or folder's place, name and icon; `doc:<id>` a page's text
 * - `db:<id>` a folder's or database's properties; `kept:views:<id>` its views; `order:<id>` its rows' order
 * - `rec:<db>/<id>` a note's properties, and whether it's in the Trash; `text:<db>/<id>` its text
 * - `ver:<page>@<time>` a snapshot in Page History (the rest of the history stays on each device)
 * - `file:<id>` a recording or other file: what it is, and the hash of its bytes; `setting:<key>`
 *
 * Changes are noted by triggers on the store's tables, in the same transaction as each change, so
 * no way of writing can be forgotten, and closing the app in the middle loses nothing. The triggers
 * are temporary: they're made each time the workspace opens, and a backup never holds them. The
 * first change to an item also keeps what it was (`was`): what the server has, to put two versions
 * together from.
 */
import type { Database } from '@sqlite.org/sqlite-wasm'
import { fillText, sha256, stripText, toBase64 } from '../backup/snapshot'
import { blocksOf, type PageStore } from '../blocks/page-store'
import { merge3, same } from './merge'
import { BATCH, BATCH_ITEMS, MOST_FILE, MOST_VALUE, type Change, type Item, type Pushed } from './protocol'
import { forgetSync } from './tables'

/** `waiting`: how many changes the server doesn't have yet. */
export type SyncState = { id: string; device: string; seq: number; waiting: number }
/** A text changed here and elsewhere: the main tab puts them together (merge-text.ts) and hands the result to `settle`. */
export type TextConflict = { key: string; seq: number; base: unknown; mine: unknown; theirs: unknown; mineAt: number; theirsAt: number }
/** What putting items in did: the items that changed here, texts to put together, and whether the device has to ask for its own changes too. */
export type Taken = { changed: string[]; conflicts: TextConflict[]; again: boolean }
export type Skipped = { key: string; why: string }

/** What `was` and an item's value are made of, from a row (`NEW` and `OLD` in a trigger). */
const PAGE = (r: string) => `json_object('parent', ${r}parent, 'ord', ${r}ord, 'kind', ${r}kind, 'title', ${r}title, 'trashed', ${r}trashed, 'extra', json(${r}extra), 'created', ${r}created)`
const REC = (r: string) => `json_object('vals', json(${r}vals), 'trashed', ${r}trashed, 'created', ${r}created)`
type PageValue = { parent: string | null; ord: string; kind: string; title: string; trashed: number | null; extra: unknown; created: number; m?: number }
type RecValue = { vals: Record<string, unknown>; trashed: number | null; created: number; m?: number }
type VersionValue = { title: string; label: string | null; doc: unknown }
type FileValue = { name: string; type: string; size: number; created: number; hash: string }

/** The order items go up in, so what another device needs first is there first: folders, then notes, then their texts. */
const RANK = `CASE substr(key, 1, instr(key, ':') - 1) WHEN 'setting' THEN 0 WHEN 'db' THEN 1 WHEN 'page' THEN 2 WHEN 'kept' THEN 3 WHEN 'rec' THEN 4 WHEN 'order' THEN 5 WHEN 'doc' THEN 6 WHEN 'text' THEN 7 WHEN 'ver' THEN 8 ELSE 9 END`

const split = (key: string): [string, string] => [key.slice(0, key.indexOf(':')), key.slice(key.indexOf(':') + 1)]
/** A row's database and id, from `<db>/<id>`. */
const rowOf = (rest: string): [string, string] => [rest.slice(0, rest.indexOf('/')), rest.slice(rest.indexOf('/') + 1)]
const versionOf = (rest: string): [string, number] => [rest.slice(0, rest.lastIndexOf('@')), Number(rest.slice(rest.lastIndexOf('@') + 1))]
const isText = (kind: string) => kind === 'text' || kind === 'doc'

export class VaultSync {
	private db: Database
	/** The changes on their way up: what each was as it was read, for when the server has them. */
	private going = new Map<string, { n: number; was: string | null }>()
	/** Pictures taken out of texts on their way up, and files' ids, by hash: asked for when the server hasn't got them. */
	private bytes = new Map<string, Uint8Array | { file: string }>()
	/** Pictures for texts on their way in, as base64 by hash. */
	private pictures = new Map<string, string>()

	constructor(private store: PageStore) {
		this.db = store.db
		if (this.id) this.start()
	}
	private get id() {
		return this.store.meta('sync-id')
	}
	private one<T>(sql: string, bind: (string | number | null)[] = []) {
		return this.db.selectValue(sql, bind.length ? bind : undefined) as T | undefined
	}
	private row<T>(sql: string, bind: (string | number | null)[] = []) {
		return this.db.selectObject(sql, bind) as T | undefined
	}
	private run(sql: string, bind: (string | number | null | Uint8Array)[] = []) {
		this.db.exec({ sql, bind: bind.length ? bind : undefined })
	}

	state(): SyncState | null {
		const id = this.id
		if (!id) return null
		return { id, device: this.store.meta('sync-device')!, seq: Number(this.store.meta('sync-seq')), waiting: this.one<number>('SELECT count(*) FROM sync_dirty')! }
	}

	/** Turns sync on. `id` is the workspace's on the server; with `join` this copy starts from what's there, else everything in it goes up. */
	turnOn(id: string, join = false): SyncState {
		if (!this.id)
			this.db.transaction(() => {
				this.store.setMeta('sync-id', id)
				this.store.setMeta('sync-device', crypto.randomUUID())
				this.store.setMeta('sync-seq', '0')
				this.start()
				if (join) return
				const all = [
					"SELECT 'page:' || id FROM pages",
					"SELECT 'doc:' || id FROM pages WHERE doc IS NOT NULL",
					"SELECT 'rec:' || db || '/' || id FROM records",
					"SELECT 'text:' || db || '/' || id FROM records WHERE doc IS NOT NULL",
					"SELECT DISTINCT 'order:' || db FROM records",
					"SELECT CASE WHEN key LIKE 'db:%' THEN key ELSE 'kept:' || key END FROM kept",
					"SELECT key FROM meta WHERE key LIKE 'setting:%'",
					"SELECT 'ver:' || page || '@' || at FROM versions WHERE label IS NOT NULL",
					"SELECT 'file:' || id FROM files",
				]
				for (const sql of all) this.db.exec(`INSERT OR IGNORE INTO sync_dirty (key, n) SELECT *, 1 FROM (${sql})`)
			})
		return this.state()!
	}
	/** What this workspace is called on the server, or will be when sync is turned on: after turning it off, the same as before. */
	name(): string {
		return this.id ?? this.store.meta('sync-was') ?? this.store.meta('vault')!
	}
	/** Turns sync off: the workspace stays as it is on this device. */
	turnOff() {
		this.db.transaction(() => {
			const was = this.name()
			this.dropTriggers()
			this.db.exec('DROP TABLE IF EXISTS temp.sync_off')
			forgetSync(this.db)
			this.store.setMeta('sync-was', was)
		})
	}

	private start() {
		this.db.exec(`
			PRAGMA temp_store = MEMORY;
			CREATE TABLE IF NOT EXISTS sync_items (key TEXT PRIMARY KEY, seq INTEGER NOT NULL) WITHOUT ROWID;
			CREATE TABLE IF NOT EXISTS sync_dirty (key TEXT PRIMARY KEY, n INTEGER NOT NULL, was TEXT);
			CREATE TABLE IF NOT EXISTS sync_waiting (key TEXT PRIMARY KEY, value TEXT NOT NULL);
			CREATE TABLE IF NOT EXISTS sync_orders (db TEXT PRIMARY KEY, ids TEXT NOT NULL);
			CREATE TABLE IF NOT EXISTS sync_files (id TEXT PRIMARY KEY, hash TEXT NOT NULL);
			CREATE TEMP TABLE IF NOT EXISTS sync_off (x INTEGER);
		`)
		this.dropTriggers()
		let n = 0
		/** A trigger that notes an item changed, and keeps what it was the first time. */
		const on = (event: string, when: string, notes: [key: string, was: string, only?: string][]) =>
			this.db.exec(`CREATE TEMP TRIGGER sync_${++n} AFTER ${event} WHEN (${when}) AND NOT EXISTS (SELECT 1 FROM sync_off) BEGIN
				${notes.map(([key, was, only]) => `INSERT INTO sync_dirty (key, n, was) SELECT ${key}, 1, ${was} WHERE ${only ?? 'true'} ON CONFLICT (key) DO UPDATE SET n = n + 1;`).join('\n')}
			END`)
		const differ = (...cols: string[]) => cols.map((c) => `OLD.${c} IS NOT NEW.${c}`).join(' OR ')
		on('INSERT ON main.pages', 'true', [["'page:' || NEW.id", 'NULL'], ["'doc:' || NEW.id", 'NULL', 'NEW.doc IS NOT NULL']])
		on('UPDATE ON main.pages', differ('parent', 'ord', 'kind', 'title', 'trashed', 'extra'), [["'page:' || NEW.id", PAGE('OLD.')]])
		on('UPDATE OF doc ON main.pages', differ('doc'), [["'doc:' || NEW.id", 'OLD.doc']])
		on('DELETE ON main.pages', 'true', [["'page:' || OLD.id", PAGE('OLD.')], ["'doc:' || OLD.id", 'OLD.doc', 'OLD.doc IS NOT NULL']])
		const [nr, or] = ["NEW.db || '/' || NEW.id", "OLD.db || '/' || OLD.id"]
		on('INSERT ON main.records', 'true', [[`'rec:' || ${nr}`, 'NULL'], [`'text:' || ${nr}`, 'NULL', 'NEW.doc IS NOT NULL'], ["'order:' || NEW.db", 'NULL']])
		on('UPDATE ON main.records', differ('vals', 'trashed', 'created'), [[`'rec:' || ${nr}`, REC('OLD.')]])
		on('UPDATE OF doc ON main.records', differ('doc'), [[`'text:' || ${nr}`, 'OLD.doc']])
		on('UPDATE OF pos ON main.records', differ('pos'), [["'order:' || NEW.db", 'NULL']])
		on('DELETE ON main.records', 'true', [[`'rec:' || ${or}`, REC('OLD.')], [`'text:' || ${or}`, 'OLD.doc', 'OLD.doc IS NOT NULL']])
		const kept = (r: string) => `CASE WHEN ${r}key LIKE 'db:%' THEN ${r}key ELSE 'kept:' || ${r}key END`
		on('INSERT ON main.kept', 'true', [[kept('NEW.'), 'NULL']])
		on('UPDATE ON main.kept', differ('value'), [[kept('NEW.'), 'OLD.value']])
		on('DELETE ON main.kept', 'true', [[kept('OLD.'), 'OLD.value']])
		on('INSERT ON main.meta', "NEW.key LIKE 'setting:%'", [['NEW.key', 'NULL']])
		on('UPDATE ON main.meta', "NEW.key LIKE 'setting:%' AND OLD.value IS NOT NEW.value", [['NEW.key', 'OLD.value']])
		on('INSERT ON main.versions', 'NEW.label IS NOT NULL', [["'ver:' || NEW.page || '@' || NEW.at", 'NULL']])
		on('UPDATE ON main.versions', differ('page', 'label'), [
			["'ver:' || OLD.page || '@' || OLD.at", 'NULL', 'OLD.page IS NOT NEW.page AND OLD.label IS NOT NULL'],
			["'ver:' || NEW.page || '@' || NEW.at", 'NULL', 'NEW.label IS NOT NULL'],
		])
		on('DELETE ON main.versions', 'OLD.label IS NOT NULL', [["'ver:' || OLD.page || '@' || OLD.at", 'NULL']])
		on('INSERT ON main.files', 'true', [["'file:' || NEW.id", 'NULL']])
		on('DELETE ON main.files', 'true', [["'file:' || OLD.id", 'NULL']])
	}
	private dropTriggers() {
		for (const name of this.db.selectValues("SELECT name FROM temp.sqlite_master WHERE type = 'trigger' AND name LIKE 'sync_%'") as string[]) this.db.exec(`DROP TRIGGER temp."${name}"`)
	}
	/** Runs `put` without its changes being noted as made here. */
	private quietly(put: () => void) {
		this.db.exec('INSERT INTO sync_off VALUES (1)')
		try {
			put()
		} finally {
			this.db.exec('DELETE FROM sync_off')
		}
	}

	// Going up

	/** An item as this device has it, as JSON (null: it isn't here), and what `was` would keep of it. A file's hash is filled in by `collect`. */
	private read(key: string): { value: string | null; was: string | null } {
		const [kind, rest] = split(key)
		const none: { value: string | null; was: string | null } = { value: null, was: null }
		if (kind === 'page') {
			const r = this.row<{ was: string; m: number }>(`SELECT ${PAGE('')} AS was, modified AS m FROM pages WHERE id = ?`, [rest])
			return r ? { value: JSON.stringify({ ...JSON.parse(r.was), m: r.m }), was: r.was } : none
		}
		if (kind === 'rec') {
			const r = this.row<{ was: string; m: number }>(`SELECT ${REC('')} AS was, modified AS m FROM records WHERE db = ? AND id = ?`, rowOf(rest))
			return r ? { value: JSON.stringify({ ...JSON.parse(r.was), m: r.m }), was: r.was } : none
		}
		if (isText(kind)) {
			const r = kind === 'doc' ? this.row<{ doc: string | null; m: number }>('SELECT doc, modified AS m FROM pages WHERE id = ?', [rest]) : this.row<{ doc: string | null; m: number }>('SELECT doc, modified AS m FROM records WHERE db = ? AND id = ?', rowOf(rest))
			return r?.doc ? { value: `{"m":${r.m},"doc":${r.doc}}`, was: r.doc } : none
		}
		if (kind === 'order') {
			const ids = this.db.selectValues('SELECT id FROM records WHERE db = ? AND trashed IS NULL ORDER BY pos', [rest]) as string[]
			return { value: JSON.stringify(ids), was: null }
		}
		if (kind === 'db' || kind === 'kept') {
			const value = this.one<string>('SELECT value FROM kept WHERE key = ?', [kind === 'db' ? key : rest]) ?? null
			return { value, was: value }
		}
		if (kind === 'setting') {
			const value = this.store.meta(key) ?? null
			return { value, was: value }
		}
		if (kind === 'ver') {
			const r = this.row<{ title: string; label: string; doc: string }>('SELECT title, label, doc FROM versions WHERE page = ? AND at = ? AND label IS NOT NULL', versionOf(rest))
			return r ? { value: `{"title":${JSON.stringify(r.title)},"label":${JSON.stringify(r.label)},"doc":${r.doc}}`, was: null } : none
		}
		if (kind === 'file') {
			const r = this.row<Omit<FileValue, 'hash'>>('SELECT name, type, size, created FROM files WHERE id = ?', [rest])
			return r ? { value: JSON.stringify(r), was: null } : none
		}
		return none
	}
	private seqOf(key: string) {
		return this.one<number>('SELECT seq FROM sync_items WHERE key = ?', [key]) ?? 0
	}
	private setSeq(key: string, seq: number) {
		this.run('INSERT INTO sync_items (key, seq) VALUES (?1, ?2) ON CONFLICT (key) DO UPDATE SET seq = ?2', [key, seq])
	}
	private dirty(key: string) {
		return this.row<{ n: number; was: string | null }>('SELECT n, was FROM sync_dirty WHERE key = ?', [key])
	}
	private clean(key: string) {
		this.run('DELETE FROM sync_dirty WHERE key = ?', [key])
	}
	/** Notes an item as changed here, from `was` (what the server has now). */
	private note(key: string, was: string | null) {
		this.run('INSERT INTO sync_dirty (key, n, was) VALUES (?1, 1, ?2) ON CONFLICT (key) DO UPDATE SET n = n + 1, was = ?2', [key, was])
	}

	/** The order rows were in when the server last had it says the same: rows that are new are at the end, and others only went. */
	private sameOrder(db: string, ids: string[]): boolean {
		const raw = this.one<string>('SELECT ids FROM sync_orders WHERE db = ?', [db])
		if (!raw) return false
		const now = new Set(ids)
		const known = (JSON.parse(raw) as string[]).filter((id) => now.has(id))
		return known.every((id, i) => ids[i] === id)
	}
	private setOrder(db: string, ids: string) {
		this.run('INSERT INTO sync_orders (db, ids) VALUES (?1, ?2) ON CONFLICT (db) DO UPDATE SET ids = ?2', [db, ids])
	}

	/** The next changes to send, as many as go in one push, and the hashes of the files they name. The caller sends the files the server hasn't got (`bytesOf`), then the changes, then says how it went (`pushed`). */
	async collect(): Promise<{ changes: Change[]; skipped: Skipped[] }> {
		this.going.clear()
		this.bytes.clear()
		const changes: Change[] = []
		const skipped: Skipped[] = []
		let size = 0
		let held = 0
		// Read a part at a time: a first upload has every item in it.
		for (let from = 0; ; from += BATCH_ITEMS) {
			const due = this.db.selectObjects(`SELECT key, n FROM sync_dirty ORDER BY ${RANK}, rowid LIMIT ? OFFSET ?`, [BATCH_ITEMS, from]) as { key: string; n: number }[]
			for (const d of due) {
				if (changes.length >= BATCH_ITEMS || size >= BATCH || held > 30_000_000) return { changes, skipped }
				// Changed while another was being read: as it is now.
				const dirty = this.dirty(d.key)
				if (!dirty) continue
				const { n } = dirty
				const [kind, rest] = split(d.key)
				const { value, was } = this.read(d.key)
				const base = this.seqOf(d.key)
				// Made and deleted before the server heard of it, changed and changed back, or rows only added at the end: nothing to send.
				if ((value === null && !base) || (base && was !== null && was === dirty.was) || (kind === 'order' && base && this.sameOrder(rest, JSON.parse(value!) as string[]))) {
					this.clean(d.key)
					from--
					continue
				}
				let change: Change = { key: d.key, base, value }
				if (value !== null && kind === 'file') {
					const hash = await this.hashOf(rest)
					const file = JSON.parse(value) as FileValue
					if (!hash) continue
					if (file.size > MOST_FILE) {
						skipped.push({ key: d.key, why: `${file.name} is too large to sync.` })
						continue
					}
					this.bytes.set(hash, { file: rest })
					change = { ...change, value: JSON.stringify({ ...file, hash }), media: [hash] }
				} else if (value !== null) {
					const s = await stripText(value, (hash, _head, bytes) => {
						if (!this.bytes.has(hash)) held += bytes.length
						this.bytes.set(hash, bytes)
					})
					change.value = s.text
					if (s.media.length) change.media = [...new Set(s.media.map((m) => m.hash))]
				}
				const length = change.value?.length ?? 0
				if (length > MOST_VALUE) {
					skipped.push({ key: d.key, why: 'A note is too long to sync.' })
					continue
				}
				if (changes.length && size + length > BATCH) return { changes, skipped }
				size += length
				this.going.set(d.key, { n, was })
				changes.push(change)
			}
			if (due.length < BATCH_ITEMS) return { changes, skipped }
		}
	}
	private async hashOf(file: string): Promise<string | undefined> {
		const have = this.one<string>('SELECT hash FROM sync_files WHERE id = ?', [file])
		if (have) return have
		const data = this.one<Uint8Array>('SELECT data FROM files WHERE id = ?', [file])
		if (!data) return undefined
		const hash = await sha256(data)
		this.run('INSERT OR REPLACE INTO sync_files (id, hash) VALUES (?, ?)', [file, hash])
		return hash
	}
	/** A file's bytes, for the server: one `collect` named. */
	bytesOf(hash: string): Uint8Array | null {
		const b = this.bytes.get(hash)
		if (!b) return null
		return b instanceof Uint8Array ? b : (this.one<Uint8Array>('SELECT data FROM files WHERE id = ?', [b.file]) ?? null)
	}

	/** The server's answer to a push. What it refused is put together as `take` does. */
	pushed(answer: Pushed): Taken {
		this.db.transaction(() => {
			for (const { key, seq } of answer.done) {
				const sent = this.going.get(key)
				this.setSeq(key, seq)
				if (!sent) continue
				const now = this.dirty(key)
				if (now?.n === sent.n) this.clean(key)
				// Changed again since: from what the server has now.
				else if (now) this.run('UPDATE sync_dirty SET was = ? WHERE key = ?', [sent.was, key])
				if (key.startsWith('order:')) this.setOrder(key.slice(6), this.read(key).value!)
			}
		})
		this.going.clear()
		this.bytes.clear()
		return this.take(answer.refused)
	}

	// Coming in

	/** The pictures these items' texts need and this device hasn't got: `give` each, then `take` the items. A file kept on its own (a recording) isn't among them: it's fetched when it's opened. */
	async need(items: Item[]): Promise<string[]> {
		this.pictures.clear()
		const want = new Set<string>()
		for (const i of items) {
			if (!i.media?.length || i.value === null || i.key.startsWith('file:')) continue
			// Mostly it's a text that had the same pictures before.
			const here = this.read(i.key).value
			if (here && i.media.some((h) => !this.pictures.has(h))) await stripText(here, (hash, _head, bytes) => void this.pictures.set(hash, toBase64(bytes)))
			for (const h of i.media) want.add(h)
		}
		return [...want].filter((h) => !this.pictures.has(h))
	}
	give(hash: string, bytes: Uint8Array) {
		this.pictures.set(hash, toBase64(bytes))
	}

	/** Puts items from the server in, all or none. `seq`: every change up to it has now been read. */
	take(items: Item[], seq?: number): Taken {
		const out: Taken = { changed: [], conflicts: [], again: false }
		this.db.transaction(() => {
			for (const i of items) this.takeOne(i, out)
			if (seq !== undefined && !out.again) this.store.setMeta('sync-seq', String(seq))
		})
		this.pictures.clear()
		return out
	}
	private takeOne(item: Item, out: Taken) {
		const { key } = item
		const known = this.seqOf(key)
		if (item.seq <= known) return
		const dirty = this.dirty(key)
		if (item.mine) {
			// Its own change, whose answer was lost: what's here was made from it. With nothing noted here any more, this copy has gone back in time (a crash): it's read as another's.
			if (dirty) this.setSeq(key, item.seq)
			else out.again = true
			return
		}
		const [kind, rest] = split(key)
		const media = new Set(item.media)
		const theirs = item.value === null ? null : media.size && kind !== 'file' ? fillText(item.value, new Map([...this.pictures].filter(([h]) => media.has(h)))) : item.value
		const put = () => {
			this.put(key, theirs, out)
			this.setSeq(key, item.seq)
			this.clean(key)
		}
		if (!dirty) {
			// Deleted elsewhere, while its text was being written here: it stays, and goes up again.
			const text = kind === 'rec' ? `text:${rest}` : kind === 'page' ? `doc:${rest}` : null
			if (theirs === null && text && this.dirty(text) && this.read(text).value !== null) {
				this.setSeq(key, item.seq)
				this.note(key, null)
				return
			}
			return put()
		}
		const mine = this.read(key).value
		// Changed there and deleted here: it comes back.
		if (mine === null) {
			put()
			if (kind === 'rec' || kind === 'page') this.revive(kind === 'rec' ? `text:${rest}` : `doc:${rest}`, out)
			return
		}
		if (theirs === null) {
			// Changed here and deleted there: it stays.
			this.setSeq(key, item.seq)
			this.run('UPDATE sync_dirty SET was = NULL WHERE key = ?', [key])
			return
		}
		if (isText(kind)) {
			const [m, t] = [JSON.parse(mine) as { m: number; doc: unknown }, JSON.parse(theirs) as { m: number; doc: unknown }]
			if (same(m.doc, t.doc)) return put()
			// Until it's settled the item keeps its old number: if this stops here, the server refuses the text again, and it comes back.
			out.conflicts.push({ key, seq: item.seq, base: dirty.was ? JSON.parse(dirty.was) : null, mine: m.doc, theirs: t.doc, mineAt: m.m, theirsAt: t.m })
			return
		}
		if (kind === 'ver' || kind === 'file') return put()
		if (kind === 'order') {
			// The one made here stays; it says where every row here is, so it goes up again.
			this.setSeq(key, item.seq)
			return
		}
		const [a, b] = [JSON.parse(mine) as { m?: number }, JSON.parse(theirs) as { m?: number }]
		const base = dirty.was ? (JSON.parse(dirty.was) as object) : null
		const m = Math.max(a.m ?? 0, b.m ?? 0)
		const times = kind === 'rec' || kind === 'page'
		const without = (v: object) => (times ? { ...v, m: undefined } : v)
		// Where both changed the same part, the one changed last has it.
		const [first, then] = (b.m ?? 0) > (a.m ?? 0) ? [b, a] : [a, b]
		const both = merge3(base, without(first), without(then)) as object
		this.put(key, JSON.stringify(times ? { ...both, m } : both), out)
		this.setSeq(key, item.seq)
		if (same(both, without(b))) this.clean(key)
		else this.note(key, JSON.stringify(without(b)))
	}
	/** A note deleted here has come back: its text too, as the server has it. */
	private revive(key: string, out: Taken) {
		const text = this.dirty(key)
		if (!text?.was) return
		this.put(key, `{"m":0,"doc":${text.was}}`, out)
		this.clean(key)
	}

	/** A text put together from this device's and another's. `lost` is the version that isn't whole in it, kept in Page History. */
	settle(c: TextConflict, doc: unknown, lost?: { doc: unknown; at: number; label: string }): Taken {
		const out: Taken = { changed: [], conflicts: [], again: false }
		this.db.transaction((): void => {
			const [kind, rest] = split(c.key)
			const here = this.read(c.key).value
			if (here === null) return
			const now = JSON.parse(here) as { m: number; doc: unknown }
			// Written in while the two were being put together: once more, with what's here now.
			if (!same(now.doc, c.mine)) return void out.conflicts.push({ ...c, mine: now.doc, mineAt: now.m })
			const theirs = same(doc, c.theirs)
			this.put(c.key, `{"m":${Math.max(c.theirsAt, now.m)},"doc":${JSON.stringify(theirs ? c.theirs : doc)}}`, out)
			this.setSeq(c.key, c.seq)
			if (theirs) this.clean(c.key)
			else this.note(c.key, JSON.stringify(c.theirs))
			if (lost) this.store.saveVersion(rest, lost.at, lost.doc, this.titleOf(kind, rest), lost.label)
		})
		return out
	}
	private titleOf(kind: string, rest: string): string {
		if (kind === 'doc') return this.one<string>('SELECT title FROM pages WHERE id = ?', [rest]) || 'Untitled'
		const [db, id] = rowOf(rest)
		const name = this.store.fieldsOf(db).find((f) => f.primary)?.id
		const vals = JSON.parse(this.one<string>('SELECT vals FROM records WHERE db = ? AND id = ?', [db, id]) ?? '{}') as Record<string, unknown>
		return String((name && vals[name]) || 'Untitled')
	}

	/** Writes an item in the store's tables, and what's worked out from it (blocks, openings, search). */
	private put(key: string, value: string | null, out: Taken) {
		const [kind, rest] = split(key)
		this.quietly(() => {
			const did = this.write(kind, rest, key, value)
			if (did) out.changed.push(key)
		})
		// A text that came before what it belongs to.
		const text = value === null ? null : kind === 'rec' ? `text:${rest}` : kind === 'page' ? `doc:${rest}` : null
		const waiting = text && this.one<string>('SELECT value FROM sync_waiting WHERE key = ?', [text])
		if (waiting) {
			this.run('DELETE FROM sync_waiting WHERE key = ?', [text])
			this.put(text, waiting, out)
		}
	}
	private write(kind: string, rest: string, key: string, value: string | null): boolean {
		const v = value === null ? null : (JSON.parse(value) as unknown)
		const wait = () => {
			if (value === null) this.run('DELETE FROM sync_waiting WHERE key = ?', [key])
			else this.run('INSERT OR REPLACE INTO sync_waiting (key, value) VALUES (?, ?)', [key, value])
			return false
		}
		if (kind === 'page') {
			if (!v) {
				this.run('DELETE FROM pages WHERE id = ?', [rest])
				this.run('DELETE FROM blocks WHERE page = ?', [rest])
				this.run('DELETE FROM versions WHERE page = ?', [rest])
			} else {
				const p = v as PageValue
				this.run(
					`INSERT INTO pages (id, parent, ord, kind, title, trashed, extra, created, modified) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)
						ON CONFLICT (id) DO UPDATE SET parent = ?2, ord = ?3, kind = ?4, title = ?5, trashed = ?6, extra = ?7, created = ?8, modified = max(modified, ?9)`,
					[rest, p.parent, p.ord, p.kind, p.title, p.trashed, JSON.stringify(p.extra ?? {}), p.created, p.m ?? p.created],
				)
			}
			this.store.index.index('', rest)
			return true
		}
		if (kind === 'rec') {
			const [db, id] = rowOf(rest)
			if (!v) {
				this.run('DELETE FROM records WHERE db = ? AND id = ?', [db, id])
				this.run('DELETE FROM openings WHERE db = ? AND id = ?', [db, id])
				this.run('DELETE FROM blocks WHERE page = ?', [rest])
				this.run('DELETE FROM versions WHERE page = ?', [rest])
			} else {
				const r = v as RecValue
				const had = this.one('SELECT 1 FROM records WHERE db = ? AND id = ?', [db, id])
				this.run(
					`INSERT INTO records (db, id, pos, vals, created, modified, trashed) VALUES (?1, ?2, coalesce((SELECT max(pos) + 1 FROM records WHERE db = ?1), 0), ?3, ?4, ?5, ?6)
						ON CONFLICT (db, id) DO UPDATE SET vals = ?3, created = ?4, modified = max(modified, ?5), trashed = ?6`,
					[db, id, JSON.stringify(r.vals), r.created, r.m ?? r.created, r.trashed],
				)
				// One that came back goes where it was.
				const order = had ? undefined : this.one<string>('SELECT ids FROM sync_orders WHERE db = ?', [db])
				if (order && (JSON.parse(order) as string[]).includes(id)) this.write('order', db, `order:${db}`, order)
			}
			this.store.index.index(db, id)
			return true
		}
		if (isText(kind)) {
			const t = v as { m: number; doc: unknown } | null
			const doc = t ? JSON.stringify(t.doc) : null
			if (kind === 'doc') {
				if (!this.one('SELECT 1 FROM pages WHERE id = ?', [rest])) return wait()
				this.run('UPDATE pages SET doc = ?, modified = max(modified, ?) WHERE id = ?', [doc, t?.m ?? 0, rest])
				this.store.setBlocks(rest, blocksOf(t?.doc))
				this.store.index.index('', rest)
				return true
			}
			const [db, id] = rowOf(rest)
			if (!this.one('SELECT 1 FROM records WHERE db = ? AND id = ?', [db, id])) {
				// Its note was deleted here, and that hasn't gone up: someone wrote in it since, so it comes back.
				const gone = v ? this.dirty(`rec:${rest}`)?.was : undefined
				if (!gone) return wait()
				this.write('rec', rest, `rec:${rest}`, gone)
				this.clean(`rec:${rest}`)
			}
			this.run('UPDATE records SET doc = ?, modified = max(modified, ?) WHERE db = ? AND id = ?', [doc, t?.m ?? 0, db, id])
			this.store.setBlocks(rest, blocksOf(t?.doc))
			this.store.setOpening(db, id, doc)
			this.store.index.index(db, id)
			return true
		}
		if (kind === 'order') {
			if (!v) return false
			const at = new Map((v as string[]).map((id, i) => [id, i]))
			const rows = this.db.selectObjects('SELECT id, pos FROM records WHERE db = ? ORDER BY pos', [rest]) as { id: string; pos: number }[]
			// Rows the list doesn't name come after it, as they were.
			let next = at.size
			for (const r of rows) {
				const pos = at.get(r.id) ?? next++
				if (pos !== r.pos) this.run('UPDATE records SET pos = ? WHERE db = ? AND id = ?', [pos, rest, r.id])
			}
			this.setOrder(rest, value!)
			return true
		}
		if (kind === 'db' || kind === 'kept') {
			const at = kind === 'db' ? key : rest
			const before = kind === 'db' ? this.store.fieldsOf(rest) : []
			if (value === null) this.run('DELETE FROM kept WHERE key = ?', [at])
			else this.run('INSERT INTO kept (key, value) VALUES (?1, ?2) ON CONFLICT (key) DO UPDATE SET value = ?2', [at, value])
			if (kind === 'db') this.store.index.relabel(rest, before, this.store.fieldsOf(rest))
			return true
		}
		if (kind === 'setting') {
			if (value === null) this.run('DELETE FROM meta WHERE key = ?', [key])
			else this.store.setMeta(key, value)
			return true
		}
		if (kind === 'ver') {
			const [page, at] = versionOf(rest)
			if (!v) this.run('DELETE FROM versions WHERE page = ? AND at = ?', [page, at])
			else {
				const ver = v as VersionValue
				this.run('INSERT OR REPLACE INTO versions (page, at, title, label, doc) VALUES (?, ?, ?, ?, ?)', [page, at, ver.title, ver.label ?? '', JSON.stringify(ver.doc)])
			}
			return true
		}
		if (kind === 'file') {
			if (!v) {
				this.run('DELETE FROM files WHERE id = ?', [rest])
				this.run('DELETE FROM sync_files WHERE id = ?', [rest])
				return true
			}
			const f = v as FileValue
			// Its bytes come when it's opened (`fileWanted`).
			this.run("INSERT OR IGNORE INTO files (id, name, type, data, size, created) VALUES (?, ?, ?, x'', ?, ?)", [rest, f.name, f.type, f.size, f.created])
			this.run('INSERT OR REPLACE INTO sync_files (id, hash) VALUES (?, ?)', [rest, f.hash])
			return true
		}
		// A kind this version doesn't know, from a newer one: kept, for when it does.
		return wait()
	}

	/** After everything has come in: a page inside one that was deleted elsewhere, or two each moved inside the other, goes to the top. It's a change of this device's. */
	repair(): string[] {
		const pages = new Map((this.db.selectObjects('SELECT id, parent FROM pages') as { id: string; parent: string | null }[]).map((p) => [p.id, p.parent]))
		const moved: string[] = []
		for (const [id, parent] of pages) {
			if (parent === null) continue
			const lost = !pages.has(parent) && this.seqOf(`page:${parent}`) > 0
			let round = false
			const seen = new Set<string>()
			for (let at: string | null | undefined = parent; at && !seen.has(at) && !round; at = pages.get(at)) seen.add(at), (round = at === id)
			if (!lost && !round) continue
			pages.set(id, null)
			this.run('UPDATE pages SET parent = NULL WHERE id = ?', [id])
			moved.push(`page:${id}`)
		}
		return moved
	}

	/** The hash of a file whose bytes this device doesn't have yet; null when it has them. */
	fileWanted(id: string): string | null {
		return this.one<string>('SELECT s.hash FROM sync_files s JOIN files f ON f.id = s.id WHERE f.id = ? AND length(f.data) = 0 AND f.size > 0', [id]) ?? null
	}
	/** Every file whose bytes this device doesn't have yet. */
	filesWanted(): { id: string; hash: string }[] {
		return this.db.selectObjects('SELECT f.id AS id, s.hash AS hash FROM sync_files s JOIN files f ON f.id = s.id WHERE length(f.data) = 0 AND f.size > 0') as { id: string; hash: string }[]
	}
	fileGot(id: string, bytes: Uint8Array) {
		this.run('UPDATE files SET data = ? WHERE id = ?', [bytes, id])
	}
}
