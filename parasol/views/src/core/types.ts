/**
 * What each field type means, in one place: how a value reads as text, how text becomes a value,
 * how two values sort, which filters it offers and how it groups. Views and sources ask here
 * instead of switching on `field.type` themselves. Icons and editors live with the components.
 */
import type { Hue } from '@parasolui/tokens/hues'
import type { Choice, ChoiceGroup, Field, FieldType, Value } from './model'
import type { KindDefs } from './kinds'
import { iconCellText, isIconCell } from './model'
import { parseRef, refInfo, refResolver } from './refs'
import { fromEditorText, isRich, plainText, richText } from './rich'
import { isPicture } from './picture'
import { dateGroup } from './date-groups'
import { dateRange, RELATIVE_DAYS, RELATIVE_SPANS, relativeDay, relativeSpan, relativeSpanLabel } from './relative-dates'

export type FilterOp = {
	id: string
	label: string
	/**
	 * Takes a value to compare with (else it's "is empty" and the like). `choice`: one or more of
	 * the field's options, or whole groups of them (`choiceArgs`); `ref`: one or more things the
	 * field can point at, by id.
	 */
	arg?: 'text' | 'number' | 'date' | 'choice' | 'ref'
	/**
	 * Values the test takes by name besides a typed one: a date's "Today", "Tomorrow", "One week ago".
	 * The rule card offers them in a list that ends with the typed value (`argLabel`), which shows
	 * `arg`'s field when picked; a rule holding one reads as its label. `test` gets the choice's
	 * `value` as its argument and works out what it means. Unset: the typed field alone.
	 */
	argChoices?: { value: string; label: string }[]
	/** What `argChoices`' list calls the typed value: "Custom date", Notion's words for it. Unset: "Custom". */
	argLabel?: string
	/** `false`: the test takes only its named values, so the list ends without a typed one ("is relative to today": Past week…). Unset: it ends with one. */
	argTyped?: boolean
	/** The name of a value the test reads that `argChoices` doesn't list (an imported "Past 2 weeks"), so a rule holding one reads as it. */
	argName?: (arg: Value) => string | undefined
	/**
	 * What a date test's value is, when it isn't one day: `'range'` two fixed days as one value
	 * (`2026-12-01/2026-12-09`, core/relative-dates' dateRange: "is between"), `'span'` a span
	 * relative to today that the editor builds from This / Past / Next, a count and a unit ("is
	 * relative to today"). Unset: a day.
	 */
	argKind?: 'range' | 'span'
	test: (v: Value, arg: Value, f: Field) => boolean
}

export type GroupKey = { key: string; label: string; hue?: Hue }

export type TypeDef = {
	label: string
	/** The value as one line of text (what copy puts on the clipboard). */
	format: (v: Value, f: Field) => string
	/** Text as a value; `undefined` when it isn't one (and `create` names a choice that would make it one). */
	parse: (text: string, f: Field) => { value: Value | undefined; create?: string[] }
	compare: (a: Value, b: Value, f: Field) => number
	ops: FilterOp[]
	/** The groups a value falls in (a multi-choice value can be in several). */
	groups: (v: Value, f: Field) => GroupKey[]
	/** The order groups show in. */
	groupOrder?: (f: Field) => string[]
	/**
	 * Every group the field can have, for a type with no order of its own (a ref: the things its
	 * resolver lists, RefResolver.groupList). The empty ones show as a choice's unused options do
	 * (GroupRule.hideEmpty) and sort with the rest. Undefined: only the groups rows fall in.
	 */
	groupList?: (f: Field) => string[] | undefined
	/**
	 * The group a key names, to draw one no row falls in (an option nobody picked, an empty board
	 * column). Undefined: the key is read as a value and `groups` names it, which fits every type
	 * whose group keys are its values. A field kind that groups its own way (a status by its stage)
	 * says here what each of its keys is called.
	 */
	groupOf?: (key: string, f: Field) => GroupKey | undefined
	/** The value a row takes when it's moved from one group to another (a board's drag); undefined when it can't move. */
	intoGroup?: (current: Value, from: string, to: string, f: Field) => Value | undefined
	/** Typing into the field is free text (an editor) rather than a pick. */
	freeText: boolean
	/** Can be summed and averaged. */
	numeric?: boolean
	align?: 'end'
}

/** The key of the group of rows with no value. */
export const NO_GROUP = '__none'

export const isEmpty = (v: Value) => v === null || v === '' || (Array.isArray(v) && v.length === 0) || (isRich(v) && !plainText(v)) || (isPicture(v) && !v.src)

// Rich text reads as its plain text (./rich), for format, copy, sort, filters and groups.
// A framed picture reads as its address.
const text = (v: Value) => (v === null ? '' : Array.isArray(v) ? v.join(', ') : isRich(v) ? plainText(v) : isIconCell(v) ? iconCellText(v) : isPicture(v) ? v.src : String(v))
const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' })

/**
 * Values that read as numbers (`x`, `y`: NaN where one doesn't) in order, before those that don't
 * (text in a number property), which go by their text: one order for any mix, so a sort comes out
 * the same whichever way its rows came (all at once, or in parts merged into those sorted).
 */
function numbersFirst(x: number, y: number, a: Value, b: Value): number {
	const nx = Number.isNaN(x)
	const ny = Number.isNaN(y)
	if (nx !== ny) return nx ? 1 : -1
	if (nx) return String(a).localeCompare(String(b))
	return x < y ? -1 : x > y ? 1 : 0
}
/** Empty values sort last whichever way. */
function byEmptyLast(a: Value, b: Value, cmp: () => number) {
	const ea = isEmpty(a)
	const eb = isEmpty(b)
	if (ea || eb) return ea === eb ? 0 : ea ? 1 : -1
	return cmp()
}

const EMPTY_OPS: FilterOp[] = [
	{ id: 'empty', label: 'is empty', test: (v) => isEmpty(v) },
	{ id: 'filled', label: 'is not empty', test: (v) => !isEmpty(v) },
]

const low = (v: Value) => text(v).toLowerCase()
// Notion's text tests (contains first: it's what a new rule starts with). Case doesn't count.
const textOps: FilterOp[] = [
	{ id: 'contains', label: 'contains', arg: 'text', test: (v, a) => low(v).includes(low(a)) },
	{ id: 'not-contains', label: 'does not contain', arg: 'text', test: (v, a) => !low(v).includes(low(a)) },
	{ id: 'is', label: 'is', arg: 'text', test: (v, a) => low(v) === low(a) },
	{ id: 'is-not', label: 'is not', arg: 'text', test: (v, a) => low(v) !== low(a) },
	{ id: 'starts-with', label: 'starts with', arg: 'text', test: (v, a) => low(v).startsWith(low(a)) },
	{ id: 'ends-with', label: 'ends with', arg: 'text', test: (v, a) => low(v).endsWith(low(a)) },
	...EMPTY_OPS,
]

const num = (v: Value) => (typeof v === 'number' ? v : NaN)
const numberOps: FilterOp[] = [
	{ id: '=', label: '=', arg: 'number', test: (v, a) => num(v) === num(a) },
	{ id: '≠', label: '≠', arg: 'number', test: (v, a) => num(v) !== num(a) },
	{ id: '>', label: '>', arg: 'number', test: (v, a) => num(v) > num(a) },
	{ id: '<', label: '<', arg: 'number', test: (v, a) => num(v) < num(a) },
	{ id: '≥', label: '≥', arg: 'number', test: (v, a) => num(v) >= num(a) },
	{ id: '≤', label: '≤', arg: 'number', test: (v, a) => num(v) <= num(a) },
	...EMPTY_OPS,
]


const ids = (v: Value) => (Array.isArray(v) ? v : typeof v === 'string' && v ? [v] : [])

/** How a choice rule's value names a whole group of options (ChoiceGroup) rather than one option: `group:<id>`. */
export const GROUP_ARG = 'group:'
/** The group a choice rule's value entry names, or undefined when it names an option. */
export const groupArg = (f: Field, entry: string): ChoiceGroup | undefined => (entry.startsWith(GROUP_ARG) ? f.optionGroups?.find((g) => g.id === entry.slice(GROUP_ARG.length)) : undefined)
/** A group's options, in order. */
export const groupOptions = (f: Field, group: string): Choice[] => f.options?.filter((o) => o.group === group) ?? []
/**
 * The options a choice rule's value stands for: one option's id (as rules always held), a list of
 * them, and `group:<id>` for every option in that group. A rule matches a row holding any of them
 * ("is"), or none of them ("is not").
 */
export function choiceArgs(f: Field, a: Value): Set<string> {
	const out = new Set<string>()
	for (const entry of ids(a)) {
		if (entry.startsWith(GROUP_ARG)) for (const o of groupOptions(f, entry.slice(GROUP_ARG.length))) out.add(o.id)
		else out.add(entry)
	}
	return out
}
const anyOf = (v: Value, a: Value, f: Field) => {
	const want = choiceArgs(f, a)
	return ids(v).some((id) => want.has(id))
}
const choiceOps: FilterOp[] = [
	{ id: 'is', label: 'is', arg: 'choice', test: (v, a, f) => anyOf(v, a, f) },
	{ id: 'is-not', label: 'is not', arg: 'choice', test: (v, a, f) => !anyOf(v, a, f) },
	...EMPTY_OPS,
]
// A multi-choice holds several, so Notion's words are "contains" and "does not contain". The ids
// stay `is` and `is-not`: saved views and servers know them by those.
const multiOps: FilterOp[] = [
	{ ...choiceOps[0], label: 'contains' },
	{ ...choiceOps[1], label: 'does not contain' },
	...EMPTY_OPS,
]

/**
 * Each options list's places by id, so finding an option is one look, not a walk of the list: a
 * field with thousands of options (a video's tags) otherwise cost a walk for every value drawn,
 * which made a fast scroll's frames hundreds of milliseconds. A place is trusted only while the
 * option there still has that id; an id it doesn't know is looked for in the list itself, so a list
 * changed in place (an option added, removed, moved or renamed) is indexed again.
 */
const placesOf = new WeakMap<Choice[], { n: number; at: Map<string, number> }>()
function placeOf(options: Choice[], id: string): number {
	let p = placesOf.get(options)
	const n = options.length
	const at = p?.at.get(id)
	if (p && at !== undefined && options[at]?.id === id) return at
	// An id it doesn't know (a value no option has, or one renamed in place): a walk says.
	if (p && at === undefined && p.n === n && options.findIndex((o) => o.id === id) < 0) return -1
	p = { n, at: new Map() }
	options.forEach((o, i) => p!.at.has(o.id) || p!.at.set(o.id, i))
	placesOf.set(options, p)
	return p.at.get(id) ?? -1
}
export const optionOf = (f: Field, id: string): Choice | undefined => {
	const i = f.options ? placeOf(f.options, id) : -1
	return i < 0 ? undefined : f.options![i]
}
const labelOf = (f: Field, id: string) => optionOf(f, id)?.label ?? id
const optionIndex = (f: Field, id: string) => {
	const i = f.options ? placeOf(f.options, id) : -1
	return i < 0 ? Infinity : i
}

/** What starts the text a choice's editor hands back: no typed or pasted text starts with it (as rich text's, ./rich). */
const PICKED = '\u0001options:'
/**
 * Picked options as text for a source to parse, by id, so names never come into it: two options may
 * have one name, a name may hold a comma, and a value may hold an option that has since been
 * deleted. `add` is the name of a new option picked with them. Nothing picked is ''.
 */
export const pickedText = (ids: string[], add?: string): string => (ids.length || add ? PICKED + JSON.stringify({ ids, add }) : '')
function pickedFrom(t: string): { ids: string[]; add?: string } | null {
	if (!t.startsWith(PICKED)) return null
	try {
		const p = JSON.parse(t.slice(PICKED.length)) as { ids: string[]; add?: string }
		return { ids: p.ids.filter((id) => typeof id === 'string'), ...(typeof p.add === 'string' ? { add: p.add } : {}) }
	} catch {
		return { ids: [] }
	}
}
/** The option a name means: the one written just so, else in any case. */
export const optionNamed = (f: Field, name: string): Choice | undefined => f.options?.find((o) => o.label === name) ?? f.options?.find((o) => o.label.toLowerCase() === name.toLowerCase())

/** Names of options as one line, each that a comma would split (or that starts with a quote) in quotes: `Red, "Red, dark"`. */
export const namesText = (names: string[]) => names.map((n) => (/^"|,/.test(n) ? `"${n.replace(/"/g, '""')}"` : n)).join(', ')
/** Names out of a line of them, with quotes around any that hold a comma (namesText). */
export function namesFrom(t: string): string[] {
	const out: string[] = []
	const re = /\s*(?:"((?:[^"]|"")*)"\s*(?=,|$)|([^,]*))(?:,|$)/y
	while (re.lastIndex < t.length) {
		const m = re.exec(t)!
		out.push((m[1] !== undefined ? m[1].replace(/""/g, '"') : m[2]).trim())
	}
	return out.filter(Boolean)
}

/** Finds options by label (written just so, else in any case); labels that match none are listed in `create`. */
function parseChoices(t: string, f: Field, many: boolean): { value: Value | undefined; create?: string[] } {
	const picked = pickedFrom(t)
	// One choice's whole text may be a name with a comma, or that name in quotes (a CSV made here).
	const labels = picked ? (picked.add ? [picked.add] : []) : many ? namesFrom(t) : optionNamed(f, t.trim()) ? [t.trim()] : t.trim() && /^"(?:[^"]|"")*"$/.test(t.trim()) ? namesFrom(t) : [t.trim()].filter(Boolean)
	const found: string[] = picked ? [...picked.ids] : []
	if (!labels.length && !found.length) return { value: many ? [] : null }
	const create: string[] = []
	for (const l of labels) {
		const o = optionNamed(f, l)
		if (o) found.push(o.id)
		else create.push(l)
	}
	// One option: a new name takes the place of the one there.
	if (!many && !create.length) return { value: found.at(-1)! }
	if (create.length) return { value: undefined, create }
	return { value: many ? [...new Set(found)] : found[0] }
}

const DAY = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' })
const DAY_TIME = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' })
/** Hide-this-year's forms for a date in this year: no year ("Nov 12", "Nov 12, 4:12 PM"). */
const DAY_SHORT = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', timeZone: 'UTC' })
const DAY_TIME_SHORT = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })
// Made once: `toLocaleString` with options builds a formatter on every call, and a table formats
// every number it draws (same output: the default locale, up to six decimals).
const NUMBER = new Intl.NumberFormat(undefined, { maximumFractionDigits: 6 })
/** What groups a number's thousands where this runs: "," (1,234.5), "." (1.234,5), a space or an apostrophe. */
const GROUP = NUMBER.formatToParts(1234567).find((p) => p.type === 'group')?.value ?? ','
/**
 * Text as a number, written as people here or elsewhere write one: "1,234.5", "1.234,5", "1 234,5",
 * "12,34". With both marks the last is the decimal one. One mark alone is a thousands mark only where
 * this place groups with it and three digits follow ("1,234" in the US); else it's the decimal mark,
 * so "1,5" is never 15. NaN when it isn't a number.
 */
export function readNumber(text: string, group = GROUP): number {
	const s = text.replace(/[\s'’\u200e\u200f\u061c]/g, '').replace(/\u2212/g, '-')
	const marks: string[] = s.match(/[.,]/g) ?? []
	const last = marks.at(-1)
	if (!last || (marks.length === 1 && last === '.' && group !== '.')) return s ? Number(s) : NaN
	const groups = (mark: string) => new RegExp(`^[+-]?[1-9]\\d{0,2}(\\${mark}\\d{3})+$`).test(s)
	const other = last === '.' ? ',' : '.'
	if (marks.includes(other)) return marks.indexOf(last) === marks.length - 1 ? Number(s.replaceAll(other, '').replace(last, '.')) : NaN
	if (marks.length === 1) return Number(groups(last) && group === last ? s.replace(last, '') : s.replace(last, '.'))
	// Several: thousands ("1.234.567"), or the Indian "12,34,567".
	return groups(last) || last === ',' ? Number(s.replaceAll(last, '')) : NaN
}
/** A number's digits, all of them, that readNumber reads back the same in every place ("1.2340": where a point groups, "1.234" is a thousand). */
const wholeNumber = (n: number) => String(n).replace(/^(-?[1-9]\d{0,2}\.\d{3})$/, GROUP === '.' ? '$10' : '$1')
const pad = (n: number) => String(n).padStart(2, '0')
/** A number field's own formatter (Field.numberFormat, Field.decimals), made once per setting. */
const NUMBERS = new Map<string, Intl.NumberFormat>()
function numberText(v: number, f: Field): string {
	// An ID (Field.auto) shows as a ticket number: its prefix and the number, no grouping ("TASK-1234").
	if (f.auto === 'id') return f.idPrefix ? `${f.idPrefix}-${v}` : String(v)
	if (f.numberFormat !== 'plain' && f.decimals === undefined) return NUMBER.format(v)
	const d = f.decimals === undefined ? undefined : Math.max(0, Math.min(8, Math.round(f.decimals)))
	const key = `${f.numberFormat ?? ''}:${d ?? ''}`
	let nf = NUMBERS.get(key)
	if (!nf) NUMBERS.set(key, (nf = new Intl.NumberFormat(undefined, { useGrouping: f.numberFormat !== 'plain', ...(d === undefined ? { maximumFractionDigits: 6 } : { minimumFractionDigits: d, maximumFractionDigits: d }) })))
	return nf.format(v)
}
const TIMES = new Map<string, Intl.DateTimeFormat>()
/** A moment's time of day in the field's clock (Field.timeFormat): "4:12 PM" or "16:12". */
function timeText(d: Date, f: Field): string {
	const key = f.timeFormat ?? ''
	let tf = TIMES.get(key)
	if (!tf) TIMES.set(key, (tf = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit', ...(f.timeFormat ? { hour12: f.timeFormat === '12h' } : {}) })))
	return tf.format(d)
}
/** A date in the field's Date format (Field.dateFormat; `relative` is drawn by its cell, and reads as Full date here). */
function dateText(v: string, f: Field): string {
	const day = isDate(v)
	const moment = !day && isDateTime(v)
	if (!day && !moment) return ''
	const fmt = f.dateFormat
	const at = day ? new Date(`${v}T00:00`) : new Date(v)
	// Full date without the year for a date in this year (hide-year): recent dates read short.
	const short = fmt === 'hide-year' && at.getFullYear() === new Date().getFullYear()
	if ((!fmt || fmt === 'full' || fmt === 'relative' || fmt === 'hide-year') && !f.timeFormat) return day ? (short ? DAY_SHORT : DAY).format(new Date(v)) : (short ? DAY_TIME_SHORT : DAY_TIME).format(new Date(v))
	const [y, m, dd] = [String(at.getFullYear()), pad(at.getMonth() + 1), pad(at.getDate())]
	const date = fmt === 'mdy' ? `${m}/${dd}/${y}` : fmt === 'dmy' ? `${dd}/${m}/${y}` : fmt === 'ymd' ? `${y}/${m}/${dd}` : (short ? DAY_SHORT : DAY).format(new Date(`${y}-${m}-${dd}`))
	return moment ? `${date} ${timeText(at, f)}` : date
}
/** A day, `YYYY-MM-DD`. */
const isDate = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s))
/** A moment, ISO 8601: `YYYY-MM-DDTHH:mm`, seconds and a zone (`Z`, `+02:00`) optional; with no zone it's local time. */
const isDateTime = (s: string) => /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?$/i.test(s) && !Number.isNaN(Date.parse(s))
/** The local day a date value falls on, `YYYY-MM-DD` (a day is its own), or '' when it isn't one. */
export function dayOf(v: Value): string {
	if (typeof v !== 'string') return ''
	if (isDate(v)) return v
	if (!isDateTime(v)) return ''
	const d = new Date(v)
	return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}
/** Whether a date value carries a time of day (an ISO timestamp) rather than being a whole day. */
export const hasTime = (v: Value) => typeof v === 'string' && isDateTime(v)
/** A date value as a date input's text: `YYYY-MM-DD` for a day, local `YYYY-MM-DDTHH:mm` (a datetime-local input's) for a moment. */
export function dateInputText(v: Value): string {
	if (typeof v !== 'string') return ''
	if (!isDateTime(v)) return v
	const d = new Date(v)
	return `${dayOf(v)}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}
/** When a date value happens, in ms: a day is its local midnight, so days and moments sort together. */
function timeOf(v: Value): number {
	if (typeof v !== 'string') return NaN
	if (isDate(v)) {
		const [y, m, d] = v.split('-').map(Number)
		return new Date(y, m - 1, d).getTime()
	}
	return isDateTime(v) ? Date.parse(v) : NaN
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']
/** The day a date starts with, in the forms people write one: `[pattern, year, month, day]`, each a group of it (0: left out). */
const MONTH = '(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\\.?'
const MONTH_DAY = '(\\d{1,2})(?:st|nd|rd|th)?'
const DAYS: [RegExp, number, number, number][] = (
	[
		// 2026-1-5, 2026/11/12
		['(\\d{4})([-/.])(\\d{1,2})\\2(\\d{1,2})', 1, 3, 4],
		// 11/12/2026, 11-12-2026, 11/12/26: month first
		['(\\d{1,2})([-/.])(\\d{1,2})\\2(\\d{4}|\\d{2})', 4, 1, 3],
		['(\\d{1,2})/(\\d{1,2})', 0, 1, 2],
		// Nov 12, 2026; November 12
		[`${MONTH}[ -]?${MONTH_DAY}(?:,? ?-?(\\d{4}))?`, 3, 1, 2],
		// 12 Nov 2026, 12-Nov-26
		[`${MONTH_DAY}[ -]?(?:of )?${MONTH}(?:,?[ -]?(\\d{4}|\\d{2}(?! ?[ap:])))?`, 3, 2, 1],
		// Nov 2026: its first day
		[`${MONTH} (\\d{4})`, 2, 1, 0],
	] as const
).map(([p, y, m, d]) => [new RegExp(`^${p}(?![\\d/.-])`), y, m, d])
const TIME = /^(?:t|,? ?(?:at )?)(\d{1,2})(?::(\d{2})(?::(\d{2})(?:\.\d+)?)?)? ?([ap])?\.?(?:m\.?)? ?(z|(?:gmt|utc)?(?:[+-]\d{2}:?\d{2})?)(?: ?\([^)]*\))?$/

/**
 * Text as a date: `YYYY-MM-DD`, an ISO timestamp (kept as it is), or a date as people write one
 * ("Nov 12 2026", "12 November", "11/12/2026", "Thu, Nov 12 2026 3:45 pm"). Text with a time of day
 * becomes a local `YYYY-MM-DDTHH:mm`; without one, a day. No year is this year, no day the month's
 * first. Anything else isn't a date, however many numbers are in it ("Item 5"), and nor is a day that
 * isn't on the calendar (Feb 30).
 */
export function parseDate(t: string, now = new Date()): string | undefined {
	const typed = t.trim()
	const real = (y: number, m: number, d: number) => m >= 1 && m <= 12 && d >= 1 && d <= new Date(y, m, 0).getDate()
	if (isDate(typed) || isDateTime(typed)) return real(...(typed.slice(0, 10).split('-').map(Number) as [number, number, number])) ? typed : undefined
	const s = typed.toLowerCase().replace(/\s+/g, ' ').replace(/^(?:mon|tue(?:s)?|wed(?:nes)?|thu(?:rs|r)?|fri|sat(?:ur)?|sun)(?:day)?\.?,? /, '')
	for (const [form, y, m, d] of DAYS) {
		const at = form.exec(s)
		if (!at) continue
		const n = y && at[y] ? Number(at[y]) : now.getFullYear()
		const year = at[y]?.length === 2 && y ? n + (n < 50 ? 2000 : 1900) : n
		const month = MONTHS.indexOf(at[m].slice(0, 3)) + 1 || Number(at[m])
		const day = d ? Number(at[d]) : 1
		if (!real(year, month, day)) return undefined
		const key = `${String(year).padStart(4, '0')}-${pad(month)}-${pad(day)}`
		const rest = s.slice(at[0].length)
		if (!rest) return key
		const c = TIME.exec(rest)
		if (!c || !(c[2] || c[4])) return undefined
		const h = Number(c[1])
		const hour = c[4] ? (h % 12) + (c[4] === 'p' ? 12 : 0) : h
		if (h > 23 || (c[4] && (h < 1 || h > 12)) || Number(c[2] ?? 0) > 59 || Number(c[3] ?? 0) > 59) return undefined
		const local = `${key}T${pad(hour)}:${c[2] ?? '00'}${Number(c[3] ?? 0) ? `:${c[3]}` : ''}`
		if (!c[5]) return local
		// A zone: the same moment, on this computer's clock.
		const zone = c[5].replace(/^(?:gmt|utc)/, '') || 'z'
		const moment = new Date(local + zone)
		if (Number.isNaN(moment.getTime())) return undefined
		const sec = moment.getSeconds()
		return `${moment.getFullYear()}-${pad(moment.getMonth() + 1)}-${pad(moment.getDate())}T${pad(moment.getHours())}:${pad(moment.getMinutes())}${sec ? `:${pad(sec)}` : ''}`
	}
	return undefined
}

// A date filter compares days: a timestamp is on the day it falls on (locally), a day is its own.
// A test's value is a date or a day by name ("today", "one_week_ago": core/relative-dates), worked
// out on the viewer's calendar each time the test runs, so a saved rule keeps meaning "today".
/** The day a date rule's value stands for now: a named day's, else the date's own ('' when it's neither). */
const dayArg = (a: Value) => relativeDay(a, new Date()) ?? dayOf(a)
const days = { arg: 'date', argChoices: RELATIVE_DAYS, argLabel: 'Custom date' } as const
const dateOps: FilterOp[] = [
	{ id: 'is', label: 'is', ...days, test: (v, a) => !isEmpty(v) && dayOf(v) === dayArg(a) },
	{ id: 'before', label: 'is before', ...days, test: (v, a) => !!dayOf(v) && dayOf(v) < dayArg(a) },
	{ id: 'after', label: 'is after', ...days, test: (v, a) => !!dayOf(v) && dayOf(v) > dayArg(a) },
	{ id: 'on-or-before', label: 'is on or before', ...days, test: (v, a) => !!dayOf(v) && !!dayArg(a) && dayOf(v) <= dayArg(a) },
	{ id: 'on-or-after', label: 'is on or after', ...days, test: (v, a) => !!dayOf(v) && !!dayArg(a) && dayOf(v) >= dayArg(a) },
	{
		id: 'between',
		label: 'is between',
		arg: 'date',
		argKind: 'range',
		test: (v, a) => {
			const d = dayOf(v)
			const range = dateRange(a)
			return !!d && !!range && d >= range[0] && d <= range[1]
		},
	},
	// Notion's name for it. The id stays `within`: saved views and servers know it by that.
	{
		id: 'within',
		label: 'is relative to today',
		arg: 'date',
		argKind: 'span',
		argChoices: RELATIVE_SPANS,
		argTyped: false,
		argName: relativeSpanLabel,
		test: (v, a) => {
			const d = dayOf(v)
			const span = relativeSpan(a, new Date())
			return !!d && !!span && d >= span[0] && d <= span[1]
		},
	},
	...EMPTY_OPS,
]

const refName = (id: string) => refInfo(id).name
/** The names of the things a ref value points at. */
export const refNames = (v: Value) => ids(v).map(refName)
const refText = (v: Value) => ids(v).map(refName).join(', ')
/** Whether a ref value holds any of the things a rule picked: by id, or by name (a rule typed before refs were picked from a list). */
const refAny = (v: Value, a: Value) => {
	const want = ids(a)
	const names = new Set(want.map((x) => x.toLowerCase()))
	return ids(v).some((id) => want.includes(id) || names.has(refName(id).toLowerCase()))
}
// Notion's relation tests, picked from the things the field points at, then its name test and
// "is broken": a ref to something that has since been deleted. The ids stay `is` and `contains`:
// saved views and servers know them by those.
const refOps: FilterOp[] = [
	{ id: 'is', label: 'contains', arg: 'ref', test: (v, a) => refAny(v, a) },
	{ id: 'is-not', label: 'does not contain', arg: 'ref', test: (v, a) => !refAny(v, a) },
	{ id: 'contains', label: 'name contains', arg: 'text', test: (v, a) => refText(v).toLowerCase().includes(text(a).toLowerCase()) },
	{ id: 'gone', label: 'is broken', test: (v) => ids(v).some((id) => refInfo(id).gone === true) },
	...EMPTY_OPS,
]

export const TYPES: Record<FieldType, TypeDef> = {
	text: {
		label: 'Text',
		format: text,
		// The rich editor's text keeps its marks (./rich); typed or pasted text is plain.
		parse: (t, f) => ({ value: f.plain ? t : fromEditorText(t) }),
		compare: (a, b) => byEmptyLast(a, b, () => collator.compare(text(a), text(b))),
		ops: textOps,
		groups: (v) => (isEmpty(v) ? [] : [{ key: text(v), label: text(v) }]),
		intoGroup: (_v, _from, to) => (to === NO_GROUP ? null : to),
		freeText: true,
	},
	url: {
		label: 'Link',
		format: text,
		parse: (t) => ({ value: t.trim() }),
		compare: (a, b) => byEmptyLast(a, b, () => collator.compare(text(a), text(b))),
		ops: textOps,
		groups: (v) => (isEmpty(v) ? [] : [{ key: text(v), label: text(v).replace(/^https?:\/\/(www\.)?/, '') }]),
		intoGroup: (_v, _from, to) => (to === NO_GROUP ? null : to),
		freeText: true,
	},
	email: {
		label: 'Email',
		format: text,
		parse: (t) => ({ value: t.trim() }),
		compare: (a, b) => byEmptyLast(a, b, () => collator.compare(text(a), text(b))),
		ops: textOps,
		groups: (v) => (isEmpty(v) ? [] : [{ key: text(v).toLowerCase(), label: text(v) }]),
		intoGroup: (_v, _from, to) => (to === NO_GROUP ? null : to),
		freeText: true,
	},
	phone: {
		label: 'Phone',
		format: text,
		// Kept as typed: "(555) 010-2030" and "+44 20 7946 0000" both stay as they are.
		parse: (t) => ({ value: t.trim() }),
		compare: (a, b) => byEmptyLast(a, b, () => collator.compare(text(a), text(b))),
		ops: textOps,
		groups: (v) => (isEmpty(v) ? [] : [{ key: text(v), label: text(v) }]),
		intoGroup: (_v, _from, to) => (to === NO_GROUP ? null : to),
		freeText: true,
	},
	number: {
		label: 'Number',
		format: (v, f) => (typeof v === 'number' ? numberText(v, f) : ''),
		// The field's own unit may come with it ("1 h", "$12": a pasted or copied value) and is left off.
		parse: (t, f) => {
			let s = t.replace(/\s/g, '')
			if (f.auto === 'id' && f.idPrefix && s.toLowerCase().startsWith(`${f.idPrefix.toLowerCase()}-`)) s = s.slice(f.idPrefix.length + 1)
			const unit = f.unit?.replace(/\s/g, '')
			if (unit && s.startsWith(unit)) s = s.slice(unit.length)
			else if (unit && s.endsWith(unit)) s = s.slice(0, -unit.length)
			if (!s) return { value: null }
			const n = readNumber(s)
			return { value: Number.isFinite(n) ? n : undefined }
		},
		compare: (a, b) => byEmptyLast(a, b, () => numbersFirst(num(a), num(b), a, b)),
		ops: numberOps,
		groups: (v) => (typeof v === 'number' ? [{ key: String(v), label: v.toLocaleString() }] : []),
		intoGroup: (_v, _from, to) => (to === NO_GROUP ? null : Number(to)),
		freeText: true,
		numeric: true,
		align: 'end',
	},
	date: {
		label: 'Date',
		// A day shows as one ("Nov 12, 2026"); a timestamp with its local time ("Nov 12, 2026, 3:45 PM").
		format: (v, f) => (typeof v !== 'string' ? '' : dateText(v, f)),
		parse: (t) => (t.trim() ? { value: parseDate(t) } : { value: null }),
		compare: (a, b) => byEmptyLast(a, b, () => numbersFirst(timeOf(a), timeOf(b), a, b) || String(a).localeCompare(String(b))),
		ops: dateOps,
		// Dates group by month, or as the view's Date by says (Field.dateBy); a timestamp by the local day it falls on.
		groups: (v, f) => {
			const day = dayOf(v)
			return day ? [dateGroup(day, f.dateBy, undefined, f.weekStart)] : []
		},
		freeText: true,
	},
	choice: {
		label: 'Choice',
		format: (v, f) => (typeof v === 'string' && v ? labelOf(f, v) : ''),
		parse: (t, f) => parseChoices(t, f, false),
		compare: (a, b, f) => byEmptyLast(a, b, () => optionIndex(f, String(a)) - optionIndex(f, String(b))),
		ops: choiceOps,
		groups: (v, f) => (typeof v === 'string' && v ? [{ key: v, label: labelOf(f, v), hue: optionOf(f, v)?.hue }] : []),
		intoGroup: (_v, _from, to) => (to === NO_GROUP ? null : to),
		groupOrder: (f) => f.options?.map((o) => o.id) ?? [],
		freeText: false,
	},
	multi: {
		label: 'Multi-choice',
		format: (v, f) => ids(v).map((id) => labelOf(f, id)).join(', '),
		parse: (t, f) => parseChoices(t, f, true),
		compare: (a, b, f) => byEmptyLast(a, b, () => Math.min(...ids(a).map((x) => optionIndex(f, x))) - Math.min(...ids(b).map((x) => optionIndex(f, x)))),
		ops: multiOps,
		groups: (v, f) => ids(v).map((id) => ({ key: id, label: labelOf(f, id), hue: optionOf(f, id)?.hue })),
		intoGroup: (v, from, to) => [...new Set([...ids(v).filter((id) => id !== from), ...(to === NO_GROUP ? [] : [to])])],
		groupOrder: (f) => f.options?.map((o) => o.id) ?? [],
		freeText: false,
	},
	checkbox: {
		label: 'Checkbox',
		format: (v) => (v === true ? 'Yes' : 'No'),
		parse: (t) => {
			const s = t.trim().toLowerCase()
			if (['yes', 'true', '1', 'x', '✓', 'checked', 'done'].includes(s)) return { value: true }
			if (['no', 'false', '0', '', 'unchecked'].includes(s)) return { value: false }
			return { value: undefined }
		},
		compare: (a, b) => Number(b === true) - Number(a === true),
		ops: [
			{ id: 'checked', label: 'is checked', test: (v) => v === true },
			{ id: 'unchecked', label: 'is not checked', test: (v) => v !== true },
		],
		groups: (v) => [v === true ? { key: 'yes', label: 'Checked' } : { key: 'no', label: 'Not checked' }],
		intoGroup: (_v, _from, to) => to === 'yes',
		groupOrder: () => ['yes', 'no'],
		groupOf: (key) => (key === 'yes' ? { key: 'yes', label: 'Checked' } : { key: 'no', label: 'Not checked' }),
		freeText: false,
	},
	ref: {
		label: 'Reference',
		format: refText,
		// Ids, or whole names (parseRef), comma-separated when the field holds several.
		parse: (t, f) => {
			const picked = pickedFrom(t)
			if (picked) return { value: f.many ? picked.ids : (picked.ids[0] ?? null) }
			const parts = (f.many ? namesFrom(t) : [t.trim()]).filter(Boolean)
			if (!parts.length) return { value: f.many ? [] : null }
			const found = parts.map((p) => parseRef(p, f.refKinds))
			if (found.some((id) => id === undefined)) return { value: undefined }
			return { value: f.many ? [...new Set(found as string[])] : found[0]! }
		},
		compare: (a, b) => byEmptyLast(a, b, () => collator.compare(refText(a), refText(b))),
		ops: refOps,
		groups: (v) => ids(v).map((id) => ({ key: id, label: refName(id) })),
		groupList: (f) => refResolver()?.groupList?.(f.refKinds),
		intoGroup: (v, from, to, f) => (f.many ? [...new Set([...ids(v).filter((id) => id !== from), ...(to === NO_GROUP ? [] : [to])])] : to === NO_GROUP ? null : to),
		freeText: true,
	},
	image: {
		label: 'Image',
		format: text,
		parse: (t) => ({ value: t.trim() }),
		compare: (a, b) => byEmptyLast(a, b, () => 0),
		ops: EMPTY_OPS,
		groups: () => [],
		freeText: false,
	},
}

/**
 * What a field's values mean. Ask this, not TYPES[f.type]. `kinds` is the source's registry of
 * field kinds (`source.kinds`, ./kinds): with it, a field that names a kind gets its stored type's
 * definition with the kind's parts over it. Without one, or for a field with no kind, the stored type's.
 */
export const typeOf = (f: Field, kinds?: KindDefs): TypeDef => (f.kind !== undefined && kinds?.def(f)) || TYPES[f.type]
/** Whether a field's options are picked by id (pickedText): its kind doesn't read text its own way. */
export const picksById = (f: Field, kinds?: KindDefs) => (f.type === 'choice' || f.type === 'multi') && typeOf(f, kinds).parse === TYPES[f.type].parse
/**
 * Text typed or pasted over the value `v`, with the names of the links it has already standing for
 * those same links: adding one to a list never swaps or refuses another whose name two things share.
 */
export function keepLinks(text: string, v: Value, f: Field, kinds?: KindDefs): string {
	if (f.type !== 'ref' || typeOf(f, kinds).parse !== TYPES.ref.parse) return text
	const held = [...ids(v)]
	const found = (f.many ? namesFrom(text) : [text.trim()]).map((name) => {
		const at = held.findIndex((id) => refName(id) === name)
		return at < 0 ? parseRef(name, f.refKinds) : held.splice(at, 1)[0]
	})
	return found.every((id) => id !== undefined) ? pickedText([...new Set(found)]) : text
}
/**
 * The text a value's editor opens with, and hands back when it's closed with nothing typed. Compare
 * with it to tell whether anything was: a value is not always what its text says (a number shown
 * rounded, two options with one name).
 */
export function editText(v: Value, f: Field, kinds?: KindDefs): string {
	if (picksById(f, kinds)) return pickedText(ids(v))
	if (f.type === 'date') return typeof v === 'string' ? v : ''
	if (f.type === 'ref') return exactText(v, f, kinds)
	return isRich(v) && f.type === 'text' && !f.plain && !f.primary ? richText(v.rich) : formatValue(v, f, kinds)
}
/** A value as one line of text, as its field's kind (or stored type) writes it. */
export const formatValue = (v: Value, f: Field, kinds?: KindDefs) => (givesNumber(v, f) ? TYPES.number.format(v, f) : typeOf(f, kinds).format(v, f))
/**
 * A value as text that reads back as the same value, for a file (Export as CSV): a number with all
 * its digits and no commas, a date as `YYYY-MM-DD` or its ISO timestamp, a name with a comma in it in
 * quotes. A kind that writes values its own way, and an ID, are as they show.
 */
export function exactText(v: Value, f: Field, kinds?: KindDefs): string {
	const t = typeOf(f, kinds)
	if (t.format !== TYPES[f.type].format || f.auto === 'id') return formatValue(v, f, kinds)
	if (typeof v === 'number') return wholeNumber(v)
	if (f.type === 'date') return typeof v === 'string' && (isDate(v) || isDateTime(v)) ? v : ''
	if (f.type === 'multi') return namesText(ids(v).map((id) => labelOf(f, id)))
	if (f.type === 'ref' && f.many) return namesText(ids(v).map(refName))
	return t.format(v, f)
}
/**
 * A formula's number in a property that isn't a Number (its runner gives a number to a text
 * property): it reads, aligns and lines up its digits as a Number's value does.
 */
export const givesNumber = (v: Value, f: Field): v is number => typeof v === 'number' && f.formula !== undefined && f.type !== 'number'
/**
 * Fields a view can group by. Not a picture or a link, and not the title: every row has its own,
 * so it would make a group per row (as in Notion, which offers no grouping by title). This also
 * keeps a board, which groups by the first field that can, off the title.
 */
export const groupable = (f: Field) => f.type !== 'image' && f.type !== 'url' && f.type !== 'email' && f.type !== 'phone' && !f.primary

/** Whether text reads as an email address: something, an @, and a domain with a dot. A value that doesn't is kept, and shown as not one. */
export const isEmail = (v: Value): v is string => typeof v === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@.]+$/.test(v.trim())
/**
 * A phone number as a `tel:` link: its digits, with a leading + kept, or null when it has fewer than
 * three digits or holds letters (an extension's "ext" or "x" is dropped with what follows).
 */
export function telHref(v: Value): string | null {
	if (typeof v !== 'string') return null
	const main = v.trim().split(/\s*(?:ext\.?|x)\s*\d+$/i)[0]
	if (/[a-z]/i.test(main)) return null
	const digits = main.replace(/[^\d]/g, '')
	return digits.length >= 3 ? `tel:${main.trim().startsWith('+') ? '+' : ''}${digits}` : null
}
