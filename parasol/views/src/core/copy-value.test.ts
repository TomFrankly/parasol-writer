/** A value's copy button copies it as plain text, the way it reads (pages and table cells). */
import { describe, expect, it } from 'vitest'
import { copyValueText } from './commands'
import type { Field } from './model'
import { formatValue } from './types'

const f = (x: Partial<Field> & Pick<Field, 'type'>): Field => ({ id: 'f', name: 'F', ...x }) as Field

describe('copyValueText', () => {
	it('copies text, a link as its address, and a number with its unit as shown', () => {
		expect(copyValueText('Mocha', f({ type: 'text' }))).toBe('Mocha')
		expect(copyValueText('https://example.com/a', f({ type: 'url' }))).toBe('https://example.com/a')
		expect(copyValueText(1234.5, f({ type: 'number' }))).toBe((1234.5).toLocaleString(undefined, { maximumFractionDigits: 6 }))
		expect(copyValueText(12, f({ type: 'number', unit: '$' }))).toBe('$12')
		expect(copyValueText(3, f({ type: 'number', unit: 'h' }))).toBe('3 h')
		expect(copyValueText(40, f({ type: 'number', unit: '%' }))).toBe('40%')
	})

	it('copies a date as shown and a multi-choice comma-separated', () => {
		const day = f({ type: 'date' })
		expect(copyValueText('2026-11-12', day)).toBe(formatValue('2026-11-12', day))
		expect(copyValueText('2026-11-12', day)).toMatch(/Nov.*12.*2026/)
		const options = [
			{ id: 'a', label: 'Alpha' },
			{ id: 'b', label: 'Beta' },
		]
		expect(copyValueText(['a', 'b'], f({ type: 'multi', options }))).toBe('Alpha, Beta')
		expect(copyValueText('b', f({ type: 'choice', options }))).toBe('Beta')
	})

	it('has nothing to copy for an empty value, a checkbox, a picture or the page icon', () => {
		expect(copyValueText(null, f({ type: 'text' }))).toBe('')
		expect(copyValueText('', f({ type: 'text' }))).toBe('')
		expect(copyValueText([], f({ type: 'multi' }))).toBe('')
		expect(copyValueText(true, f({ type: 'checkbox' }))).toBe('')
		expect(copyValueText('https://x.test/a.png', f({ type: 'image' }))).toBe('')
		expect(copyValueText('🍵', f({ type: 'text', pageIcon: true }))).toBe('')
	})
})
