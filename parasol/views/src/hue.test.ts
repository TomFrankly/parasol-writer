import { describe, expect, it } from 'vitest'
import { asHue, choiceHue, isHue } from './hue'

describe('choiceHue', () => {
	it('gives an option hue as a Hue, gray when it is none', () => {
		expect(choiceHue({ hue: 'teal' })).toBe('teal')
		expect(choiceHue({ hue: 'chartreuse' })).toBe('gray')
		expect(choiceHue({})).toBe('gray')
		expect(choiceHue('red')).toBe('red')
		expect(choiceHue(undefined, 'blue')).toBe('blue')
		expect(isHue('violet')).toBe(true)
	})
})

describe('asHue', () => {
	it('keeps a hue from untyped data and drops anything else', () => {
		const json: unknown[] = ['teal', 'chartreuse', 3, null, undefined]
		expect(json.map(asHue)).toEqual(['teal', undefined, undefined, undefined, undefined])
	})
})
