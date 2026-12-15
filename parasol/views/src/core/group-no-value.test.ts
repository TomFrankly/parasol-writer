// Where the "No …" group goes (GroupRule.noValue): last unless the view asks for it first.
import { describe, expect, it } from 'vitest'
import { MemorySource } from '../sources/memory.svelte'
import { makeView, runQuery, type Field, type ViewConfig } from '.'

const opt = (id: string, label: string) => ({ id, label, hue: 'gray' as const })
const FIELDS: Field[] = [
	{ id: 'name', name: 'Name', type: 'text', primary: true },
	{ id: 'energy', name: 'Energy', type: 'choice', options: [opt('high', 'High'), opt('low', 'Low')] },
]
const ROWS = [
	{ id: 'a', values: { name: 'Fix car', energy: 'high' } },
	{ id: 'a1', values: { name: 'Research tires', energy: 'high' } },
	{ id: 'b', values: { name: 'Walk the dog', energy: null } },
]
const src = () => new MemorySource(structuredClone(FIELDS), structuredClone(ROWS))
const v = (s: MemorySource, more: Partial<ViewConfig>): ViewConfig => ({ ...makeView(s.fields, { kind: 'table' }), group: { field: 'energy', collapsed: [] }, ...more })
const labels = (s: MemorySource, view: ViewConfig) => runQuery(s, view).groups!.map((g) => `${g.label} ${g.rows.length}`)

describe('GroupRule.noValue', () => {
	it('puts "No …" last by default, first when asked', () => {
		const s = src()
		expect(labels(s, v(s, {}))).toEqual(['High 2', 'Low 0', 'No Energy 1'])
		expect(labels(s, v(s, { group: { field: 'energy', collapsed: [], noValue: 'last' } }))).toEqual(['High 2', 'Low 0', 'No Energy 1'])
		expect(labels(s, v(s, { group: { field: 'energy', collapsed: [], noValue: 'first' } }))).toEqual(['No Energy 1', 'High 2', 'Low 0'])
	})

	it('keeps "No …" first under a group order of its own', () => {
		const s = src()
		expect(labels(s, v(s, { group: { field: 'energy', collapsed: [], noValue: 'first', order: { by: 'name', dir: 'desc' } } }))[0]).toBe('No Energy 1')
	})
})
