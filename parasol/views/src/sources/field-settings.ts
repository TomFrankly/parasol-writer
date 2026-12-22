/**
 * What a person changed in an app's properties, apart from the properties themselves: a cover's
 * height, an option's color, a number's format. persistSource's `only: 'settings'` saves this and
 * lays it over the fields the app ships, so an app's next version still changes its own defaults.
 */
import { sortOptions, type Choice, type Field } from '../core/model'

/**
 * Changed settings by property id. Each holds the value set, or null for one taken away. `options`
 * and `optionGroups` hold their `list` and the ids the app `shipped` when it was saved.
 */
export type SavedSettings = Record<string, Record<string, unknown>>
/** A setting the app saves itself: true leaves it out (persistSource's `skip`). */
export type SkipSetting = (field: string, setting: string) => boolean

type Item = { id: string }
const LISTS = new Set(['options', 'optionGroups'])
const itemsOf = (v: unknown): Item[] => (Array.isArray(v) ? v : [])

/** A setting's value as text to compare: its keys' order doesn't matter, and missing, null, false and '' are all nothing set. */
export const settingText = (v: unknown): string =>
	v == null || v === false || v === '' ? '' : JSON.stringify(v, (_, x) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1))) : x))

/** What `now` sets differently from `shipped`. Properties added or deleted aren't in it. */
export function changedSettings(shipped: Field[], now: Field[], skip?: SkipSetting): SavedSettings {
	const out: SavedSettings = {}
	for (const was of shipped) {
		const is = now.find((f) => f.id === was.id)
		if (!is) continue
		const a = was as unknown as Record<string, unknown>
		const b = is as unknown as Record<string, unknown>
		const set: Record<string, unknown> = {}
		// Sorted, so the same settings are always the same JSON.
		for (const k of [...new Set([...Object.keys(a), ...Object.keys(b)])].sort()) {
			if (k === 'id' || settingText(a[k]) === settingText(b[k]) || skip?.(was.id, k)) continue
			set[k] = LISTS.has(k) ? { list: itemsOf(b[k]), shipped: itemsOf(a[k]).map((x) => x.id) } : (b[k] ?? null)
		}
		if (Object.keys(set).length) out[was.id] = set
	}
	return out
}

/** `fields` with the saved settings over them. An option the app has added since they were saved comes after the saved ones. */
export function withSettings(fields: Field[], saved: SavedSettings, skip?: SkipSetting): Field[] {
	return fields.map((f) => {
		const mine = Object.hasOwn(saved, f.id) ? saved[f.id] : undefined
		if (!mine || typeof mine !== 'object') return f
		const out = { ...f } as Record<string, unknown>
		for (const [k, v] of Object.entries(structuredClone(mine))) {
			if (k === 'id' || skip?.(f.id, k)) continue
			let value = v
			if (LISTS.has(k)) {
				const { list, shipped } = (v ?? {}) as { list?: unknown; shipped?: unknown }
				if (!Array.isArray(list)) continue
				const known = new Set([...itemsOf(list).map((x) => x.id), ...(Array.isArray(shipped) ? shipped : [])])
				value = [...list, ...itemsOf(out[k]).filter((x) => !known.has(x.id))]
			}
			if (value == null) delete out[k]
			else out[k] = value
		}
		const field = out as unknown as Field
		if (field.options) field.options = sortOptions(field.options as Choice[], field.optionSort)
		return field
	})
}
