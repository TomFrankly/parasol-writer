import { describe, expect, it } from 'vitest'
import type { Choice, Field } from './model'
import { optionOf } from './types'

const field = (options: Choice[]): Field => ({ id: 'tags', name: 'Tags', type: 'multi', options })

describe('optionOf', () => {
	it('finds an option among thousands at once, and none for an id no option has', () => {
		const f = field(Array.from({ length: 5000 }, (_, i) => ({ id: `t${i}`, label: `Tag ${i}` })))
		expect(optionOf(f, 't4999')?.label).toBe('Tag 4999')
		expect(optionOf(f, 't0')?.label).toBe('Tag 0')
		expect(optionOf(f, 'nope')).toBeUndefined()
	})

	it('follows a list changed in place: added, removed, moved and renamed options', () => {
		const options: Choice[] = [
			{ id: 'a', label: 'A' },
			{ id: 'b', label: 'B' },
		]
		const f = field(options)
		expect(optionOf(f, 'b')?.label).toBe('B')
		options.push({ id: 'c', label: 'C' })
		expect(optionOf(f, 'c')?.label).toBe('C')
		options.splice(0, 1)
		expect(optionOf(f, 'a')).toBeUndefined()
		expect(optionOf(f, 'b')?.label).toBe('B')
		options.reverse()
		expect(optionOf(f, 'b')?.label).toBe('B')
		options[0] = { id: 'd', label: 'D' }
		expect(optionOf(f, 'd')?.label).toBe('D')
		expect(optionOf(f, 'c')).toBeUndefined()
	})
})
