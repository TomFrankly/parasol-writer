/**
 * What a view does to a source's values, as plain functions of the source and what's selected.
 * Each writes once, so it's one undo step. Read-only fields are skipped.
 */
import type { CellRef, DataSource, Edit, Field, IconCellValue, TextEdit, Value } from './model'
import { fieldById, isOverride } from './model'
import { parseCSV, parseTSV, toCSV, toTSV } from './clipboard'
import type { KindDefs } from './kinds'
import { formatValue, isEmpty } from './types'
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

/**
 * Pastes text at the selection. A block (tabs, lines) spreads from the selection's top-left over
 * the rows and fields that follow; a single value fills every selected value; a block pasted into
 * a taller selection repeats to fill it, as spreadsheets do.
 */
export function pasteText(s: DataSource, text: string, at: { rows: string[]; fields: string[] }, order: { rows: string[]; fields: string[] }): number {
	const grid = parseTSV(text)
	if (!at.rows.length || !at.fields.length) return 0
	const r0 = order.rows.indexOf(at.rows[0])
	const c0 = order.fields.indexOf(at.fields[0])
	if (r0 < 0 || c0 < 0) return 0
	const height = Math.max(grid.length, at.rows.length > grid.length && at.rows.length % grid.length === 0 ? at.rows.length : grid.length)
	const width = Math.max(grid[0].length, at.fields.length > grid[0].length && at.fields.length % grid[0].length === 0 ? at.fields.length : grid[0].length)
	const edits: TextEdit[] = []
	for (let i = 0; i < height; i++) {
		const row = order.rows[r0 + i]
		if (!row) break
		for (let j = 0; j < width; j++) {
			const field = order.fields[c0 + j]
			if (!field) break
			const line = grid[i % grid.length]
			const text = line[j % line.length]
			if (text === undefined || !writable(s, field)) continue
			edits.push({ row, field, text })
		}
	}
	if (edits.length) s.writeText(edits, edits.length === 1 ? 'Paste' : `Paste ${edits.length} values`)
	return edits.length
}

/** Copies each column's top value down the rest of the block (⌘D). */
export function fillDown(s: DataSource, rows: string[], fields: string[]): number {
	if (rows.length < 2) return 0
	const edits: Edit[] = []
	for (const field of fields) {
		if (!writable(s, field)) continue
		const top = s.cell(rows[0], field)
		for (const row of rows.slice(1)) edits.push(top.origin === 'typed' ? { row, field, value: structuredClone(top.value) } : { row, field, revert: true })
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
			edits.push(src.origin === 'typed' ? { row, field, value: structuredClone(src.value) } : { row, field, revert: true })
		})
	}
	if (edits.length) s.write(edits, 'Fill')
	return edits.length
}

/** Types one text into every value given (typing with several selected). */
export function setAll(s: DataSource, cells: CellRef[], text: string) {
	const edits = cells.filter((c) => writable(s, c.field)).map((c) => ({ ...c, text }))
	if (edits.length) s.writeText(edits, edits.length === 1 ? 'Edit' : `Edit ${edits.length} values`)
}

/** Puts the source's rows in the view's order ("Sort grid by this"): the rows that show first, the rest after. */
export function applyOrder(s: DataSource, shown: string[]) {
	if (!s.reorder) return
	const seen = new Set(shown)
	s.reorder([...seen, ...s.rows.filter((r) => !seen.has(r))])
}

/** The rows as a CSV file: a header of field names, then each row's values as they read. Pictures are left out. */
export function exportCSV(s: DataSource, rows: string[], fields: string[]): string {
	const cols = fields.flatMap((id) => {
		const f = fieldById(s, id)
		return f && f.type !== 'image' ? [f] : []
	})
	return toCSV([cols.map((f) => f.name), ...rows.map((row) => cols.map((f) => formatValue(s.cell(row, f.id).value, f, s.kinds)))])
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
 * the source can add fields, else it is skipped. Returns how many rows it added, which columns
 * were new or skipped, the options it made and the values it had to leave blank.
 */
export function importCSV(s: DataSource, text: string): ImportResult {
	const [head, ...lines] = parseCSV(text)
	const body = lines.filter((l) => l.some((v) => v.trim()))
	const out: ImportResult = { rows: 0, added: [], skipped: [], options: [], blank: [] }
	if (!s.addRow || !s.can.edit || !head?.some((h) => h.trim()) || !body.length) return out
	const edits: TextEdit[] = []
	const optionsBefore = new Map<string, Set<string>>()
	const run = () => {
		const cols = head.map((h) => {
			const name = h.trim()
			if (!name) return null
			const f = s.fields.find((x) => x.name.toLowerCase() === name.toLowerCase())
			if (f) return f.readOnly ? (out.skipped.push(name), null) : f.id
			if (!s.addField || !s.can.editFields) return out.skipped.push(name), null
			out.added.push(name)
			return s.addField('text', name)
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
