import { describe, expect, it } from 'vitest'
import type { Field } from '../core/model'
import { groupBy, makeView } from '../core/view'
import { isAutoGroup, switchLayout } from './board-group'

const FIELDS: Field[] = [
	{ id: 'title', name: 'Title', type: 'text', primary: true },
	{ id: 'notes', name: 'Notes', type: 'text' },
	{ id: 'done', name: 'Done', type: 'checkbox' },
]
const WITH_CHOICE: Field[] = [...FIELDS, { id: 'status', name: 'Status', type: 'choice', options: [] }]

describe('switching to and from a board', () => {
	it('groups a board by the first choice property', () => {
		const view = makeView(WITH_CHOICE)
		switchLayout(view, WITH_CHOICE, 'board')
		expect(view.group?.field).toBe('status')
	})

	it('with no choice property, groups by the first groupable one (never the title), and drops it on leaving', () => {
		const view = makeView(FIELDS)
		switchLayout(view, FIELDS, 'board')
		expect(view.group?.field).toBe('notes')
		expect(isAutoGroup(view)).toBe(true)
		switchLayout(view, FIELDS, 'gallery')
		expect(view.group).toBeNull()
		switchLayout(view, FIELDS, 'list')
		expect(view.group).toBeNull()
	})

	it('keeps a grouping someone picked, before or on the board', () => {
		const view = makeView(FIELDS)
		groupBy(view, FIELDS[2])
		switchLayout(view, FIELDS, 'board')
		switchLayout(view, FIELDS, 'gallery')
		expect(view.group?.field).toBe('done')

		// Picked on the board, it's the board's: the table it came from keeps its own (none), and the
		// board has it again when it comes back (rememberLayout).
		const other = makeView(FIELDS)
		switchLayout(other, FIELDS, 'board')
		groupBy(other, FIELDS[2])
		switchLayout(other, FIELDS, 'table')
		expect(other.group).toBeNull()
		switchLayout(other, FIELDS, 'board')
		expect(other.group?.field).toBe('done')
		expect(isAutoGroup(other)).toBe(false)
	})

	it('keeps the board’s own grouping across a save and reload', () => {
		const view = makeView(FIELDS)
		switchLayout(view, FIELDS, 'board')
		const saved = JSON.parse(JSON.stringify(view))
		switchLayout(saved, FIELDS, 'list')
		expect(saved.group).toBeNull()
	})
})
