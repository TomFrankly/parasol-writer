// Opening a value's editor and closing it without typing changes nothing, whatever the value; and
// options with awkward names are kept apart.
import { describe, expect, it } from 'vitest'
import { MemorySource } from '../sources/memory.svelte'
import { ViewModel } from '../view-model.svelte'
import { editText, makeView, pickedText, type Field, type Value } from '../core'
import { NAME, oneField, opt } from './helpers'


const VALUES: [string, Partial<Field>, Value][] = [
	['a number past six decimals', { type: 'number' }, 0.1234567891],
	['a number shown whole', { type: 'number', decimals: 0 }, 2.75],
	['a moment with a time zone', { type: 'date' }, '2026-11-12T10:20:30+09:00'],
	['bold text', { type: 'text' }, { rich: [[{ text: 'bold', bold: true }]] }],
	['choices', { type: 'multi', options: [opt('a', 'Red'), opt('b', 'Blue')] }, ['b', 'a']],
	['choices, one with a comma in its name', { type: 'multi', options: [opt('a', 'Red'), opt('b', 'Red, dark')] }, ['b']],
	['choices, two with the same name', { type: 'multi', options: [opt('a', 'Red'), opt('b', 'Red')] }, ['b']],
	['a choice whose option is gone', { type: 'multi', options: [opt('a', 'Red')] }, ['a', 'gone']],
]
describe('an editor opened and closed with nothing typed', () => {
	it.each(VALUES)('%s', (_, f, value) => {
		const { source, vm } = oneField(f, value)
		const options = JSON.stringify(source.fields[1].options)
		vm.startEdit({ row: 'one', field: 'f' })
		// What each editor hands back when it's closed with nothing typed.
		vm.commitEdit(editText(value, source.fields[1]), null)
		expect(source.cell('one', 'f').value).toEqual(value)
		expect(JSON.stringify(source.fields[1].options)).toBe(options)
	})
	it('over several selected values, leaves each as it was', () => {
		const fields: Field[] = [structuredClone(NAME), { id: 'n', name: 'N', type: 'number' }]
		const source = new MemorySource(fields, [1, 2, 3].map((n) => ({ id: `r${n}`, values: { name: `${n}`, n } })))
		const vm = new ViewModel(source, makeView(source.fields, { kind: 'table' }))
		vm.sel.pick({ row: 'r1', field: 'n' })
		vm.sel.pick({ row: 'r3', field: 'n' }, true)
		vm.startEdit({ row: 'r1', field: 'n' })
		vm.commitEdit('1', null)
		expect(source.data.map((r) => r.values.n)).toEqual([1, 2, 3])
	})
})

describe('an option with the same name as another', () => {
	it('is the one kept when it is picked', () => {
		const { source, vm } = oneField({ type: 'choice', options: [opt('a', 'Red'), opt('b', 'red')] })
		vm.startEdit({ row: 'one', field: 'f' })
		vm.commitEdit('red', null)
		expect(source.cell('one', 'f').value).toBe('b')
	})
	it('and one with the very same name, by its id', () => {
		const { source, vm } = oneField({ type: 'multi', options: [opt('a', 'Red'), opt('b', 'Red'), opt('c', 'Red, dark')] }, ['b'])
		vm.startEdit({ row: 'one', field: 'f' })
		vm.commitEdit(pickedText(['b', 'c']), null)
		expect(source.cell('one', 'f').value).toEqual(['b', 'c'])
		vm.startEdit({ row: 'one', field: 'f' })
		vm.commitEdit(pickedText(['b', 'c'], 'Blue, light'), null)
		expect(source.fields[1].options!.map((o) => o.label)).toEqual(['Red', 'Red', 'Red, dark', 'Blue, light'])
		expect(source.cell('one', 'f').value).toHaveLength(3)
		vm.startEdit({ row: 'one', field: 'f' })
		vm.commitEdit('', null)
		expect(source.cell('one', 'f').value).toEqual([])
	})
	it('typed over a range whose values differ sets them all, though the first has it already', () => {
		const fields: Field[] = [structuredClone(NAME), { id: 'n', name: 'N', type: 'number' }]
		const source = new MemorySource(fields, [1, 2, 3].map((n) => ({ id: `r${n}`, values: { name: `${n}`, n } })))
		const vm = new ViewModel(source, makeView(source.fields, { kind: 'table' }))
		vm.sel.pick({ row: 'r1', field: 'n' })
		vm.sel.pick({ row: 'r3', field: 'n' }, true)
		vm.startEdit({ row: 'r1', field: 'n' }, '1')
		vm.commitEdit('1', null)
		expect(source.data.map((r) => r.values.n)).toEqual([1, 1, 1])
	})
})

describe('fill down', () => {
	it.each([true, false])('copies choices and bold text (raw: %s)', (raw) => {
		const rich = { rich: [[{ text: 'bold', bold: true }]] }
		const source = new MemorySource([structuredClone(NAME), { id: 't', name: 'T', type: 'multi', options: [opt('x', 'X')] }, { id: 'b', name: 'B', type: 'text' }], [{ id: 'one', values: { t: ['x'], b: rich } }, { id: 'two', values: {} }], { raw })
		const vm = new ViewModel(source, makeView(source.fields, { kind: 'table' }))
		vm.sel.pick({ row: 'one', field: 't' })
		vm.sel.pick({ row: 'two', field: 'b' }, true)
		vm.fillDown()
		expect([source.cell('two', 't').value, source.cell('two', 'b').value]).toEqual([['x'], rich])
	})
})
