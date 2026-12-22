/**
 * A copied block as the values stored in it, beside its text: a number keeps all its digits, a date
 * its seconds and zone, a choice its option though another has its name, bold text its marks. A paste
 * uses a stored value where the property it lands on holds the same kind of value, and the text
 * anywhere else (./commands' pasteBlock).
 */
import type { DataSource, Field, Value } from './model'
import { fieldById, isIconCell } from './model'
import { isPicture } from './picture'
import { refKind } from './refs'
import { isRich, plainText, richValue } from './rich'
import { namesText, optionNamed, optionOf, parseDate, pickedText } from './types'

/** The clipboard type the stored values go under. */
export const CELLS_TYPE = 'application/x-parasol-cells+json'

/** What a paste needs to know of the property a column was copied from. `names`: the options its values hold, by id. */
type CopiedField = Pick<Field, 'id' | 'type' | 'kind' | 'pageIcon'> & { names?: Record<string, string> }
export type CopiedCells = { v: 1; fields: CopiedField[]; rows: Value[][] }

const idsOf = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && !!x) : typeof v === 'string' && v ? [v] : [])

/** The block's stored values, as text for the clipboard. */
export function copyCells(s: DataSource, rows: string[], fields: string[]): string {
	const fs = fields.map((id) => fieldById(s, id))
	const names = fs.map((f) => (f?.type === 'choice' || f?.type === 'multi' ? ({} as Record<string, string>) : undefined))
	const values = rows.map((row) =>
		fs.map((f, j) => {
			if (!f) return null
			const v = s.cell(row, f.id).value
			if (names[j]) for (const id of idsOf(v)) names[j]![id] ??= optionOf(f, id)?.label ?? ''
			return v
		}),
	)
	const copied = fs.map((f, j): CopiedField => ({ id: f?.id ?? '', type: f?.type ?? 'text', kind: f?.kind, pageIcon: f?.pageIcon, names: names[j] }))
	return JSON.stringify({ v: 1, fields: copied, rows: values } satisfies CopiedCells)
}

/** The stored values from a clipboard's text, or null when it isn't a whole block of them. */
export function readCells(text: string | null | undefined): CopiedCells | null {
	if (!text) return null
	try {
		const c = JSON.parse(text) as CopiedCells
		const n = c?.fields?.length
		return c.v === 1 && n && c.fields.every((f) => !!f && typeof f.type === 'string') && Array.isArray(c.rows) && c.rows.every((r) => Array.isArray(r) && r.length === n) ? c : null
	} catch {
		return null
	}
}

/** What goes into a property for a copied value: the `value` itself, or `text` for it to read. `undefined`: the copied text. */
export type FromCell = { value: Value } | { text: string } | undefined

/**
 * A copied value for the property `f`. The clipboard can hold anything, so a value is checked against
 * its type before it's stored as it is.
 */
export function fromCell(from: CopiedField, v: unknown, f: Field): FromCell {
	if (v === null || v === undefined || from.kind !== f.kind || !!from.pageIcon !== !!f.pageIcon) return undefined
	const choices = (t: string) => t === 'choice' || t === 'multi'
	if (from.type !== f.type && !(choices(from.type) && choices(f.type))) return undefined
	const str = typeof v === 'string'
	switch (f.type) {
		case 'text':
			if (f.pageIcon) return str || isIconCell(v) ? { value: v as Value } : undefined
			if (isRich(v)) return { value: f.plain || f.primary ? plainText(richValue(v.rich)) : richValue(v.rich) }
			return str ? { value: v } : undefined
		case 'number':
			return typeof v === 'number' && Number.isFinite(v) ? { value: v } : undefined
		case 'checkbox':
			return typeof v === 'boolean' ? { value: v } : undefined
		case 'date':
			return str && parseDate(v) === v ? { value: v } : undefined
		case 'image':
			return str || isPicture(v) ? { value: v as Value } : undefined
		case 'ref': {
			const ids = idsOf(v)
			if (f.refKinds && !ids.every((id) => f.refKinds!.includes(refKind(id)) || from.id === f.id)) return undefined
			return f.many ? { value: ids } : ids.length === 1 ? { value: ids[0] } : undefined
		}
		case 'choice':
		case 'multi': {
			const ids: string[] = []
			const add: string[] = []
			const labels: string[] = []
			for (const id of new Set(idsOf(v))) {
				const name = from.names?.[id]
				const own = optionOf(f, id)
				// The same option, else the one of that name. An option since deleted stays what it was in its own property.
				const at = own && own.label === name ? own : name ? optionNamed(f, name) : undefined
				if (at) ids.push(at.id)
				else if (name) add.push(name)
				else if (from.id === f.id) ids.push(id)
				if (name) labels.push(name)
			}
			if (f.type === 'choice' && ids.length + add.length > 1) return undefined
			if (add.length) return { text: add.length === 1 ? pickedText(ids, add[0]) : namesText(labels) }
			return { value: f.type === 'multi' ? ids : (ids[0] ?? null) }
		}
		default:
			return str ? { value: v } : undefined
	}
}
