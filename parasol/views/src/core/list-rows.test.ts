// A List view's row options (2026-11-23): picture side, a property beside the title, a set number
// of lines and a preview line, for mail- and contacts-style lists that go down to ~240px.
import { describe, expect, it } from 'vitest'
import { initialOf, listOwnFields, listRows, makeView, shortWhen } from './view'
import type { Field } from './model'

const FIELDS: Field[] = [
	{ id: 'from', name: 'From', type: 'text', primary: true },
	{ id: 'when', name: 'Received', type: 'date' },
	{ id: 'body', name: 'Message', type: 'text' },
	{ id: 'unread', name: 'Unread', type: 'checkbox' },
]

describe('listRows', () => {
	it('keeps today’s list when nothing is set: picture at the end, fields wrap', () => {
		expect(listRows(makeView(FIELDS, { kind: 'list' }))).toEqual({ picture: 'end', aside: null, asidePlace: 'end', titleLines: 1, lines: null, previewLines: 1, preview: null, unread: null, initials: null })
	})
	it('reads the options the view sets', () => {
		const view = makeView(FIELDS, { kind: 'list', list: { picture: 'start', aside: 'when', lines: 3, preview: 'body', unread: 'unread', initials: 'from' } })
		expect(listRows(view)).toEqual({ picture: 'start', aside: 'when', asidePlace: 'end', titleLines: 1, lines: 3, previewLines: 1, preview: 'body', unread: 'unread', initials: 'from' })
	})
})

describe('listOwnFields', () => {
	it('takes the title line’s property and a preview field off the fields line', () => {
		const view = makeView(FIELDS, { kind: 'list', list: { aside: 'when', lines: 3, preview: 'body' } })
		expect([...listOwnFields(view)].sort()).toEqual(['body', 'when'])
	})
	it('gives a preview field back when the rows have fewer than 3 lines', () => {
		const view = makeView(FIELDS, { kind: 'list', list: { lines: 2, preview: 'body' } })
		expect([...listOwnFields(view)]).toEqual([])
	})
	it('takes the unread checkbox off the fields line: the row marks it', () => {
		const view = makeView(FIELDS, { kind: 'list', list: { unread: 'unread' } })
		expect([...listOwnFields(view)]).toEqual(['unread'])
	})
	it('takes nothing for a page-content preview', () => {
		const view = makeView(FIELDS, { kind: 'list', list: { lines: 3, preview: 'content' } })
		expect([...listOwnFields(view)]).toEqual([])
	})
})

describe('shortWhen', () => {
	const now = new Date(2026, 10, 23, 12, 0)
	it('shows the time for a moment today', () => {
		expect(shortWhen('2026-11-23T09:42', now)).toMatch(/9:42/)
	})
	it('shows the month and day this year', () => {
		const s = shortWhen('2026-11-22T17:03', now)!
		expect(s).toMatch(/22/)
		expect(s).not.toMatch(/2026|:/)
	})
	it('shows a short date with the year for another year', () => {
		expect(shortWhen('2025-03-04', now)).toMatch(/25/)
	})
	it('shows a whole day today as the day, not a time', () => {
		expect(shortWhen('2026-11-23', now)).not.toMatch(/:/)
	})
	it('leaves what isn’t a date to the usual format', () => {
		expect(shortWhen('soon', now)).toBeUndefined()
		expect(shortWhen(null, now)).toBeUndefined()
	})
	it('draws one line only when asked (inline)', () => {
		expect(listRows(makeView(FIELDS, { kind: 'list', list: { inline: true } })).inline).toBe(true)
		expect('inline' in listRows(makeView(FIELDS, { kind: 'list' }))).toBe(false)
	})
})

describe('initialOf', () => {
	it('takes the first letter, upper case', () => {
		expect(initialOf('ricardo Filho')).toBe('R')
		expect(initialOf('  émile')).toBe('É')
	})
	it('takes a digit when the text starts with one', () => {
		expect(initialOf('1957Goldtop')).toBe('1')
	})
	it('skips an emoji or a mark before the first letter', () => {
		expect(initialOf('🎉 Party')).toBe('P')
		expect(initialOf('@sam')).toBe('S')
	})
	it('is empty for no text', () => {
		expect(initialOf('')).toBe('')
		expect(initialOf(null)).toBe('')
		expect(initialOf('🎉')).toBe('')
	})
})
