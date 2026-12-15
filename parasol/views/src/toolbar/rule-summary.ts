/**
 * What a filter rule's chip says: Notion's "Status: Done", "Due: This week". The property and its
 * value read with a colon for the type's first test, "is", "is between" and "is relative to today"; any other test is
 * spelled out ("Due is before Today"); a test with no value reads alone ("Due is empty"); a rule
 * still waiting for its value is just the property.
 */
import type { Field, Value } from '../core/model'
import type { KindDefs } from '../core/kinds'
import { formatValue, isEmpty, type FilterOp } from '../core/types'
import { pickedIds, pickedLabel } from './pick-values'
import { dateRange } from '../core/relative-dates'

/** The rule's value as the chip names it: an option's label, a named day or span, else the value as its type formats it. */
export function ruleValueText(f: Field, op: FilterOp, value: Value, kinds?: KindDefs): string {
	if (isEmpty(value)) return ''
	// Each option, group or thing picked, by name ("Planned, Building").
	if (op.arg === 'choice' || op.arg === 'ref') return pickedIds(value).map((id) => pickedLabel(f, id)).filter(Boolean).join(', ')
	const named = op.argChoices?.find((c) => c.value === value)?.label ?? op.argName?.(value)
	if (named) return named
	if (op.argKind === 'range') {
		const r = dateRange(value)
		return r ? `${formatValue(r[0], f, kinds)} – ${formatValue(r[1], f, kinds)}` : ''
	}
	if (op.arg === 'date') return formatValue(value, f, kinds) || String(value)
	return String(value)
}

export function ruleSummary(f: Field, ops: FilterOp[], op: FilterOp, value: Value, kinds?: KindDefs): string {
	if (!op.arg) return `${f.name} ${op.label}`
	const text = ruleValueText(f, op, value, kinds)
	if (!text) return f.name
	return op === ops[0] || op.id === 'is' || op.id === 'within' || op.id === 'between' ? `${f.name}: ${text}` : `${f.name} ${op.label} ${text}`
}
