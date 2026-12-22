// A number read from text written here or in another country is that number, never another one.
import { describe, expect, it } from 'vitest'
import { readNumber } from './types'

const LOCALES = ['en-US', 'de-DE', 'fr-FR', 'es-ES', 'pt-BR', 'sv-SE', 'de-CH', 'en-IN', 'pl-PL', 'it-IT']
const groupOf = (l: string) => new Intl.NumberFormat(l).formatToParts(1234567).find((p) => p.type === 'group')?.value ?? ','

describe('a number typed or pasted', () => {
	it.each(LOCALES)('as %s shows it reads back the same there', (l) => {
		const shown = new Intl.NumberFormat(l, { maximumFractionDigits: 6 })
		for (const n of [0, 5, -5, 1.5, 0.123, 12.34, 999.999, 1234, -1234.5, 12345.678, 1234567, 1234567.891, 98765432.1]) expect([l, shown.format(n), readNumber(shown.format(n), groupOf(l))]).toEqual([l, shown.format(n), n])
	})
	it('from elsewhere keeps its decimals', () => {
		const us: Record<string, number> = { '1,5': 1.5, '12,34': 12.34, '1,234': 1234, '1.234': 1.234, '1.234,56': 1234.56, '1,234.56': 1234.56, '1.234.567': 1234567, '1,234,567': 1234567, '12,34,567': 1234567, '1 234,5': 1234.5, '0,123': 0.123, '1e3': 1000, '-0,5': -0.5, '−5': -5 }
		for (const [t, n] of Object.entries(us)) expect([t, readNumber(t, ',')]).toEqual([t, n])
		for (const [t, n] of Object.entries({ '1.234': 1234, '1.5': 1.5, '1.2340': 1.234, '0.123': 0.123, '1,234': 1.234 })) expect([t, readNumber(t, '.')]).toEqual([t, n])
	})
	it('that isn’t one is not made one', () => {
		for (const t of ['', 'abc', '1.2.3', '1,2.3,4', '12 Nov', '1-2', '..', ',']) expect([t, readNumber(t, ',')]).toEqual([t, NaN])
	})
})
