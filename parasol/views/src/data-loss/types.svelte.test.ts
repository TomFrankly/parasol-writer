// Changing a property's type: one undo brings back exactly what was there, for every pair of types.
// Where values don't fit the new type and go, the person is told how many; and a value that is
// carried over is the same one, not a guess at one.
import { describe, expect, it } from 'vitest'
import type { Field, FieldType, Value } from '../core'
import type { AddChoice } from '../parts/field-ui'
import type { ViewModel } from '../view-model.svelte'
import { oneField, opt, stored } from './helpers'

const VALUES: Record<FieldType, [Partial<Field>, Value[]]> = {
	text: [{}, ['words', '007', '  pad ', 'a\nb', 'x, y', { rich: [[{ text: 'bold', bold: true }]] }]],
	number: [{ unit: 'kg' }, [1.123456789, -5, 0, 9007199254740991]],
	date: [{}, ['2026-11-12', '2026-11-12T10:20:30Z']],
	choice: [{ options: [opt('a', 'Red'), opt('b', 'Red, dark')] }, ['a', 'b']],
	multi: [{ options: [opt('a', 'Red'), opt('b', 'Red, dark')] }, [['a'], ['a', 'b'], []]],
	checkbox: [{}, [true, false]],
	url: [{}, ['https://example.com/a,b']],
	email: [{}, ['a@example.com']],
	phone: [{}, ['0044 123 456']],
	image: [{}, ['https://example.com/a.png', { src: 'https://example.com/b.png', credit: 'Someone' } as unknown as Value]],
	ref: [{ many: true }, [['r1', 'r2']]],
}
/** The header's Type menu, on the property. */
const setType = (vm: ViewModel, type: FieldType) => vm.setType('f', vm.addChoices.find((c) => c.type === type && !c.init) ?? { key: type, slug: type, type, label: type, name: type, icon: 'lucide:type' } as unknown as AddChoice)
const TYPES = Object.keys(VALUES) as FieldType[]
const pairs = TYPES.flatMap((a) => TYPES.filter((b) => b !== a).map((b) => [a, b] as [FieldType, FieldType]))

describe('undo after changing a type brings back every value, option and setting', () => {
	it.each(pairs)('%s to %s', (from, to) => {
		for (const value of VALUES[from][1]) {
			const { source, vm } = oneField({ type: from, ...VALUES[from][0] }, value)
			const was = stored(source)
			setType(vm, to)
			expect(source.fields[1].type).toBe(to)
			const now = stored(source)
			vm.undo()
			expect(stored(source)).toBe(was)
			vm.redo()
			expect(stored(source)).toBe(now)
			vm.undo()
			expect(stored(source)).toBe(was)
		}
	})
})

describe('changing a type', () => {
	it.each([
		['text', 'number', 'words'],
		['text', 'date', 'words'],
		['choice', 'number', 'a'],
		['multi', 'date', ['a']],
		['url', 'number', 'https://example.com/'],
	] as [FieldType, FieldType, Value][])('says when values were dropped because they do not fit: %s to %s', (from, to, value) => {
		const { source, vm } = oneField({ type: from, ...VALUES[from][0] }, value)
		setType(vm, to)
		expect(source.cell('one', 'f').value).toBeNull()
		expect(vm.note).not.toBe('')
	})
	it.each([
		['text', '007'],
		['phone', '0044 1'],
		['text', 'Item 5'],
		['number', 12],
	] as [FieldType, Value][])('to a date does not make one up: %s %j', (type, value) => {
		const { source, vm } = oneField({ type }, value)
		setType(vm, 'date')
		expect(source.cell('one', 'f').value).toBeNull()
	})
	it('choices to one choice does not join them into a made-up option', () => {
		const { source, vm } = oneField({ type: 'multi', options: [opt('a', 'Red'), opt('b', 'Blue')] }, ['a', 'b'])
		setType(vm, 'choice')
		expect(source.fields[1].options!.map((o) => o.label)).toEqual(['Red', 'Blue'])
	})
	it('a choice to choices keeps an option whose name has a comma', () => {
		const { source, vm } = oneField({ type: 'choice', options: [opt('a', 'Red, dark')] }, 'a')
		setType(vm, 'multi')
		expect(source.cell('one', 'f').value).toEqual(['a'])
	})
	it('a number to text keeps all its decimals', () => {
		const { source, vm } = oneField({ type: 'number' }, 1.123456789)
		setType(vm, 'text')
		expect(source.cell('one', 'f').value).toBe('1.123456789')
	})
	it('a day shown as day/month/year stays that day through text and back', () => {
		const { source, vm } = oneField({ type: 'date', dateFormat: 'dmy' }, '2026-11-12')
		setType(vm, 'text')
		setType(vm, 'date')
		expect(source.cell('one', 'f').value).toBe('2026-11-12')
	})
})
