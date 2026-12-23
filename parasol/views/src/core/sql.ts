/**
 * A database of the kit's sources in SQLite, and its answers to a query source's requests
 * (core/remote-query): plain TypeScript over a small connection interface (`SqlConn`), so the same
 * code runs in a server (node:sqlite, better-sqlite3), a desktop shell or SQLite-WASM in a worker.
 * Every value goes in as a parameter, never into the SQL text; identifiers come from the schema and
 * are checked.
 *
 * The layout, for a source `key` with fields:
 *
 *   t_<key>(rowid, id, s, c_<f>, k_<f>, lo_<f>, d_<f>)   one row per record, rowid in the source's order
 *     c_<f>   the value: a number, 0/1 for a checkbox, text (a list or picture as JSON)
 *     k_<f>   its sort rank among the column's values (the type's own compare, worked out in JS),
 *             null when empty; numbers sort by c_<f> itself
 *     lo_<f>  a text or link value in lower case, for contains / is
 *     d_<f>   a date's local day, YYYY-MM-DD
 *     s       every shown value in lower case, \u0001 between fields: what search matches
 *   l_<key>_<f>(src, val, ord)   a list field's values one per row, indexed both ways (src, ord) and (val, src)
 *   f_<key>                      FTS5 over `s`, trigram tokenizer: substring search through an index
 *   names(ref, kind, name, lname) every record's name by its global id (`move:33`): relation labels
 *   bodies(ref, doc, words)      a record's page, read only when it opens
 *   meta(key, value)             the schema: each source's fields (with their options)
 *
 * What it answers matches what runQuery shows for the same view (sql.test.ts checks every operator
 * on random views), with these differences: a relation's "name contains" matches within one name,
 * not across the ", " between names; a group order by a summary other than count/sum/avg/min/max/
 * filled/empty/checked/unique keeps the property's order; scope fixes don't trim the empty groups
 * offered.
 */
import { isUnlisted, type Field, type Value } from './model'
import type { FilterItem, FilterRule, GroupOrder } from './view'
import { groupField, isFilterGroup, ruleApplies } from './view'
import { dateGroupSpan } from './date-groups'
import { choiceArgs, dayOf, formatValue, isEmpty, NO_GROUP, typeOf } from './types'
import { dateRange, relativeDay, relativeSpan } from './relative-dates'
import type { KindDefs } from './kinds'
import { groupLimit } from './group-limit'
import { isList, WINDOW_MAX, type QueryAnswer, type QueryGroupHead, type QueryGroupRule, type QueryRequest, type QueryWindow, type RecordAnswer, type RecordRequest, type WriteAnswer, type WriteRequest } from './remote-query'
import type { PageRow } from './paged'
import type { RefResolver } from './refs'

export type SqlValue = string | number | null | bigint | Uint8Array
export type SqlRow = Record<string, SqlValue>

/** What the layer needs of a connection. Caching prepared statements is the connection's job (one per SQL text). */
export interface SqlConn {
	all(sql: string, params?: SqlValue[]): SqlRow[]
	get(sql: string, params?: SqlValue[]): SqlRow | undefined
	run(sql: string, params?: SqlValue[]): unknown
	exec(sql: string): void
}

/**
 * One source as a table. `kind`: its rows' global ids are `<kind>:<id>` (what relations and names use).
 * `related`: the table holding a kind's rows, for filters through a relation (FilterRule.through).
 */
export type SqlTable = { key: string; kind: string; fields: Field[]; kinds?: KindDefs; related?: (kind: string) => SqlTable | null | undefined }

const IDENT = /^[A-Za-z_][\w-]*$/
const ident = (s: string) => {
	if (!IDENT.test(s)) throw new Error(`Not a name SQL can take: ${s}`)
	return `"${s}"`
}
export const tableName = (t: SqlTable) => ident(`t_${t.key}`)
const ftsName = (t: SqlTable) => ident(`f_${t.key}`)
export const linkName = (t: SqlTable, f: Field) => ident(`l_${t.key}_${f.id}`)
const col = (p: 'c' | 'k' | 'lo' | 'd', f: Field) => ident(`${p}_${f.id}`)
const isText = (f: Field) => f.type === 'text' || f.type === 'url' || f.type === 'email' || f.type === 'phone'
/** Whether the field's sort key is the value itself (numbers) rather than a rank. */
const sortsByValue = (f: Field) => f.type === 'number'
const hasRank = (f: Field) => f.type !== 'number' && f.type !== 'checkbox' && f.type !== 'image'
/** Marks a text column's value as JSON (a rich value), so a text that starts with `{` stays text. */
const JSON_MARK = '\u0000j'

// ---------------------------------------------------------------------------------------------
// Values in and out

/** A value as its column holds it. Empty values are null, so `IS NULL` is "is empty". */
export function encodeValue(f: Field, v: Value): SqlValue {
	if (f.type === 'checkbox') return v === true ? 1 : v === false ? 0 : null
	// A list keeps its brackets ([] is not null), so a value reads back as it went in.
	if (isList(f)) return Array.isArray(v) ? JSON.stringify(v) : null
	if (isEmpty(v)) return null
	if (f.type === 'number') return typeof v === 'number' && Number.isFinite(v) ? v : null
	if (f.type === 'image') return JSON.stringify(v)
	// Text that starts with the mark is kept as JSON too, so nobody's text can pass for a rich value.
	return typeof v === 'string' && !v.startsWith(JSON_MARK) ? v : JSON_MARK + JSON.stringify(v)
}

/** A column's JSON, or `otherwise` when it can't be read: one bad value must not take the table with it. */
function parsed(json: string, otherwise: Value): Value {
	try {
		return JSON.parse(json) as Value
	} catch {
		return otherwise
	}
}

export function decodeValue(f: Field, raw: SqlValue | undefined): Value {
	if (raw === null || raw === undefined) return f.type === 'checkbox' ? null : null
	if (f.type === 'checkbox') return raw === 1 || raw === 1n
	if (f.type === 'number') return Number(raw)
	if (isList(f)) return parsed(String(raw), [])
	if (f.type === 'image') return parsed(String(raw), null)
	const s = String(raw)
	return s.startsWith(JSON_MARK) ? parsed(s.slice(JSON_MARK.length), s) : s
}

/** The fields search text holds, in order: all but pictures and a page's text settings (`pageText`). */
export const searchedFields = (fields: readonly Field[]): Field[] => fields.filter((f) => f.type !== 'image' && !isUnlisted(f))

/**
 * Each searched field's place in the search text: its `slot` when it has one, else the next after
 * the highest slot given (none given: its place in searchedFields). A field added or moved keeps
 * the others' places, so no row's text has to change; a deleted field leaves an empty place.
 */
export function searchSlots(fields: readonly Field[]): Map<string, number> {
	const searched = searchedFields(fields)
	let next = 0
	for (const f of searched) if (f.slot !== undefined) next = Math.max(next, f.slot + 1)
	const out = new Map<string, number>()
	for (const f of searched) out.set(f.id, f.slot ?? next++)
	return out
}
/** The searched field at each place of the search text (searchSlots), holes left undefined. */
export function slotFields(fields: readonly Field[]): (Field | undefined)[] {
	const slots = searchSlots(fields)
	const out: (Field | undefined)[] = []
	for (const f of searchedFields(fields)) out[slots.get(f.id)!] = f
	return out
}

/**
 * What search matches in a row: each shown value as the views write it, in lower case, each after a
 * \u0001, at its field's place (searchSlots). Empty places at the end are left off, so a property
 * added with nothing in it changes no row's text.
 */
export function searchText(values: Record<string, Value>, fields: Field[], kinds?: KindDefs): string {
	const slots = searchSlots(fields)
	const parts: string[] = []
	for (const f of searchedFields(fields)) parts[slots.get(f.id)!] = formatValue(values[f.id] ?? null, f, kinds).toLowerCase()
	let n = parts.length
	while (n > 0 && !parts[n - 1]) n--
	let s = ''
	for (let i = 0; i < n; i++) s += '\u0001' + (parts[i] ?? '')
	return s
}
/** Whether two search texts say the same: empty places at the end don't count (text written before they were left off). */
export const sameSearch = (a: unknown, b: unknown): boolean => String(a ?? '').replace(/\u0001+$/, '') === String(b ?? '').replace(/\u0001+$/, '')

/**
 * Each value's sort rank among `values` by the field type's compare (what core/query's sortKeys
 * works out per sort), equal values sharing one; null for an empty value.
 */
export function rankValues(values: Value[], f: Field, kinds?: KindDefs): (number | null)[] {
	const t = typeOf(f, kinds)
	const keyOf = (v: Value) => (v !== null && typeof v === 'object' ? `j${JSON.stringify(v)}` : `p${typeof v}:${String(v)}`)
	const distinct = new Map<string, Value>()
	for (const v of values) if (!isEmpty(v)) distinct.set(keyOf(v), v)
	const list = [...distinct.values()].sort((a, b) => t.compare(a, b, f))
	const rank = new Map<string, number>()
	let r = 0
	list.forEach((v, i) => {
		if (i && t.compare(list[i - 1], v, f) !== 0) r++
		rank.set(keyOf(v), r)
	})
	return values.map((v) => (isEmpty(v) ? null : rank.get(keyOf(v))!))
}

// ---------------------------------------------------------------------------------------------
// The schema

/** Statements that make a table (run once, in a new database). */
export function createTable(t: SqlTable): string[] {
	const cols = ['rowid INTEGER PRIMARY KEY', 'id TEXT NOT NULL UNIQUE', 's TEXT']
	const out: string[] = []
	for (const f of t.fields) {
		cols.push(`${col('c', f)} ${f.type === 'number' ? 'NUMERIC' : f.type === 'checkbox' ? 'INTEGER' : 'TEXT'}`)
		if (hasRank(f)) cols.push(`${col('k', f)} REAL`)
		if (isText(f)) cols.push(`${col('lo', f)} TEXT`)
		if (f.type === 'date') cols.push(`${col('d', f)} TEXT`)
		if (isList(f)) {
			const l = linkName(t, f)
			out.push(`CREATE TABLE ${l} (src INTEGER NOT NULL, val TEXT NOT NULL, ord INTEGER NOT NULL)`)
			out.push(`CREATE INDEX ${ident(`l_${t.key}_${f.id}_src`)} ON ${l}(src, ord)`, `CREATE INDEX ${ident(`l_${t.key}_${f.id}_val`)} ON ${l}(val, src)`)
		}
	}
	out.unshift(`CREATE TABLE ${tableName(t)} (${cols.join(', ')})`)
	for (const f of t.fields) if (isOneRef(f)) out.push(refIndex(t, f))
	// External content: the index points at `s` in the table, so nothing is stored twice.
	out.push(`CREATE VIRTUAL TABLE ${ftsName(t)} USING fts5(s, content=${ident(`t_${t.key}`)}, content_rowid=rowid, tokenize='trigram', detail=none)`)
	return out
}

/** The columns one field has in its table (c_, and k_, lo_, d_ when its type keeps them). */
function fieldCols(f: Field): { name: string; type: string }[] {
	const out = [{ name: col('c', f), type: f.type === 'number' ? 'NUMERIC' : f.type === 'checkbox' ? 'INTEGER' : 'TEXT' }]
	if (hasRank(f)) out.push({ name: col('k', f), type: 'REAL' })
	if (isText(f)) out.push({ name: col('lo', f), type: 'TEXT' })
	if (f.type === 'date') out.push({ name: col('d', f), type: 'TEXT' })
	return out
}

/**
 * Statements that add a field to a table that exists (its columns empty, and its link table for a
 * list). Add the field to `t.fields` after; `fillField` then gives it values and the rows their
 * search text.
 */
export function addField(t: SqlTable, f: Field): string[] {
	const out = fieldCols(f).map((c) => `ALTER TABLE ${tableName(t)} ADD COLUMN ${c.name} ${c.type}`)
	if (isList(f)) {
		const l = linkName(t, f)
		out.push(`CREATE TABLE ${l} (src INTEGER NOT NULL, val TEXT NOT NULL, ord INTEGER NOT NULL)`)
		out.push(`CREATE INDEX ${ident(`l_${t.key}_${f.id}_src`)} ON ${l}(src, ord)`, `CREATE INDEX ${ident(`l_${t.key}_${f.id}_val`)} ON ${l}(val, src)`)
	}
	if (isOneRef(f)) out.push(refIndex(t, f))
	return out
}

const isOneRef = (f: Field) => f.type === 'ref' && !isList(f)

/**
 * An index on a one-row relation's column, of the rows that hold one (an empty column costs no
 * entry): what finds the rows pointing at a row (its rename, its delete) and a filter through the
 * relation. A many-row relation has its link table's `val` index instead.
 */
export function refIndex(t: SqlTable, field: string | Field): string {
	const f = typeof field === 'string' ? fieldOf(t, field) : field
	const c = col('c', f)
	return `CREATE INDEX IF NOT EXISTS ${ident(`x_${t.key}_${f.id}`)} ON ${tableName(t)}(${c}) WHERE ${c} IS NOT NULL`
}

/**
 * Takes a field out of its table: the indexes that read its columns, the columns, its link table.
 * Remove it from `t.fields` after, and `refreshSearch`. SQLite rewrites the table for each column
 * dropped.
 */
export function dropField(conn: SqlConn, t: SqlTable, f: Field) {
	const cols = fieldCols(f).map((c) => c.name)
	for (const ix of conn.all("SELECT name, sql FROM sqlite_master WHERE type = 'index' AND tbl_name = ? AND sql IS NOT NULL", [`t_${t.key}`]))
		if (cols.some((c) => String(ix.sql).includes(c))) conn.exec(`DROP INDEX ${ident(String(ix.name))}`)
	for (const c of cols) conn.exec(`ALTER TABLE ${tableName(t)} DROP COLUMN ${c}`)
	if (isList(f)) conn.exec(`DROP TABLE IF EXISTS ${linkName(t, f)}`)
}

/**
 * Sets one field of every row (`values` by rowid; a row left out becomes empty) with its rank,
 * lower-case and day columns and list links, then every row's search text and the FTS index: for
 * a field just added (`addField`) or retyped. `t.fields` holds the field as it is now. No
 * statement binds more than four parameters. Run it in a transaction.
 */
export function fillField(conn: SqlConn, t: SqlTable, f: Field, values: Map<number, Value>) {
	const T = tableName(t)
	const rowids = conn.all(`SELECT rowid AS r FROM ${T} ORDER BY rowid`).map((r) => Number(r.r))
	const list = rowids.map((r) => values.get(r) ?? null)
	const ranks = hasRank(f) ? rankValues(list, f, t.kinds) : null
	const sql = `UPDATE ${T} SET ${fieldCols(f)
		.map((c) => `${c.name} = ?`)
		.join(', ')} WHERE rowid = ?`
	if (isList(f)) conn.run(`DELETE FROM ${linkName(t, f)}`)
	rowids.forEach((r, i) => {
		const v = list[i]
		const p: SqlValue[] = [encodeValue(f, v)]
		if (ranks) p.push(ranks[i])
		if (isText(f)) p.push(isEmpty(v) ? null : formatValue(v, f, t.kinds).toLowerCase())
		if (f.type === 'date') p.push(dayOf(v) || null)
		conn.run(sql, [...p, r])
		if (isList(f) && Array.isArray(v)) v.forEach((x, j) => conn.run(`INSERT INTO ${linkName(t, f)} (src, val, ord) VALUES (?, ?, ?)`, [r, String(x), j]))
	})
	refreshSearch(conn, t)
}

/**
 * Every row's search text worked out again from its values (after a field is added, retyped or
 * dropped): only rows whose text changed are written, each with its FTS entry (or, past
 * REFRESH_EACH of them, the FTS index rebuilt once), so a change that leaves most rows' text as it
 * was writes little.
 */
export function refreshSearch(conn: SqlConn, t: SqlTable) {
	const T = tableName(t)
	const F = ftsName(t)
	const cols = t.fields.map((f) => col('c', f))
	let last = 0
	let changed = 0
	for (;;) {
		const rows = conn.all(`SELECT rowid AS _r, s${cols.length ? `, ${cols.join(', ')}` : ''} FROM ${T} WHERE rowid > ? ORDER BY rowid LIMIT 1000`, [last])
		if (!rows.length) break
		for (const r of rows) {
			const v: Record<string, Value> = {}
			for (const f of t.fields) v[f.id] = decodeValue(f, r[`c_${f.id}`])
			const s = searchText(v, t.fields, t.kinds)
			if (sameSearch(s, r.s)) continue
			conn.run(`UPDATE ${T} SET s = ? WHERE rowid = ?`, [s, r._r])
			// Past REFRESH_EACH changed rows, one rebuild at the end costs less than an FTS delete and insert for each.
			if (++changed > REFRESH_EACH) continue
			conn.run(`INSERT INTO ${F}(${F}, rowid, s) VALUES ('delete', ?, ?)`, [r._r, r.s])
			conn.run(`INSERT INTO ${F}(rowid, s) VALUES (?, ?)`, [r._r, s])
		}
		last = Number(rows.at(-1)!._r)
	}
	if (changed > REFRESH_EACH) rebuildSearch(conn, t)
}
/** Rows whose search text refreshSearch changes one FTS entry at a time; past it, the index is rebuilt once. */
const REFRESH_EACH = 1000

export const SHARED_TABLES = [
	'CREATE TABLE IF NOT EXISTS names (ref TEXT PRIMARY KEY, kind TEXT NOT NULL, name TEXT NOT NULL, lname TEXT NOT NULL) WITHOUT ROWID',
	'CREATE INDEX IF NOT EXISTS names_kind ON names(kind)',
	'CREATE TABLE IF NOT EXISTS bodies (ref TEXT NOT NULL UNIQUE, doc TEXT, words INTEGER, saved INTEGER)',
	'CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT) WITHOUT ROWID',
]

/** The expressions a sort on a field orders by, ascending or descending (each ascending, so a row-value keyset works). */
function sortExprs(f: Field, dir: 'asc' | 'desc'): string[] {
	const sign = dir === 'desc' ? '-' : ''
	if (f.type === 'image') return [`(${col('c', f)} IS NULL)`]
	if (f.type === 'checkbox') return [`(${col('c', f)} IS NULL)`, `${sign}(1 - ${col('c', f)})`]
	const k = sortsByValue(f) ? col('c', f) : col('k', f)
	return [`(${k} IS NULL)`, `${sign}${k}`]
}

/**
 * An index that serves a sort on a field (and, with `by`, a sort within each group of `by`): the
 * expressions as a query writes them, so the planner walks the index instead of sorting.
 */
export function sortIndex(t: SqlTable, field: string, dir: 'asc' | 'desc', by?: string): string {
	const f = fieldOf(t, field)
	const g = by ? fieldOf(t, by) : null
	const parts = [...(g ? [groupExpr(g)] : []), ...sortExprs(f, dir)]
	return `CREATE INDEX IF NOT EXISTS ${ident(`i_${t.key}_${by ? `${by}_` : ''}${field}_${dir}`)} ON ${tableName(t)}(${parts.join(', ')})`
}

/** An index on a field's value (filters with is / =, groups). */
export function valueIndex(t: SqlTable, field: string): string {
	const f = fieldOf(t, field)
	return `CREATE INDEX IF NOT EXISTS ${ident(`i_${t.key}_${field}`)} ON ${tableName(t)}(${groupExpr(f)})`
}

const fieldOf = (t: SqlTable, id: string) => {
	const f = t.fields.find((x) => x.id === id)
	if (!f) throw new Error(`${t.key} has no field ${id}`)
	return f
}

/** Inserts rows (in the source's order: rowid follows it), their list values and their search text, and works out every rank column. Run in a transaction. */
export function insertRows(conn: SqlConn, t: SqlTable, rows: PageRow[], opts: { first?: number } = {}) {
	const fields = t.fields
	const cols = ['rowid', 'id', 's', ...fields.flatMap((f) => [col('c', f), ...(hasRank(f) ? [col('k', f)] : []), ...(isText(f) ? [col('lo', f)] : []), ...(f.type === 'date' ? [col('d', f)] : [])])]
	const sql = `INSERT INTO ${tableName(t)} (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`
	const ranks = new Map(fields.filter(hasRank).map((f) => [f.id, rankValues(rows.map((r) => r.values[f.id] ?? null), f, t.kinds)]))
	const first = opts.first ?? 1
	rows.forEach((r, i) => {
		const p: SqlValue[] = [first + i, r.id, searchText(r.values, fields, t.kinds)]
		for (const f of fields) {
			const v = r.values[f.id] ?? null
			p.push(encodeValue(f, v))
			if (hasRank(f)) p.push(ranks.get(f.id)![i])
			if (isText(f)) p.push(isEmpty(v) ? null : formatValue(v, f, t.kinds).toLowerCase())
			if (f.type === 'date') p.push(dayOf(v) || null)
		}
		conn.run(sql, p)
		for (const f of fields) {
			if (!isList(f)) continue
			const list = r.values[f.id]
			if (!Array.isArray(list)) continue
			const ls = `INSERT INTO ${linkName(t, f)} (src, val, ord) VALUES (?, ?, ?)`
			list.forEach((v, j) => conn.run(ls, [first + i, String(v), j]))
		}
	})
}

/** Fills the search index from the table (after inserting rows). */
export const rebuildSearch = (conn: SqlConn, t: SqlTable) => conn.run(`INSERT INTO ${ftsName(t)}(${ftsName(t)}) VALUES ('rebuild')`)

// ---------------------------------------------------------------------------------------------
// Filters

type Sql = { sql: string; params: SqlValue[] }
const TRUE: Sql = { sql: '1', params: [] }
const FALSE: Sql = { sql: '0', params: [] }
const plain = (v: Value) => (v === null || v === undefined ? '' : formatValue(v, { id: '', name: '', type: 'text' }))

/** A rule as SQL over the row aliased `a` (`t`, or `r` inside a filter through a relation). */
function ruleSql(t: SqlTable, f: Field, r: FilterRule, now: Date, a = 't'): Sql {
	if (r.through) return throughSql(t, f, r, now, a)
	const c = `${a}.${col('c', f)}`
	const arg = r.value ?? null
	const op = typeOf(f, t.kinds).ops.find((o) => o.id === r.op)
	if (!op) return TRUE
	// An empty list is stored as [] (encodeValue).
	if (r.op === 'empty' && f.type !== 'checkbox') return { sql: isList(f) ? `(${c} IS NULL OR ${c} = '[]')` : `${c} IS NULL`, params: [] }
	if (r.op === 'filled' && f.type !== 'checkbox') return { sql: isList(f) ? `(${c} IS NOT NULL AND ${c} <> '[]')` : `${c} IS NOT NULL`, params: [] }
	if (f.kind !== undefined && t.kinds?.def(f)) throw new Error(`A field kind's own tests don't run in SQL (${f.id})`)
	switch (f.type) {
		case 'text':
		case 'url':
		case 'email':
		case 'phone': {
			const lo = `${a}.${col('lo', f)}`
			const q = plain(arg).toLowerCase()
			if (r.op === 'contains') {
				if (!q) return TRUE
				// A searched field's text is in the row's search text as it is here (searchText), so
				// three letters or more narrow through the trigram index first (searchSql); instr keeps it to this field.
				if (a === 't' && [...q].length >= 3 && !/[%_\u0001]/.test(q) && searchedFields(t.fields).some((x) => x.id === f.id))
					return { sql: `(t.rowid IN (SELECT rowid FROM ${ftsName(t)} WHERE s LIKE ?) AND instr(${lo}, ?) > 0)`, params: [`%${q}%`, q] }
				return { sql: `instr(${lo}, ?) > 0`, params: [q] }
			}
			if (r.op === 'not-contains') return q ? { sql: `(${lo} IS NULL OR instr(${lo}, ?) = 0)`, params: [q] } : FALSE
			if (r.op === 'is') return { sql: `coalesce(${lo}, '') = ?`, params: [q] }
			if (r.op === 'is-not') return { sql: `coalesce(${lo}, '') <> ?`, params: [q] }
			if (r.op === 'starts-with') return q ? { sql: `instr(${lo}, ?) = 1`, params: [q] } : TRUE
			if (r.op === 'ends-with') return q ? { sql: `(length(${lo}) >= length(?) AND substr(${lo}, -length(?)) = ?)`, params: [q, q, q] } : TRUE
			return TRUE
		}
		case 'number': {
			const n = typeof arg === 'number' ? arg : NaN
			if (Number.isNaN(n)) return r.op === '≠' ? TRUE : FALSE
			const cmp: Record<string, string> = { '=': '=', '>': '>', '<': '<', '≥': '>=', '≤': '<=' }
			if (r.op === '≠') return { sql: `(${c} IS NULL OR ${c} <> ?)`, params: [n] }
			return cmp[r.op] ? { sql: `${c} ${cmp[r.op]} ?`, params: [n] } : TRUE
		}
		case 'choice':
		case 'multi': {
			// One option, several, or whole groups of options (core/types: choiceArgs): any of them.
			const want = [...choiceArgs(f, arg)]
			if (r.op !== 'is' && r.op !== 'is-not') return TRUE
			if (!want.length) return r.op === 'is' ? FALSE : TRUE
			const marks = want.map(() => '?').join(', ')
			const has = isList(f) ? { sql: `EXISTS (SELECT 1 FROM ${linkName(t, f)} l WHERE l.src = ${a}.rowid AND l.val IN (${marks}))`, params: want } : { sql: `${c} IN (${marks})`, params: want }
			if (r.op === 'is') return has
			return isList(f) ? { sql: `NOT ${has.sql}`, params: has.params } : { sql: `(${c} IS NULL OR ${c} NOT IN (${marks}))`, params: has.params }
		}
		case 'checkbox':
			return r.op === 'checked' ? { sql: `${c} = 1`, params: [] } : r.op === 'unchecked' ? { sql: `${c} IS NOT 1`, params: [] } : TRUE
		case 'date': {
			const d = `${a}.${col('d', f)}`
			if (r.op === 'within') {
				const span = relativeSpan(arg, now)
				return span ? { sql: `${d} BETWEEN ? AND ?`, params: [span[0], span[1]] } : FALSE
			}
			if (r.op === 'between') {
				const range = dateRange(arg)
				return range ? { sql: `${d} BETWEEN ? AND ?`, params: [range[0], range[1]] } : FALSE
			}
			const day = relativeDay(arg, now) ?? dayOf(arg)
			if (r.op === 'is') return day ? { sql: `${d} = ?`, params: [day] } : { sql: `(${c} IS NOT NULL AND ${d} IS NULL)`, params: [] }
			if (!day) return FALSE
			const cmp: Record<string, string> = { before: '<', after: '>', 'on-or-before': '<=', 'on-or-after': '>=' }
			return cmp[r.op] ? { sql: `${d} ${cmp[r.op]} ?`, params: [day] } : TRUE
		}
		case 'ref': {
			const q = plain(arg).toLowerCase()
			// A relation's name, or its id when nothing has that id (core/refs: refInfo).
			const named = (v: string) => `coalesce((SELECT n.lname FROM names n WHERE n.ref = ${v}), lower(${v}))`
			const any = (cond: (v: string) => string, params: SqlValue[]): Sql =>
				isList(f) ? { sql: `EXISTS (SELECT 1 FROM ${linkName(t, f)} l WHERE l.src = ${a}.rowid AND ${cond('l.val')})`, params } : { sql: `(${c} IS NOT NULL AND ${cond(c)})`, params }
			if (r.op === 'contains') return q ? any((v) => `instr(${named(v)}, ?) > 0`, [q]) : TRUE
			if (r.op === 'is' || r.op === 'is-not') {
				// The things picked, by id or by name (core/types: refAny). The ids it can be are
				// worked out first so the column's index (or the link table's (val, src) index) finds
				// the rows: the ids themselves, and every record of the field's kinds with one of
				// those names (names_kind narrows the names read to those kinds).
				const want = (Array.isArray(arg) ? arg : typeof arg === 'string' && arg ? [arg] : []).map(String)
				if (!want.length) return r.op === 'is' ? FALSE : TRUE
				const lows = want.map((x) => x.toLowerCase())
				const marks = want.map(() => '?').join(', ')
				const kinds = f.refKinds?.length ? f.refKinds : null
				const ids = `${want.map(() => 'SELECT ?').join(' UNION ')} UNION SELECT n.ref FROM names n WHERE ${kinds ? `n.kind IN (${kinds.map(() => '?').join(', ')}) AND ` : ''}n.lname IN (${marks})`
				const params = [...want, ...(kinds ?? []), ...lows]
				// An id nothing names is its own name (core/refs: refInfo), matched whatever its case.
				// Only asked when the text isn't already lowercase, so the usual case keeps to the index.
				const loose = `(lower(%V) IN (${marks}) AND NOT EXISTS (SELECT 1 FROM names n WHERE n.ref = %V))`
				const unnamed = lows.some((x, i) => x !== want[i])
				const is: Sql = isList(f)
					? {
							sql: `${a}.rowid IN (SELECT l.src FROM ${linkName(t, f)} l WHERE l.val IN (${ids})${unnamed ? ` OR ${loose.replaceAll('%V', 'l.val')}` : ''})`,
							params: unnamed ? [...params, ...lows] : params,
						}
					: { sql: `(${c} IN (${ids})${unnamed ? ` OR ${loose.replaceAll('%V', c)}` : ''})`, params: unnamed ? [...params, ...lows] : params }
				return r.op === 'is' ? is : { sql: `(${is.sql}) IS NOT 1`, params: is.params }
			}
			if (r.op === 'gone') return any((v) => `NOT EXISTS (SELECT 1 FROM names n WHERE n.ref = ${v})`, [])
			return TRUE
		}
	}
	return TRUE
}

/**
 * A rule through a relation: the ids of the related rows that pass the rule on their own field,
 * worked out once (an uncorrelated subquery), then this table's rows that point at one of them,
 * through the ref column or the list's (val, src) index.
 */
function throughSql(t: SqlTable, f: Field, r: FilterRule, now: Date, a: string): Sql {
	if (f.type !== 'ref') return FALSE
	const parts: Sql[] = []
	for (const kind of f.refKinds ?? []) {
		const rt = t.related?.(kind)
		const rf = rt?.fields.find((x) => x.id === r.through)
		if (!rt || !rf) continue
		const inner = ruleSql(rt, rf, { ...r, field: rf.id, through: undefined }, now, 'r')
		parts.push({ sql: `SELECT ? || r.id FROM ${tableName(rt)} r WHERE ${inner.sql}`, params: [`${kind}:`, ...inner.params] })
	}
	if (!parts.length) return FALSE
	const ids: Sql = { sql: parts.map((p) => p.sql).join(' UNION ALL '), params: parts.flatMap((p) => p.params) }
	if (isList(f)) return { sql: `${a}.rowid IN (SELECT lt.src FROM ${linkName(t, f)} lt WHERE lt.val IN (${ids.sql}))`, params: ids.params }
	return { sql: `${a}.${col('c', f)} IN (${ids.sql})`, params: ids.params }
}

/** A filter as SQL over `t`, leaving out what doesn't apply (core/query's `reading`). */
export function filterSql(t: SqlTable, items: FilterItem[], match: 'all' | 'any', now = new Date()): Sql {
	const byId = new Map(t.fields.map((f) => [f.id, f]))
	const related = (k: string) => t.related?.(k)
	const live = (x: FilterItem): boolean => (isFilterGroup(x) ? x.rules.some(live) : ruleApplies(x, t.fields, t.kinds, related))
	const one = (x: FilterItem): Sql => {
		if (!isFilterGroup(x)) return ruleSql(t, byId.get(x.field)!, x, now)
		return join(x.rules.filter(live).map(one), x.match)
	}
	const list = items.filter(live)
	return list.length ? join(list.map(one), match) : TRUE
}

function join(parts: Sql[], match: 'all' | 'any'): Sql {
	if (!parts.length) return match === 'any' ? FALSE : TRUE
	if (parts.length === 1) return parts[0]
	return { sql: `(${parts.map((p) => p.sql).join(match === 'any' ? ' OR ' : ' AND ')})`, params: parts.flatMap((p) => p.params) }
}

/** Search: rows any of whose shown values contain the text. Three letters or more go through the trigram index. */
export function searchSql(t: SqlTable, search: string): Sql {
	const q = search.trim().toLowerCase()
	if (!q) return TRUE
	// FTS5's trigram index serves LIKE only without an ESCAPE clause (with one it reads every row:
	// 64 ms against 8.8 ms on Learnsets), so text holding % or _ is matched by instr instead.
	if ([...q].length >= 3 && !/[%_]/.test(q)) return { sql: `t.rowid IN (SELECT rowid FROM ${ftsName(t)} WHERE s LIKE ?)`, params: [`%${q}%`] }
	return { sql: 'instr(t.s, ?) > 0', params: [q] }
}

// ---------------------------------------------------------------------------------------------
// Groups

/** What a single-value field's rows are grouped by in SQL. */
function groupExpr(f: Field, alias = ''): string {
	const c = `${alias}${col('c', f)}`
	if (f.type === 'checkbox') return `coalesce(${c}, 0)`
	// By month (the default) the store groups; by any other Date by it lists days, which the type puts in groups.
	if (f.type === 'date') return `substr(${alias}${col('d', f)}, 1, ${f.dateBy && f.dateBy !== 'month' ? 10 : 7})`
	return c
}

/** The rows of one group, as a condition. */
function inGroup(t: SqlTable, f: Field, key: string): Sql {
	if (isList(f)) {
		const l = linkName(t, f)
		return key === NO_GROUP ? { sql: `NOT EXISTS (SELECT 1 FROM ${l} l WHERE l.src = t.rowid)`, params: [] } : { sql: `EXISTS (SELECT 1 FROM ${l} l WHERE l.src = t.rowid AND l.val = ?)`, params: [key] }
	}
	const g = groupExpr(f, 't.')
	if (f.type === 'checkbox') return { sql: `${g} = ?`, params: [key === 'yes' ? 1 : 0] }
	if (key === NO_GROUP) return { sql: `${g} IS NULL`, params: [] }
	if (f.type === 'date' && f.dateBy && f.dateBy !== 'month') {
		const span = dateGroupSpan(key, f.dateBy)
		return span ? { sql: `${g} >= ? AND ${g} < ?`, params: span } : { sql: '0', params: [] }
	}
	if (f.type === 'number') return { sql: `${g} = ?`, params: [Number(key)] }
	return { sql: `${g} = ?`, params: [key] }
}

type Built = { key: string; label: string; hue?: QueryGroupHead['hue']; count: number; first: Value; measure?: string }

/** The groups of the rows `where` matches, ordered and offered as core/query's makeGroups does. */
function groupList(conn: SqlConn, t: SqlTable, f: Field, rule: QueryGroupRule, where: Sql, order: string): Built[] {
	const type = typeOf(f, t.kinds)
	const groups = new Map<string, Built>()
	const add = (v: Value, count: number, first: Value) => {
		const keys = type.groups(v, f)
		if (!keys.length) {
			const g = groups.get(NO_GROUP)
			if (g) g.count += count
			else groups.set(NO_GROUP, { key: NO_GROUP, label: `No ${f.name}`, count, first: null })
			return
		}
		for (const k of keys) {
			const g = groups.get(k.key)
			if (g) g.count += count
			else groups.set(k.key, { key: k.key, label: k.label, hue: k.hue, count, first })
		}
	}
	const T = tableName(t)
	if (isList(f)) {
		const l = linkName(t, f)
		// Each value's rows, and the first of them in the view's order: a group with no order of its
		// own sorts by its first row's value (core/query's makeGroups), the whole list of them.
		// `p`: where the value first shows in the view (its row, then its place in the row's list), the order of groups that tie.
		const rows = conn.all(
			`SELECT val, n, c FROM (SELECT l.val AS val, count(*) OVER (PARTITION BY l.val) AS n, t.${col('c', f)} AS c, row_number() OVER (PARTITION BY l.val ORDER BY ${order}, l.ord) AS rn, row_number() OVER (ORDER BY ${order}, l.ord) AS p FROM ${T} t JOIN ${l} l ON l.src = t.rowid WHERE ${where.sql}) WHERE rn = 1 ORDER BY p`,
			where.params,
		)
		for (const r of rows) {
			const v = String(r.val)
			const keys = type.groups([v] as Value, f)
			const key = keys[0]?.key ?? v
			groups.set(key, { key, label: keys[0]?.label ?? v, hue: keys[0]?.hue, count: Number(r.n), first: decodeValue(f, r.c) })
		}
		const none = conn.get(`SELECT count(*) AS n FROM ${T} t WHERE ${where.sql} AND NOT EXISTS (SELECT 1 FROM ${l} l WHERE l.src = t.rowid)`, where.params)
		if (none && Number(none.n)) groups.set(NO_GROUP, { key: NO_GROUP, label: `No ${f.name}`, count: Number(none.n), first: null })
	} else {
		const g = groupExpr(f, 't.')
		let found = conn.all(`SELECT min(t.${col('c', f)}) AS v, count(*) AS n, ${g} AS g FROM ${T} t WHERE ${where.sql} GROUP BY ${g}`, where.params)
		// Groups whose values compare equal ("apple", "Apple") keep the order they first show in, as
		// the views have them: that takes a pass over the rows in order, so only when two tie.
		const vals = found.map((r) => decodeValue(f, r.v))
		const sorted = vals.map((v, i) => ({ v, i })).sort((a, b) => type.compare(a.v, b.v, f))
		if (sorted.some((x, i) => i > 0 && type.compare(sorted[i - 1].v, x.v, f) === 0)) {
			const first = new Map(conn.all(`SELECT g, min(p) AS p FROM (SELECT ${g} AS g, row_number() OVER (ORDER BY ${order}) AS p FROM ${T} t WHERE ${where.sql}) GROUP BY g`, where.params).map((r) => [r.g, Number(r.p)]))
			found = found.slice().sort((a, b) => first.get(a.g)! - first.get(b.g)!)
		}
		for (const r of found) {
			const v = decodeValue(f, r.v)
			add(v, Number(r.n), v)
		}
	}
	// Groups follow the type's order, and keep empty ones there unless hidden.
	const typeOrder = type.groupOrder?.(f)
	const keeps = !rule.hideEmpty && (!rule.narrowed || !!rule.keepEmpty)
	const offered = keeps ? (typeOrder ?? type.groupList?.(f)) : undefined
	if (offered)
		for (const key of offered) {
			if (groups.has(key)) continue
			const k = type.groupOf ? type.groupOf(key, f) : type.groups(key, f)[0]
			if (k) groups.set(key, { key, label: k.label, hue: k.hue, count: 0, first: key })
		}
	if (keeps && rule.keepEmpty && !groups.has(NO_GROUP) && !type.groups(null, f).length) groups.set(NO_GROUP, { key: NO_GROUP, label: `No ${f.name}`, count: 0, first: null })
	let list = [...groups.values()]
	const rank = (k: string) => (k === NO_GROUP ? Infinity : typeOrder ? typeOrder.indexOf(k) : 0)
	if (typeOrder) list.sort((a, b) => rank(a.key) - rank(b.key))
	else list.sort((a, b) => (a.key === NO_GROUP ? 1 : b.key === NO_GROUP ? -1 : type.compare(a.first, b.first, f)))
	list = orderGroups(conn, t, list, rule.order, f, where)
	if (rule.noValue === 'first') list = [...list.filter((g) => g.key === NO_GROUP), ...list.filter((g) => g.key !== NO_GROUP)]
	if (rule.hideEmpty) list = list.filter((g) => g.count)
	return list
}

const AGG: Record<string, (c: string) => string> = {
	count: () => 'count(*)',
	filled: (c) => `count(${c})`,
	empty: (c) => `count(*) - count(${c})`,
	checked: (c) => `sum(${c} = 1)`,
	unique: (c) => `count(DISTINCT ${c})`,
	sum: (c) => `total(${c})`,
	avg: (c) => `avg(${c})`,
	min: (c) => `min(${c})`,
	max: (c) => `max(${c})`,
}

/** Orders groups by the view's group order (core/query's orderGroups); "No …" stays last. */
function orderGroups(conn: SqlConn, t: SqlTable, list: Built[], o: GroupOrder | undefined, gf: Field, where: Sql): Built[] {
	if (!o || o.by === 'default') {
		if (o?.dir !== 'desc') return list
		const none = list.filter((g) => g.key === NO_GROUP)
		return [...list.filter((g) => g.key !== NO_GROUP).reverse(), ...none]
	}
	const dir = o.dir === 'desc' ? -1 : 1
	const byName = (a: Built, b: Built) => a.label.localeCompare(b.label, undefined, { numeric: true, sensitivity: 'base' })
	let cmp: (a: Built, b: Built) => number
	if (o.by === 'manual') {
		const at = new Map((o.keys ?? []).map((k, i) => [k, i]))
		const r = (g: Built) => at.get(g.key) ?? Infinity
		cmp = (a, b) => r(a) - r(b)
	} else if (o.by === 'name') cmp = (a, b) => byName(a, b) * dir
	else {
		const f = o.field ? t.fields.find((x) => x.id === o.field) : undefined
		let val: Map<string, number | null>
		if (o.by === 'count') val = new Map(list.map((g) => [g.key, g.count]))
		else {
			if (!f || !o.kind || !Object.hasOwn(AGG, o.kind)) return list
			val = new Map()
			const agg = AGG[o.kind](`t.${col('c', f)}`)
			for (const g of list) {
				const w = inGroup(t, gf, g.key)
				const r = conn.get(`SELECT ${agg} AS v, count(*) AS n FROM ${tableName(t)} t WHERE ${where.sql} AND ${w.sql}`, [...where.params, ...w.params])
				const n = Number(r?.n ?? 0)
				const v = r?.v === null || r?.v === undefined ? null : Number(r.v)
				// A share or an arithmetic summary of nothing is nothing (core/summary's summaryValue).
				val.set(g.key, n === 0 && ['avg', 'min', 'max'].includes(o.kind) ? null : v)
			}
		}
		cmp = (a, b) => {
			const va = val.get(a.key) ?? null
			const vb = val.get(b.key) ?? null
			if (va === null || vb === null) return va === vb ? byName(a, b) : va === null ? 1 : -1
			return (va - vb) * dir || byName(a, b)
		}
	}
	return [...list].sort((a, b) => (a.key === NO_GROUP ? 1 : b.key === NO_GROUP ? -1 : cmp(a, b)))
}

// ---------------------------------------------------------------------------------------------
// Answers

/** The ORDER BY of a query's sorts: each rule's expressions, then the source's own order. */
function orderOf(t: SqlTable, sorts: { field: string; dir: 'asc' | 'desc' }[]): string[] {
	const out: string[] = []
	for (const s of sorts) {
		const f = t.fields.find((x) => x.id === s.field)
		if (f) out.push(...sortExprs(f, s.dir).map((e) => e.replace(/"(c|k)_/g, 't."$1_')))
	}
	out.push('t.rowid')
	return out
}

const wantedFields = (t: SqlTable, ids?: string[]) => (ids ? t.fields.filter((f) => ids.includes(f.id)) : t.fields)

function readRows(t: SqlTable, rows: SqlRow[], fields: Field[], cap: number | undefined, refs: Set<string>): PageRow[] {
	return rows.map((r) => {
		const values: Record<string, Value> = {}
		for (const f of fields) {
			let v = decodeValue(f, r[`c_${f.id}`])
			if (Array.isArray(v) && cap !== undefined && v.length > cap) v = v.slice(0, cap) as Value
			values[f.id] = v
			if (f.type === 'ref') for (const id of Array.isArray(v) ? (v as string[]) : typeof v === 'string' ? [v] : []) refs.add(id)
		}
		return { id: String(r.id), values }
	})
}

/** The names of these records, by id, in one query. */
export function labelsOf(conn: SqlConn, refs: Iterable<string>): Record<string, string> {
	const list = [...new Set(refs)]
	const out: Record<string, string> = {}
	if (!list.length) return out
	for (const r of conn.all('SELECT ref, name FROM names WHERE ref IN (SELECT value FROM json_each(?))', [JSON.stringify(list)])) out[String(r.ref)] = String(r.name)
	return out
}

/** The summaries' text, as core/summary writes them, from SQL aggregates. */
function summariesOf(conn: SqlConn, t: SqlTable, list: { field: string; kind: string }[], where: Sql, total: number): Record<string, string> {
	const out: Record<string, string> = {}
	const fmt = (n: number) => n.toLocaleString(undefined, { maximumFractionDigits: 2 })
	const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : '–')
	for (const s of list) {
		const f = t.fields.find((x) => x.id === s.field)
		if (!f) continue
		const c = `t.${col('c', f)}`
		const one = (agg: string) => conn.get(`SELECT ${agg} AS v FROM ${tableName(t)} t WHERE ${where.sql}`, where.params)?.v ?? null
		const key = `${s.field}:${s.kind}`
		switch (s.kind) {
			case 'count': out[key] = total.toLocaleString(); break
			case 'filled': out[key] = Number(one(`count(${c})`)).toLocaleString(); break
			case 'empty': out[key] = (total - Number(one(`count(${c})`))).toLocaleString(); break
			case 'filled%': out[key] = pct(Number(one(`count(${c})`)), total); break
			case 'unique': out[key] = Number(one(`count(DISTINCT ${c})`)).toLocaleString(); break
			case 'checked': out[key] = Number(one(`count(*) FILTER (WHERE ${c} = 1)`)).toLocaleString(); break
			case 'checked%': out[key] = pct(Number(one(`count(*) FILTER (WHERE ${c} = 1)`)), total); break
			case 'sum': out[key] = fmt(Number(one(`total(${c})`))); break
			case 'avg': case 'min': case 'max': {
				const v = one(`${s.kind}(${c})`)
				out[key] = v === null ? '–' : fmt(Number(v))
				break
			}
			case 'earliest': case 'latest': {
				const v = one(`${s.kind === 'earliest' ? 'min' : 'max'}(${c})`)
				out[key] = v === null ? '–' : formatValue(String(v), f, t.kinds)
				break
			}
		}
	}
	return out
}

/**
 * A keyset condition: rows after `after` (the values of the window's order expressions at the last
 * row of the window before). Every expression is ascending, so a row value compares them all at once.
 */
function afterSql(order: string[], after: unknown[] | undefined): Sql | null {
	if (!after || after.length !== order.length || after.some((v) => v === null || (typeof v !== 'number' && typeof v !== 'string'))) return null
	return { sql: `(${order.join(', ')}) > (${order.map(() => '?').join(', ')})`, params: after as SqlValue[] }
}

/**
 * Answers a query source's request (core/remote-query) from the database. `rows`: the table's row
 * count, when the caller keeps one; an unfiltered total is it then, not a count of every row.
 */
export function answerQuery(conn: SqlConn, t: SqlTable, req: QueryRequest, opts: { rows?: () => number } = {}): QueryAnswer {
	const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now()
	const now = req.now ? new Date(req.now) : new Date()
	const filtered = filterSql(t, req.query.filters, req.query.match, now)
	const searched = searchSql(t, req.query.search)
	const where = join([filtered, searched], 'all')
	const counted = () => (opts.rows && filtered === TRUE && searched === TRUE ? opts.rows() : Number(conn.get(`SELECT count(*) AS n FROM ${tableName(t)} t WHERE ${where.sql}`, where.params)?.n ?? 0))
	const T = tableName(t)
	const order = orderOf(t, req.query.sorts)
	const gf = req.group ? groupField(t.fields.find((f) => f.id === req.group!.field), req.group) : undefined
	const groups = gf && req.groups !== false ? groupList(conn, t, gf, req.group!, where, order.join(', ')) : undefined
	// Grouped, the view lists a row once in each of its groups (a multi-choice), so the count is the groups' sum.
	const total = groups ? groups.reduce((a, g) => a + g.count, 0) : req.count === false ? -1 : counted()
	const fields = wantedFields(t, req.fields)
	const select = ['t.rowid AS _r', 't.id AS id', ...fields.map((f) => `t.${col('c', f)} AS ${ident(`c_${f.id}`)}`), ...order.map((e, i) => `${e} AS ${ident(`o${i}`)}`)].join(', ')
	const refs = new Set<string>()
	const windowOf = (w: QueryWindow) => {
		const parts = [where]
		if (gf && w.group !== undefined) parts.push(inGroup(t, gf, w.group))
		const after = afterSql(order, w.after)
		if (after) parts.push(after)
		const cond = join(parts, 'all')
		const limit = Math.max(0, Math.min(WINDOW_MAX, Math.floor(w.limit)))
		const rows = conn.all(`SELECT ${select} FROM ${T} t WHERE ${cond.sql} ORDER BY ${order.join(', ')} LIMIT ? OFFSET ?`, [...cond.params, limit, after ? 0 : Math.max(0, Math.floor(w.offset))])
		const last = rows.at(-1)
		const next = last ? order.map((_, i) => last[`o${i}`] as unknown) : undefined
		return { rows: readRows(t, rows, fields, req.cap, refs), ...(next ? { next } : {}) }
	}
	const windows = (req.windows ?? []).map(windowOf)
	// Every group's first rows (perGroup): one window each, by the group's own condition, on the sort's index within the group.
	const groupRows = gf && groups && req.perGroup ? Object.fromEntries(groups.filter((g) => !req.perGroup!.skip?.includes(g.key)).map((g) => [g.key, windowOf({ group: g.key, offset: 0, limit: groupLimit(req.perGroup!, g.key) }).rows])) : undefined
	const summaries = req.summaries?.length ? summariesOf(conn, t, req.summaries, where, total < 0 ? counted() : total) : undefined
	const t1 = typeof performance !== 'undefined' ? performance.now() : Date.now()
	return {
		total,
		...(groups ? { groups: groups.map((g) => ({ key: g.key, label: g.label, ...(g.hue ? { hue: g.hue } : {}), count: g.count })) } : {}),
		windows,
		...(groupRows ? { groupRows } : {}),
		labels: req.labels === false ? {} : labelsOf(conn, refs),
		...(summaries ? { summaries } : {}),
		ms: Math.round((t1 - t0) * 10) / 10,
	}
}

/** Whole rows by id (a row's page), every value, with their bodies when asked. */
export function answerRecords(conn: SqlConn, t: SqlTable, req: RecordRequest): RecordAnswer {
	const select = ['t.id AS id', ...t.fields.map((f) => `t.${col('c', f)} AS ${ident(`c_${f.id}`)}`)].join(', ')
	const rows = conn.all(`SELECT ${select} FROM ${tableName(t)} t WHERE t.id IN (SELECT value FROM json_each(?))`, [JSON.stringify(req.ids)])
	const refs = new Set<string>()
	const out: RecordAnswer = { rows: readRows(t, rows, t.fields, undefined, refs), labels: labelsOf(conn, refs) }
	if (req.body) {
		out.bodies = {}
		for (const r of conn.all('SELECT ref, doc FROM bodies WHERE ref IN (SELECT value FROM json_each(?))', [JSON.stringify(req.ids.map((id) => `${t.kind}:${id}`))])) out.bodies[String(r.ref).slice(t.kind.length + 1)] = r.doc === null ? null : JSON.parse(String(r.doc))
	}
	return out
}

/** An index on a field's rank column: what rankFor's neighbour lookups read (made by the first write that needs it). */
export function rankIndex(t: SqlTable, field: string): string {
	return `CREATE INDEX IF NOT EXISTS ${ident(`r_${t.key}_${field}`)} ON ${tableName(t)}(${col('k', fieldOf(t, field))})`
}

/** The most neighbour lookups rankFor makes before it reads the whole column instead. */
const RANK_PROBES = 200

/**
 * A rank for a value the column may not hold yet: the rank of an equal value, else halfway between
 * its neighbors (fractional ranks, so nothing else is renumbered). It bisects the rank range through
 * the rank index (each step one indexed seek, and one compare in JS), so a write reads a few rows of
 * the column, not all of it.
 */
function rankFor(conn: SqlConn, t: SqlTable, f: Field, v: Value): number | null {
	if (isEmpty(v)) return null
	const type = typeOf(f, t.kinds)
	const T = tableName(t)
	const K = col('k', f)
	const C = col('c', f)
	// Cheap when it exists (a look in the schema); without it each step below would read the table.
	conn.exec(rankIndex(t, f.id))
	type Probe = { k: number; c: SqlValue }
	const one = (sql: string, p: SqlValue[] = []): Probe | null => {
		const r = conn.get(`SELECT ${K} AS k, ${C} AS c FROM ${T} WHERE ${sql} LIMIT 1`, p)
		return r ? { k: Number(r.k), c: r.c as SqlValue } : null
	}
	const cmp = (p: Probe) => type.compare(decodeValue(f, p.c), v, f)
	const first = one(`${K} IS NOT NULL ORDER BY ${K}`)
	if (!first) return 0
	const a = cmp(first)
	if (a === 0) return first.k
	if (a > 0) return first.k - 1
	const last = one(`${K} IS NOT NULL ORDER BY ${K} DESC`)!
	const b = cmp(last)
	if (b === 0) return last.k
	if (b < 0) return last.k + 1
	// value(lo) < v < value(hi): narrow until no rank lies between them.
	let lo = first
	let hi = last
	for (let i = 0; i < RANK_PROBES; i++) {
		const mid = (lo.k + hi.k) / 2
		const p = one(`${K} >= ? AND ${K} < ? ORDER BY ${K}`, [mid, hi.k]) ?? one(`${K} > ? AND ${K} < ? ORDER BY ${K} DESC`, [lo.k, mid])
		if (!p) return (lo.k + hi.k) / 2
		const c = cmp(p)
		if (c === 0) return p.k
		if (c < 0) lo = p
		else hi = p
	}
	return rankByReading(conn, t, f, v)
}

/** rankFor the slow way: every distinct rank of the column into JS, then a binary search. */
function rankByReading(conn: SqlConn, t: SqlTable, f: Field, v: Value): number | null {
	const type = typeOf(f, t.kinds)
	const list = conn.all(`SELECT k, c FROM (SELECT ${col('k', f)} AS k, min(${col('c', f)}) AS c FROM ${tableName(t)} WHERE ${col('k', f)} IS NOT NULL GROUP BY ${col('k', f)}) ORDER BY k`)
	let lo = 0
	let hi = list.length
	while (lo < hi) {
		const mid = (lo + hi) >> 1
		const c = type.compare(decodeValue(f, list[mid].c), v, f)
		if (c === 0) return Number(list[mid].k)
		if (c < 0) lo = mid + 1
		else hi = mid
	}
	const before = lo > 0 ? Number(list[lo - 1].k) : null
	const after = lo < list.length ? Number(list[lo].k) : null
	return before === null ? (after === null ? 0 : after - 1) : after === null ? before + 1 : (before + after) / 2
}

/** One field's columns for a value: its own, and its rank, lower-case and day when its type keeps them. */
function fieldSets(conn: SqlConn, t: SqlTable, f: Field, v: Value): [string, SqlValue][] {
	const out: [string, SqlValue][] = [[col('c', f), encodeValue(f, v)]]
	if (hasRank(f)) out.push([col('k', f), rankFor(conn, t, f, v)])
	if (isText(f)) out.push([col('lo', f), isEmpty(v) ? null : formatValue(v, f, t.kinds).toLowerCase()])
	if (f.type === 'date') out.push([col('d', f), dayOf(v) || null])
	return out
}
const putLinks = (conn: SqlConn, t: SqlTable, f: Field, rowid: SqlValue, v: Value) => {
	if (Array.isArray(v)) v.forEach((x, j) => conn.run(`INSERT INTO ${linkName(t, f)} (src, val, ord) VALUES (?, ?, ?)`, [rowid, String(x), j]))
}

/**
 * Adds a row with its values in one INSERT (its rank, lower-case, day and search columns worked out
 * first), its search entry and its list links: what an empty row and `writeEdits` would leave, in
 * fewer writes. Empty values aren't written (the columns start empty). Run it in a transaction.
 */
export function insertRow(conn: SqlConn, t: SqlTable, rowid: number, id: string, values: Record<string, Value>) {
	const cols = ['rowid', 'id', 's']
	const params: SqlValue[] = [rowid, id, null]
	const stored: Record<string, Value> = {}
	const lists: [Field, Value][] = []
	for (const f of t.fields) {
		const v = values[f.id]
		if (v === undefined || encodeValue(f, v) === null) continue
		for (const [c, p] of fieldSets(conn, t, f, v)) cols.push(c), params.push(p)
		stored[f.id] = decodeValue(f, encodeValue(f, v))
		if (isList(f)) lists.push([f, v])
	}
	const s = searchText(stored, t.fields, t.kinds)
	params[2] = s
	conn.run(`INSERT INTO ${tableName(t)} (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`, params)
	conn.run(`INSERT INTO ${ftsName(t)}(rowid, s) VALUES (?, ?)`, [rowid, s])
	for (const [f, v] of lists) putLinks(conn, t, f, rowid, v)
}

/**
 * Writes edits (one step: call it in a transaction), keeping the rank, lower-case, day, list and
 * search columns in step, and answers each touched row's values. A `revert` empties the value.
 * Each row is one UPDATE, its new search text in it; its search entry changes only when the text did.
 */
export function writeEdits(conn: SqlConn, t: SqlTable, req: WriteRequest): WriteAnswer {
	const byId = new Map(t.fields.map((f) => [f.id, f]))
	const T = tableName(t)
	// Each row's edits, in the order they came (a later edit of a field wins).
	const byRow = new Map<string, Map<Field, Value>>()
	for (const e of req.edits) {
		const f = byId.get(e.field)
		if (!f) continue
		const m = byRow.get(e.row) ?? byRow.set(e.row, new Map()).get(e.row)!
		m.delete(f)
		m.set(f, e.revert ? null : (e.value ?? null))
	}
	const read = ['rowid AS _r', 's', ...t.fields.map((f) => `${col('c', f)} AS ${ident(`c_${f.id}`)}`)].join(', ')
	const touched: string[] = []
	for (const [id, edits] of byRow) {
		const row = conn.get(`SELECT ${read} FROM ${T} WHERE id = ?`, [id])
		if (!row) continue
		const values: Record<string, Value> = {}
		for (const f of t.fields) values[f.id] = decodeValue(f, row[`c_${f.id}`])
		const sets: string[] = []
		const params: SqlValue[] = []
		// A value that's already there isn't written again (the change is still logged by the caller).
		for (const [f, v] of [...edits]) if (encodeValue(f, v) === (row[`c_${f.id}`] ?? null)) edits.delete(f)
		for (const [f, v] of edits) {
			for (const [c, p] of fieldSets(conn, t, f, v)) sets.push(`${c} = ?`), params.push(p)
			values[f.id] = decodeValue(f, encodeValue(f, v))
		}
		const s = searchText(values, t.fields, t.kinds)
		const moved = !sameSearch(s, row.s)
		if (moved) sets.push('s = ?'), params.push(s)
		if (sets.length) conn.run(`UPDATE ${T} SET ${sets.join(', ')} WHERE rowid = ?`, [...params, row._r])
		for (const [f, v] of edits)
			if (isList(f)) {
				conn.run(`DELETE FROM ${linkName(t, f)} WHERE src = ?`, [row._r])
				putLinks(conn, t, f, row._r, v)
			}
		if (moved) {
			const F = ftsName(t)
			conn.run(`INSERT INTO ${F}(${F}, rowid, s) VALUES ('delete', ?, ?)`, [row._r, row.s])
			conn.run(`INSERT INTO ${F}(rowid, s) VALUES (?, ?)`, [row._r, s])
		}
		touched.push(id)
	}
	const out = answerRecords(conn, t, { db: req.db, ids: touched })
	return { rows: out.rows, labels: out.labels }
}

/** Keeps a row's page. */
export function writeBody(conn: SqlConn, t: SqlTable, row: string, doc: unknown, words?: number) {
	conn.run('INSERT INTO bodies (ref, doc, words, saved) VALUES (?, ?, ?, ?) ON CONFLICT(ref) DO UPDATE SET doc = excluded.doc, words = excluded.words, saved = excluded.saved', [`${t.kind}:${row}`, doc == null ? null : JSON.stringify(doc), words ?? null, Date.now()])
}

/** The query plan of each statement a request runs, for finding a query that wants an index (dev only). */
export function explainQuery(conn: SqlConn, t: SqlTable, req: QueryRequest): { sql: string; plan: string[] }[] {
	const out: { sql: string; plan: string[] }[] = []
	const spy: SqlConn = {
		all: (sql, p) => (out.push({ sql, plan: conn.all(`EXPLAIN QUERY PLAN ${sql}`, p).map((r) => String(r.detail)) }), conn.all(sql, p)),
		get: (sql, p) => (out.push({ sql, plan: conn.all(`EXPLAIN QUERY PLAN ${sql}`, p).map((r) => String(r.detail)) }), conn.get(sql, p)),
		run: (sql, p) => conn.run(sql, p),
		exec: (sql) => conn.exec(sql),
	}
	answerQuery(spy, t, req)
	return out
}

/** Whether a plan reads a whole table or sorts in a temporary tree: the signs of a query that wants an index. */
export const planWants = (plan: string[]) => plan.filter((d) => /^SCAN t\b|USE TEMP B-TREE FOR ORDER BY/.test(d) && !/USING (COVERING )?INDEX/.test(d))

/**
 * A ref resolver over the `names` table, for the code that runs beside the database: group labels,
 * "name contains", sorting and search text name relations the way the app's own resolver does.
 */
export function namesResolver(conn: SqlConn): RefResolver {
	const cache = new Map<string, { name: string; kind: string } | null>()
	return {
		resolve(id) {
			let hit = cache.get(id)
			if (hit === undefined) {
				const r = conn.get('SELECT name, kind FROM names WHERE ref = ?', [id])
				hit = r ? { name: String(r.name), kind: String(r.kind) } : null
				if (cache.size > 50000) cache.clear()
				cache.set(id, hit)
			}
			return hit
		},
		groupList: (kinds) => (kinds?.length ? conn.all('SELECT ref FROM names WHERE kind IN (SELECT value FROM json_each(?))', [JSON.stringify(kinds)]).map((r) => String(r.ref)) : []),
	}
}
