/**
 * How a sort's direction reads for its property's type, so a sort card says what it does
 * ("P1 first", "Old → New") rather than "Ascending".
 */
import type { Field } from '../core/model'

export function dirLabel(f: Field, dir: 'asc' | 'desc'): string {
	const asc = dir === 'asc'
	switch (f.type) {
		case 'choice':
		case 'multi': {
			const o = f.options ?? []
			if (o.length > 1) return `${(asc ? o[0] : o[o.length - 1]).label} first`
			return asc ? 'In option order' : 'Option order reversed'
		}
		case 'number':
			return asc ? '1 → 9' : '9 → 1'
		case 'date':
			return asc ? 'Old → New' : 'New → Old'
		case 'checkbox':
			return asc ? 'Checked first' : 'Unchecked first'
		default:
			return asc ? 'A → Z' : 'Z → A'
	}
}
