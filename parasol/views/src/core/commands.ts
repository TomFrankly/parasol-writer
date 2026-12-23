/**
 * What a view does to a source's values, as plain functions of the source and what's selected.
 * Each writes once, so it's one undo step. Read-only fields are skipped.
 */
import type { CellRef, DataSource, Edit, Field, IconCellValue, TextEdit, Value } from './model'
import { fieldById, isOverride } from './model'
import { fromCell, type CopiedCells } from './cells'
import { csvText, parseCSV, parseTSV, readCSVText, toCSV, toTSV } from './clipboard'
import type { KindDefs } from './kinds'
import { exactText, formatValue, isEmpty, keepLinks } from './types'
import { unitAt, unitSpaced } from './units'

/** Whether a field's values can be changed in this source (not read-only, and the source edits). */
export const writable = (s: DataSource, field: string) => {
	const f = fieldById(s, field)
	return !!f && !f.readOnly && !!s.can.edit
}

/** The icon a row with no page icon of its own shows in a data view (Notion's page icon): Lucide's file-text. */
export const DEFAULT_PAGE_ICON = 'lucide:file-text'
/** The source's page icon field (`pageIcon`), if it has one. */
export const iconField = (s: DataSource) => s.fields.find((f) => f.pageIcon)

/** Sets a row's page icon, or takes it away (null), as one step. False when the field can't be changed. */
export function setRowIcon(s: DataSource, row: string, icon: IconCellValue | null): boolean {
	const f = iconField(s)
	if (!f || !writable(s, f.id)) return false
	s.write([icon ? { row, field: f.id, value: icon } : { row, field: f.id, value: null }], icon ? 'Change icon' : 'Remove icon')
	return true
}

/**
 * The IconPicker's Upload for a row's page icon, when the source keeps files (`uploadFile`): the
 * file is stored first and the icon is its address. Undefined when it can't, so the picker falls
 * back on its own (an object URL).
 */
export function rowIconUpload(s: DataSource, row: string): ((file: File) => Promise<void>) | undefined {
	const f = iconField(s)
	if (!f || !writable(s, f.id) || !s.uploadFile) return undefined
	return async (file) => {
		const src = await s.uploadFile!(file, file.name)
		setRowIcon(s, row, { type: 'picture', src, title: file.name })
	}
}

/**
 * Clears the values: each drops its typed value, so a field with a formula follows it again and
 * one without is empty. Returns how many changed.
 */
export function clearCells(s: DataSource, cells: CellRef[]): number {
	const edits: Edit[] = cells.filter((c) => writable(s, c.field) && s.cell(c.row, c.field).origin === 'typed').map((c) => ({ ...c, revert: true as const }))
	if (edits.length) s.write(edits, edits.length === 1 ? 'Clear' : `Clear ${edits.length} values`)
	return edits.length
}

/** The typed values in `cells` that hide a formula. */
export const overridesIn = (s: DataSource, cells: CellRef[]) => cells.filter((c) => isOverride(s.cell(c.row, c.field)))

/** Every typed value in a field that hides its formula. */
export const overridesInField = (s: DataSource, field: string) => overridesIn(s, s.rows.map((row) => ({ row, field })))

/** Sets a value of explicit nothing, which a formula doesn't fill (unlike Clear). */
export function blankCells(s: DataSource, cells: CellRef[]) {
	const edits: Edit[] = cells.filter((c) => writable(s, c.field)).map((c): Edit => ({ ...c, value: null }))
	if (edits.length) s.write(edits, 'Leave blank')
}

/** The block as text: the values as they read, a line per row, tabs between fields. */
export function copyBlock(s: DataSource, rows: string[], fields: string[]): string {
	return toTSV(
		rows.map((row) =>
			fields.map((id) => {
				const f = fieldById(s, id)
				return f ? formatValue(s.cell(row, id).value, f, s.kinds) : ''
			}),
		),
	)
}

/**
 * One value as plain text for its copy button (a page's property, a table's cell): what it reads
 * as, with a number's unit where it shows ("$12", "3 h"), a date as shown, a multi-choice's or a
 * reference's names comma-separated, a link's address. '' when there is nothing sensible to copy:
 * no value, a checkbox, a picture, the page icon.
 */
export function copyValueText(v: Value, f: Field, kinds?: KindDefs): string {
	if (isEmpty(v) || f.pageIcon || f.type === 'checkbox' || f.type === 'image') return ''
	const s = formatValue(v, f, kinds)
	if (!s || !f.unit || typeof v !== 'number') return s
	const gap = unitSpaced(f) ? ' ' : ''
	return unitAt(f) === 'before' ? `${f.unit}${gap}${s}` : `${s}${gap}${f.unit}`
}

/** What a paste did: how many values it wrote, how many had no place or didn't fit where they landed, and how many landed on values that can't be changed. */
export type Pasted = { wrote: number; unfit: number; locked: number }

/**
 * Pastes text at the selection. A block (tabs, lines) spreads from the selection's top-left over
 * the rows and fields that follow; a single value fills every selected value; a block pasted into
 * a taller selection repeats to fill it, as spreadsheets do. A line shorter than the rest leaves the
 * values past its end alone. Text that doesn't fit a value leaves it as it was. `cells`: the stored
 * values the text was copied with (./cells), used where the property holds the same kind of value.
 */
export function pasteBlock(s: DataSource, text: string, at: { rows: string[]; fields: string[] }, order: { rows: string[]; fields: string[] }, cells?: CopiedCells | null): Pasted {
	const out: Pasted = { wrote: 0, unfit: 0, locked: 0 }
	const grid = parseTSV(text)
	const wide = Math.max(...grid.map((l) => l.length))
	const r0 = order.rows.indexOf(at.rows[0])
	const c0 = order.fields.indexOf(at.fields[0])
	if (!at.rows.length || !at.fields.length || r0 < 0 || c0 < 0) return out
	// The stored values go with this text, or not at all.
	const own = cells && cells.rows.length === grid.length && cells.fields.length === wide ? cells : null
	const height = at.rows.length > grid.length && at.rows.length % grid.length === 0 ? at.rows.length : grid.length
	const width = at.fields.length > wide && at.fields.length % wide === 0 ? at.fields.length : wide
	const texts: TextEdit[] = []
	const values: Edit[] = []
	for (let i = 0; i < height; i++) {
		for (let j = 0; j < width; j++) {
			const [gi, gj] = [i % grid.length, j % wide]
			const text = grid[gi][gj]
			if (text === undefined) continue
			const row = order.rows[r0 + i]
			const f = order.fields[c0 + j] ? fieldById(s, order.fields[c0 + j]) : undefined
			if (!row || !f) out.unfit += text.trim() ? 1 : 0
			else if (!writable(s, f.id)) out.locked += text.trim() ? 1 : 0
			else {
				const v = own ? fromCell(own.fields[gj], own.rows[gi][gj], f) : undefined
				if (v && 'value' in v) values.push({ row, field: f.id, value: copyOf(v.value) })
				else if (own && f.type === 'choice' && Array.isArray(own.rows[gi][gj]) && (own.rows[gi][gj] as string[]).length > 1) out.unfit++
				else texts.push({ row, field: f.id, text: v && 'text' in v ? v.text : keepLinks(text, s.cell(row, f.id).value, f, s.kinds) })
			}
		}
	}
	const label = values.length + texts.length === 1 ? 'Paste' : `Paste ${values.length + texts.length} values`
	const write = () => {
		if (values.length) s.write(values, label)
		const left = texts.length ? s.writeText(texts, label) : undefined
		const n = left ? left.length : 0
		out.unfit += n
		out.wrote = values.length + texts.length - n
	}
	if (values.length && texts.length && s.transact) s.transact(label, write)
	else write()
	return out
}

/** Pastes text at the selection (see `pasteBlock`). Returns how many values it wrote. */
export const pasteText = (s: DataSource, text: string, at: { rows: string[]; fields: string[] }, order: { rows: string[]; fields: string[] }): number => pasteBlock(s, text, at, order).wrote

/** A value of its own for another row. Values are JSON; a source with deep state hands out proxies, which structuredClone can't copy. */
const copyOf = (v: Value): Value => (v && typeof v === 'object' ? (JSON.parse(JSON.stringify(v)) as Value) : v)

/** Copies each column's top value down the rest of the block (⌘D). */
export function fillDown(s: DataSource, rows: string[], fields: string[]): number {
	if (rows.length < 2) return 0
	const edits: Edit[] = []
	for (const field of fields) {
		if (!writable(s, field)) continue
		const top = s.cell(rows[0], field)
		for (const row of rows.slice(1)) edits.push(top.origin === 'typed' ? { row, field, value: copyOf(top.value) } : { row, field, revert: true })
	}
	if (edits.length) s.write(edits, 'Fill down')
	return edits.length
}

/**
 * The fill handle: writes the rows a drag added (`into`) from the rows it began with (`from`),
 * repeating them in order as spreadsheets do. Filling upward lines the pattern up from the bottom.
 * Values that follow a formula (not typed) fill as reverts, so they follow it again.
 */
export function fillSeries(s: DataSource, from: string[], into: string[], fields: string[], up = false): number {
	if (!from.length || !into.length) return 0
	const edits: Edit[] = []
	const n = from.length
	for (const field of fields) {
		if (!writable(s, field)) continue
		into.forEach((row, i) => {
			const k = up ? (n - 1 - ((into.length - 1 - i) % n)) : i % n
			const src = s.cell(from[k], field)
			edits.push(src.origin === 'typed' ? { row, field, value: copyOf(src.value) } : { row, field, revert: true })
		})
	}
	if (edits.length) s.write(edits, 'Fill')
	return edits.length
}

/** Types one text into every value given (typing with several selected). Returns how many kept what they had: the text doesn't fit them, or they can't be changed. */
export function setAll(s: DataSource, cells: CellRef[], text: string): number {
	const edits = cells.filter((c) => writable(s, c.field)).map((c) => ({ ...c, text: keepLinks(text, s.cell(c.row, c.field).value, fieldById(s, c.field)!, s.kinds) }))
	const left = edits.length ? s.writeText(edits, edits.length === 1 ? 'Edit' : `Edit ${edits.length} values`) : undefined
	return cells.length - edits.length + (left ? left.length : 0)
}

/** Puts the source's rows in the view's order ("Sort grid by this"): the rows that show first, the rest after. */
export function applyOrder(s: DataSource, shown: string[]) {
	if (!s.reorder) return
	const seen = new Set(shown)
	s.reorder([...seen, ...s.rows.filter((r) => !seen.has(r))])
}

export type CSVOptions = {
	/**
	 * Safe for spreadsheets: a name or a text a spreadsheet would read as a formula (it starts with
	 * = + - or @) gets an apostrophe before it, which `importCSV` takes off again. On unless it's false.
	 */
	safe?: boolean
}
/** A number as text, with a currency or a percent sign. */
const PLAIN_NUMBER = /^[-+]?\p{Sc}?[\d.,\s]+[%\p{Sc}]?$/u

/** The rows as a CSV file: a header of field names, then each row's values, exact enough to import again (`exactText`). Pictures are left out. */
export function exportCSV(s: DataSource, rows: string[], fields: string[], { safe = true }: CSVOptions = {}): string {
	const cols = fields.flatMap((id) => {
		const f = fieldById(s, id)
		return f && f.type !== 'image' ? [f] : []
	})
	const cell = (v: Value, f: Field) => {
		const text = exactText(v, f, s.kinds)
		// A number stays one: -5 isn't a formula.
		return typeof v === 'number' && PLAIN_NUMBER.test(text) ? text : csvText(text, safe)
	}
	return toCSV([cols.map((f) => csvText(f.name, safe)), ...rows.map((row) => cols.map((f) => cell(s.cell(row, f.id).value, f)))])
}

/** What `importCSV` did, so the view can say it (design rule 97). */
export type ImportResult = {
	rows: number
	/** Columns that matched no property and became new text properties. */
	added: string[]
	/** Columns left out: their property is read-only, or the source can't add properties. */
	skipped: string[]
	/** Choice options the file named that weren't options yet, and became ones. */
	options: string[]
	/** Values that didn't fit their property ("abc" in a number) and were left blank. */
	blank: { field: string; text: string }[]
}

/**
 * Adds a CSV file's lines as new rows, as one step. Its first line names the columns: each goes to
 * the field of that name (whatever its case); one that matches none becomes a new text field when
 * the source can add fields, else it is skipped. The apostrophe `exportCSV` puts before a formula comes off. A column with no name is "Column 3", and a second
 * one of the same name "Notes 2", so no value is dropped or written over. Returns how many rows it added, which columns
 * were new or skipped, the options it made and the values it had to leave blank.
 */
export function importCSV(s: DataSource, text: string): ImportResult {
	const [head, ...lines] = parseCSV(text).map((l) => l.map(readCSVText))
	const body = lines.filter((l) => l.some((v) => v.trim()))
	const out: ImportResult = { rows: 0, added: [], skipped: [], options: [], blank: [] }
	if (!s.addRow || !s.can.edit || !head?.some((h) => h.trim()) || !body.length) return out
	const edits: TextEdit[] = []
	const optionsBefore = new Map<string, Set<string>>()
	const run = () => {
		const used = new Set<string>()
		const named = (name: string) => s.fields.find((x) => x.name.toLowerCase() === name.toLowerCase())
		const width = Math.max(head.length, ...body.map((l) => l.length))
		const cols = Array.from({ length: width }, (_, i) => {
			let name = head[i]?.trim() ?? ''
			// A column with no name still has values: it's named after its place.
			if (!name) {
				if (!body.some((l) => l[i]?.trim())) return null
				name = `Column ${i + 1}`
			}
			let f = named(name)
			// Two columns with one name are two properties: the second doesn't write over the first.
			if (f && used.has(f.id)) {
				let n = 2
				while (named(`${name} ${n}`)) n++
				f = undefined
				name = `${name} ${n}`
			}
			if (f && !f.readOnly) used.add(f.id)
			if (f) return f.readOnly ? (out.skipped.push(name), null) : f.id
			if (!s.addField || !s.can.editFields) return out.skipped.push(name), null
			out.added.push(name)
			const id = s.addField('text', name)
			used.add(id)
			return id
		})
		for (const id of cols) {
			const f = id ? fieldById(s, id) : undefined
			if (f?.options) optionsBefore.set(f.id, new Set(f.options.map((o) => o.id)))
		}
		for (const line of body) {
			const row = s.addRow!()
			out.rows++
			cols.forEach((field, i) => field && line[i]?.trim() && edits.push({ row, field, text: line[i] }))
		}
		if (edits.length) s.writeText(edits)
	}
	const label = body.length === 1 ? 'Import a row' : `Import ${body.length} rows`
	if (s.transact) s.transact(label, run)
	else run()
	// Read back what was written, whatever the source made of the text.
	for (const [id, had] of optionsBefore) for (const o of fieldById(s, id)?.options ?? []) if (!had.has(o.id)) out.options.push(o.label)
	for (const e of edits) {
		const v = s.cell(e.row, e.field).value
		if (v === undefined || isEmpty(v)) out.blank.push({ field: fieldById(s, e.field)?.name ?? e.field, text: e.text.trim() })
	}
	return out
}
