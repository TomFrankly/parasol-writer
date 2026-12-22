/**
 * A value read as another type, for a property whose type changed: as text, read again by the new
 * type, with nothing made up. Options keep their ids between Select and Multi-select. Text that shows
 * less than the value holds (a number's rounded digits, a day as day/month/year) goes over whole.
 */
import type { Choice, Field, Value } from './model'
import { exactText, formatValue, isEmpty, namesText, optionOf, refNames, typeOf } from './types'
import type { KindDefs } from './kinds'
import { refKind } from './refs'

const choices = (f: Field) => f.type === 'choice' || f.type === 'multi'
const listed = (v: Value) => (Array.isArray(v) ? v : typeof v === 'string' && v ? [v] : [])

/** The value `v` of `from` as one of `to`: `value` (undefined: it doesn't fit), and `create`, the options to add first and read again. */
export function convertValue(v: Value, from: Field, to: Field, kinds?: KindDefs): { value: Value | undefined; create?: string[] } {
	const now = typeOf(to, kinds)
	if (isEmpty(v)) return now.parse('', to)
	const ids = choices(from) || from.type === 'ref' ? listed(v) : []
	const many = to.type === 'multi' || (to.type === 'ref' && !!to.many)
	if (ids.length && choices(from) && choices(to) && ids.every((id) => optionOf(to, id))) return { value: many ? ids : ids[0] }
	// Links stay the things they point at, whatever else has their names.
	if (ids.length && from.type === 'ref' && to.type === 'ref' && now === typeOf(from, kinds) && ids.every((id) => !to.refKinds?.length || to.refKinds.includes(refKind(id)))) return { value: many ? ids : ids[0] }
	const names = ids.length ? (choices(from) ? ids.map((id) => optionOf(from, id)?.label ?? id) : refNames(ids)) : []
	// One of several stays the first of them, never their names joined into a new one.
	if (names.length && many) return now.parse(namesText(names), to)
	if (names.length && (to.type === 'choice' || to.type === 'ref')) return now.parse(names[0], to)
	const shown = formatValue(v, from, kinds)
	const whole = names.length || JSON.stringify(typeOf(from, kinds).parse(shown, from).value) === JSON.stringify(v)
	return now.parse(whole ? shown : exactText(v, from, kinds), to)
}

/**
 * A value whose property may have changed type since it was kept (a deleted row's, back from the
 * trash): the value when it's already of the property's type, else read again as it (an option by its
 * name). One that doesn't fit is left as it was, so changing the type back shows it again.
 */
export function valueForNow(v: Value, f: Field, kinds?: KindDefs): Value {
	const list = Array.isArray(v)
	const right =
		f.type === 'multi' ? list : f.type === 'choice' || f.type === 'ref' ? list || typeof v === 'string' : f.type === 'number' ? typeof v === 'number' : f.type === 'checkbox' ? typeof v === 'boolean' : typeof v === 'string' || (!!v && typeof v === 'object' && !list)
	const own = listed(v).filter((id) => f.options?.some((o: Choice) => o.id === id))
	// Its options are still the property's own, so their names can be read whatever its type is now.
	const from = own.length ? 'multi' : typeof v === 'number' ? 'number' : typeof v === 'boolean' ? 'checkbox' : list ? 'multi' : 'text'
	if (isEmpty(v) || (right && (choices(f) || !own.length))) return v
	return convertValue(v, { id: f.id, name: f.name, type: from, options: f.options }, f, kinds).value ?? v
}
