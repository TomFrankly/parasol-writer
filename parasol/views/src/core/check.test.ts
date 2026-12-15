// A property drawn as a list row's checkbox (ListRows.check): which choice fields can be one, what
// a value shows as, and what a click sets.
import { describe, expect, it } from 'vitest'
import { canCheck, checkGroups, checkStateOf, toggledCheck, type Field } from '.'

const status = (counts = true): Field => ({
	id: 'status',
	name: 'Status',
	type: 'choice',
	defaultOption: 'todo',
	options: [
		{ id: 'backlog', label: 'Backlog', group: 'open' },
		{ id: 'todo', label: 'To Do', group: 'open' },
		{ id: 'doing', label: 'Doing', group: 'started' },
		{ id: 'done', label: 'Done', group: 'finished' },
		{ id: 'loose', label: 'Loose' },
	],
	optionGroups: [
		{ id: 'open', label: 'To-do', ...(counts ? { counts: 'unchecked' as const } : {}) },
		{ id: 'started', label: 'In progress', counts: 'between' },
		{ id: 'finished', label: 'Complete', ...(counts ? { counts: 'checked' as const } : {}) },
	],
})

describe('checkbox from a property', () => {
	it('a choice field can be one only once a group counts as unchecked and one as checked', () => {
		expect(canCheck(status())).toBe(true)
		expect(checkGroups(status(false))).toBeNull()
		expect(canCheck(status(false))).toBe(false)
		expect(canCheck({ id: 'd', name: 'Done', type: 'checkbox' })).toBe(true)
		// Multi-choice never: a row in two groups has no one state.
		expect(canCheck({ ...status(), type: 'multi' })).toBe(false)
	})

	it("a value shows as its group's state; none, or a group that counts as nothing, is unchecked", () => {
		const f = status()
		expect(checkStateOf(f, 'done')).toBe('checked')
		expect(checkStateOf(f, 'doing')).toBe('between')
		expect(checkStateOf(f, 'backlog')).toBe('unchecked')
		expect(checkStateOf(f, 'loose')).toBe('unchecked')
		expect(checkStateOf(f, null)).toBe('unchecked')
	})

	it("a click checks to the checked group's first option, and unchecks to the default when it's in the unchecked group", () => {
		const f = status()
		expect(toggledCheck(f, 'backlog')).toBe('done')
		expect(toggledCheck(f, 'doing')).toBe('done')
		expect(toggledCheck(f, null)).toBe('done')
		expect(toggledCheck(f, 'done')).toBe('todo')
		// A default outside the unchecked group: that group's first option.
		expect(toggledCheck({ ...f, defaultOption: 'doing' }, 'done')).toBe('backlog')
		expect(toggledCheck({ id: 'd', name: 'Done', type: 'checkbox' }, true)).toBe(false)
	})
})
