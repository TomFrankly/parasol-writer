// What a filter chip says (FilterChip): Notion's "Status: Done", with the test spelled out when it
// isn't the plain one.
import { describe, expect, it } from 'vitest'
import { TYPES, type Field } from '../core'
import { ruleSummary } from './rule-summary'

const status: Field = { id: 'status', name: 'Status', type: 'choice', options: [{ id: 'done', label: 'Done' }] }
const due: Field = { id: 'due', name: 'Due', type: 'date' }
const title: Field = { id: 'title', name: 'Title', type: 'text' }
const say = (f: Field, op: string, value: string | number | null) => {
	const ops = TYPES[f.type].ops
	return ruleSummary(f, ops, ops.find((o) => o.id === op)!, value)
}

describe('a filter chip\'s text', () => {
	it('is the property alone until the rule has a value', () => {
		expect(say(status, 'is', null)).toBe('Status')
		expect(say(due, 'before', null)).toBe('Due')
	})
	it('reads property: value for "is", "is relative to today" and the type\'s first test', () => {
		expect(say(status, 'is', 'done')).toBe('Status: Done')
		expect(say(due, 'is', 'today')).toBe('Due: Today')
		expect(say(due, 'within', 'this_week')).toBe('Due: This week')
		expect(say(due, 'within', 'past:2:week')).toBe('Due: Past 2 weeks')
		expect(say(title, TYPES.text.ops[0].id, 'guide')).toBe('Title: guide')
	})
	it('spells out any other test, and one that takes no value', () => {
		expect(say(due, 'before', 'one_week_ago')).toBe('Due is before One week ago')
		const empty = TYPES.date.ops.find((o) => !o.arg)!
		expect(say(due, empty.id, null)).toBe(`Due ${empty.label}`)
	})
	it('names a range with both days, and the new spans in Notion\'s words', () => {
		expect(say(due, 'between', '2026-11-27/2026-12-04')).toMatch(/^Due: .*27.* – .*4/)
		expect(say(due, 'between', '2026-12-04')).toBe('Due')
		expect(say(due, 'between', null)).toBe('Due')
		expect(say(due, 'within', 'this_day')).toBe('Due: Today')
		expect(say(due, 'within', 'next:1:day')).toBe('Due: Next 1 day')
		expect(say(due, 'within', 'past:3:year')).toBe('Due: Past 3 years')
		expect(say(due, 'on-or-after', 'tomorrow')).toBe('Due is on or after Tomorrow')
	})
	it('shows a fixed date as the date type formats it, not the raw value', () => {
		expect(say(due, 'is', '2026-12-03')).toMatch(/^Due: .*(Dec|12).*3/)
	})
})
