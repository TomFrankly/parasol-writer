// MemorySource.followUp: what the app writes in answer to a change is part of that change's undo step.
import { describe, expect, it } from 'vitest'
import { MemorySource } from './memory.svelte'
import type { Field } from '../core'

const FIELDS: Field[] = [
	{ id: 'name', name: 'Name', type: 'text', primary: true },
	{ id: 'done', name: 'Done', type: 'checkbox' },
	{ id: 'completed', name: 'Completed', type: 'date' },
]
const src = () => new MemorySource(structuredClone(FIELDS), [{ id: 'a', values: { name: 'A', done: false } }])

describe('followUp', () => {
	it('joins the last step: one undo takes back both, one redo puts back both', () => {
		const s = src()
		s.write([{ row: 'a', field: 'done', value: true }], 'Check')
		s.followUp(() => s.write([{ row: 'a', field: 'completed', value: '2026-12-14' }], 'Complete'))
		expect(s.past).toHaveLength(1)
		s.undo()
		expect(s.cell('a', 'done').value).toBe(false)
		expect(s.cell('a', 'completed').value ?? null).toBeNull()
		s.redo()
		expect(s.cell('a', 'done').value).toBe(true)
		expect(s.cell('a', 'completed').value).toBe('2026-12-14')
	})

	it('is a step of its own when there is none to join', () => {
		const s = src()
		s.followUp(() => s.write([{ row: 'a', field: 'completed', value: '2026-12-14' }]), 'Complete')
		expect(s.past).toHaveLength(1)
		s.undo()
		expect(s.cell('a', 'completed').value ?? null).toBeNull()
	})
})
