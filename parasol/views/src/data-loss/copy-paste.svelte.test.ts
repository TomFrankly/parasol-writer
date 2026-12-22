// Copying values and pasting them in the same table gives the same values: nothing rounded, no date
// moved, no option split or swapped for another. And a paste changes only what it covers, keeps the
// old value where the text doesn't fit, and says how many values it really wrote.
import { describe, expect, it } from 'vitest'
import { MemorySource } from '../sources/memory.svelte'
import { ViewModel } from '../view-model.svelte'
import { exportCSV, importCSV, isRich, makeView, plainText, type Field, type Value } from '../core'
import { copied, NAME, oneField, opt, pasted, stored } from './helpers'

const OPTIONS = [opt('a', 'Red'), opt('b', 'Red, dark'), opt('c', 'red')]
const CASES: [string, Partial<Field>, Value][] = [
	['plain text', { type: 'text', plain: true }, 'a "b" c'],
	['text with a line break', { type: 'text' }, 'one\ntwo'],
	['text with a tab', { type: 'text' }, 'one\ttwo'],
	['text in quotes', { type: 'text' }, '"hi" he said'],
	['text with spaces round it', { type: 'text' }, '  pad  '],
	['text with leading zeros', { type: 'text' }, '007'],
	['emoji and right-to-left text', { type: 'text' }, '👩‍👩‍👧 שלום'],
	['bold text', { type: 'text' }, { rich: [[{ text: 'bold', bold: true }]] }],
	['a link in text', { type: 'text' }, { rich: [[{ text: 'site', link: 'https://example.com/' }]] }],
	['a number with commas', { type: 'number' }, 1234567.5],
	['a big whole number', { type: 'number' }, 9007199254740991],
	['a number past six decimals', { type: 'number' }, 0.1234567891],
	['a very small number', { type: 'number' }, 1e-9],
	['a number shown with no decimals', { type: 'number', decimals: 0 }, 2.75],
	['a checkbox', { type: 'checkbox' }, true],
	['a choice', { type: 'choice', options: OPTIONS }, 'b'],
	['a choice whose name another has in capitals', { type: 'choice', options: OPTIONS }, 'c'],
	['choices', { type: 'multi', options: [opt('x', 'X'), opt('y', 'Y')] }, ['y', 'x']],
	['choices, one with a comma', { type: 'multi', options: OPTIONS }, ['b']],
	['a day', { type: 'date' }, '2026-11-12'],
	['a day as day/month/year', { type: 'date', dateFormat: 'dmy' }, '2026-11-12'],
	['a day as day/month/year past the 12th', { type: 'date', dateFormat: 'dmy' }, '2026-11-25'],
	['a day as year/month/day', { type: 'date', dateFormat: 'ymd' }, '2026-11-12'],
	['a day with this year hidden', { type: 'date', dateFormat: 'hide-year' }, `${new Date().getFullYear()}-11-12`],
	['a moment with seconds', { type: 'date' }, '2026-11-12T10:20:30'],
	['a moment with a time zone', { type: 'date' }, '2026-11-12T10:20:00+09:00'],
	['a link', { type: 'url' }, 'https://example.com/a,b'],
	['a picture with its credit', { type: 'image' }, { src: 'https://example.com/a.png', credit: 'Someone' } as unknown as Value],
]

describe('copy, then paste into another row of the same table', () => {
	it.each(CASES)('%s', (_, f, value) => {
		const { source, vm } = oneField(f, value)
		const before = stored(source)
		vm.sel.pick({ row: 'one', field: 'f' })
		const data = copied(vm)
		vm.sel.pick({ row: 'two', field: 'f' })
		pasted(vm, data)
		expect(source.cell('two', 'f').value).toEqual(value)
		expect(source.cell('one', 'f').value).toEqual(value)
		vm.undo()
		expect(stored(source)).toBe(before)
	})
})

describe('copy, then paste into another property', () => {
	/** A value of the property `from`, pasted into `to`. */
	function across(from: Partial<Field>, value: Value, to: Partial<Field>, was?: Value) {
		const fields = [structuredClone(NAME), { id: 'a', name: 'A', type: 'text', ...from } as Field, { id: 'b', name: 'B', type: 'text', ...to } as Field]
		const source = new MemorySource(fields, [{ id: 'r', values: { name: 'R', a: value, ...(was === undefined ? {} : { b: was }) } }])
		const vm = new ViewModel(source, makeView(source.fields, { kind: 'table' }))
		vm.sel.pick({ row: 'r', field: 'a' })
		const data = copied(vm)
		vm.sel.pick({ row: 'r', field: 'b' })
		pasted(vm, data)
		return { got: source.cell('r', 'b').value, options: source.fields[2].options?.map((o) => o.label), vm }
	}
	it('goes by an option’s name where its id means something else, and makes the ones that are missing', () => {
		const to = { type: 'multi', options: [opt('b', 'Other'), opt('z', 'Red, dark')] } as Partial<Field>
		expect(across({ type: 'multi', options: OPTIONS }, ['b'], to).got).toEqual(['z'])
		const more = across({ type: 'multi', options: OPTIONS }, ['a', 'b'], to)
		expect(more.options).toEqual(['Other', 'Red, dark', 'Red'])
		expect(more.got).toHaveLength(2)
	})
	it('several options do not become one made-up option in a property of one', () => {
		const got = across({ type: 'multi', options: OPTIONS }, ['a', 'b'], { type: 'choice', options: OPTIONS }, 'c')
		expect(got).toMatchObject({ got: 'c', options: ['Red', 'Red, dark', 'red'] })
		expect(got.vm.note).toBe('Nothing pasted · 1 didn’t fit')
		expect(across({ type: 'multi', options: OPTIONS }, ['b'], { type: 'choice', options: OPTIONS }).got).toBe('b')
	})
	it('several pages do not go into a relation of one', () => {
		expect(across({ type: 'ref', many: true }, ['a', 'b'], { type: 'ref' }, 'c').got).toBe('c')
		expect(across({ type: 'ref', many: true }, ['a'], { type: 'ref' }).got).toBe('a')
		expect(across({ type: 'ref' }, 'a', { type: 'ref', many: true }).got).toEqual(['a'])
	})
	it('of another type is the text', () => {
		expect(across({ type: 'number' }, 2.5, { type: 'text' }).got).toBe('2.5')
		expect(across({ type: 'text' }, { rich: [[{ text: 'b', bold: true }]] }, { type: 'text', plain: true }).got).toBe('b')
	})
	it('a clipboard made by something else can put in nothing a value can not be', () => {
		const { source, vm } = oneField({ type: 'text' }, 'kept')
		vm.sel.pick({ row: 'one', field: 'f' })
		const put = (type: string, v: unknown) => vm.paste('text', JSON.stringify({ v: 1, fields: [{ id: 'f', type }], rows: [[v]] }))
		put('text', { rich: [[{ text: 'x', bold: true, link: 'javascript:alert(1)' }]] })
		expect(source.cell('one', 'f').value).toEqual({ rich: [[{ text: 'x', bold: true }]] })
		put('text', { any: 'thing' })
		expect(source.cell('one', 'f').value).toBe('text')
		vm.paste('one\ntwo', JSON.stringify({ v: 1, fields: [{ id: 'f', type: 'text' }], rows: [['not this']] }))
		expect(source.cell('one', 'f').value).toBe('one')
		vm.paste('plain', '{"v":1,"fields":null}')
		expect(source.cell('one', 'f').value).toBe('plain')
	})
})

describe('export as CSV, then import it', () => {
	// A file holds text alone, so bold and links read as their words.
	it.each(CASES.filter(([, f]) => f.type !== 'image'))('%s', (_, f, value) => {
		const { source } = oneField(f, value)
		importCSV(source, exportCSV(source, ['one'], ['name', 'f']))
		expect(source.cell(source.rows[2], 'f').value).toEqual(isRich(value) ? plainText(value) : value)
	})
	it('writes what a spreadsheet reads: plain digits, ISO dates, names quoted only where a comma would split them', () => {
		const fields: Field[] = [structuredClone(NAME), { id: 'n', name: 'N', type: 'number', decimals: 1 }, { id: 'd', name: 'D', type: 'date', dateFormat: 'dmy' }, { id: 't', name: 'T', type: 'multi', options: OPTIONS }]
		const source = new MemorySource(fields, [{ id: 'r', values: { name: 'R', n: 1234.567, d: '2026-11-12', t: ['a', 'b'] } }])
		expect(exportCSV(source, ['r'], ['name', 'n', 'd', 't'])).toBe('Name,N,D,T\nR,1234.567,2026-11-12,"Red, ""Red, dark"""')
	})
})

describe('what a paste reaches', () => {
	const grid = (n: number) => {
		const fields: Field[] = [structuredClone(NAME), ...['b', 'c', 'd'].map((id) => ({ id, name: id, type: 'text', plain: true }) as Field)]
		const source = new MemorySource(fields, Array.from({ length: n }, (_, i) => ({ id: `r${i}`, values: { name: `n${i}`, b: `b${i}`, c: `c${i}`, d: `d${i}` } })))
		const vm = new ViewModel(source, makeView(source.fields, { kind: 'table' }))
		return { source, vm, at: (r: number) => Object.values(source.data[r].values) }
	}
	it('a line shorter than the rest leaves the values past its end alone', () => {
		const { vm, at } = grid(3)
		vm.sel.pick({ row: 'r0', field: 'name' })
		vm.paste('A\tB\tC\nD')
		expect(at(0)).toEqual(['A', 'B', 'C', 'd0'])
		expect(at(1)).toEqual(['D', 'b1', 'c1', 'd1'])
		expect(at(2)).toEqual(['n2', 'b2', 'c2', 'd2'])
	})
	it('one value with a line break pasted on the last row adds no row', () => {
		const { source, vm } = grid(2)
		vm.sel.pick({ row: 'r1', field: 'b' })
		vm.paste('"one\ntwo\nthree"')
		expect(source.cell('r1', 'b').value).toBe('one\ntwo\nthree')
		expect(source.rows).toEqual(['r0', 'r1'])
	})
	it('lines past the last row become rows, and one undo takes them back', () => {
		const { source, vm, at } = grid(2)
		vm.sel.pick({ row: 'r1', field: 'c' })
		vm.paste('1\t2\n3\t4\n5\t6')
		expect(source.rows).toHaveLength(4)
		expect(at(1)).toEqual(['n1', 'b1', '1', '2'])
		vm.undo()
		expect(source.rows).toEqual(['r0', 'r1'])
		expect(at(1)).toEqual(['n1', 'b1', 'c1', 'd1'])
	})
	it('says so when values pasted past the last column were left out', () => {
		const { vm, at } = grid(2)
		vm.sel.pick({ row: 'r0', field: 'd' })
		vm.paste('1\t2\t3')
		expect(at(0)).toEqual(['n0', 'b0', 'c0', '1'])
		expect(vm.note).toBe('Pasted a value · 2 didn’t fit')
	})
	it('in a grouped view, lines past the last row are not dropped without a word', () => {
		const { source, vm } = grid(2)
		vm.view.group = { field: 'b', collapsed: [] }
		vm.sel.pick({ row: 'r1', field: 'c' })
		vm.paste('1\n2\n3')
		expect(source.rows.length === 4 || vm.note !== 'Pasted a value').toBe(true)
	})
	it('text that does not fit keeps the old value, and is not counted as pasted', () => {
		const { source, vm } = oneField({ type: 'number' }, 5)
		vm.sel.pick({ row: 'one', field: 'f' })
		vm.paste('about five')
		expect(source.cell('one', 'f').value).toBe(5)
		expect(vm.note).not.toMatch(/^Pasted/)
	})
	it('typed text that does not fit is not dropped without a word', () => {
		const { source, vm } = oneField({ type: 'number' }, 5)
		vm.startEdit({ row: 'one', field: 'f' })
		vm.commitEdit('about five', null)
		expect(source.cell('one', 'f').value).toBe(5)
		expect(vm.note).not.toBe('')
	})
	it('a checkbox keeps its tick when the text pasted is not a yes or a no', () => {
		const { source, vm } = oneField({ type: 'checkbox' }, true)
		vm.sel.pick({ row: 'one', field: 'f' })
		vm.paste('Some words')
		expect(source.cell('one', 'f').value).toBe(true)
	})
	it('words with a number in them do not become a date', () => {
		const { source, vm } = oneField({ type: 'date' }, '2026-11-12')
		vm.sel.pick({ row: 'one', field: 'f' })
		vm.paste('Item 5')
		expect(source.cell('one', 'f').value).toBe('2026-11-12')
	})
	it('a read-only property keeps its value', () => {
		const { source, vm } = oneField({ type: 'text', readOnly: true }, 'kept')
		vm.sel.pick({ row: 'one', field: 'name' })
		vm.paste('A\tB')
		expect(source.cell('one', 'f').value).toBe('kept')
		expect(source.cell('one', 'name').value).toBe('A')
	})
	it('an empty value pasted empties the value it lands on, as a spreadsheet does, and undo brings it back', () => {
		const { source, vm } = oneField({ type: 'number' }, 5)
		vm.sel.pick({ row: 'one', field: 'name' })
		vm.paste('A\t')
		expect(source.cell('one', 'f').value).toBeNull()
		vm.undo()
		expect(source.cell('one', 'f').value).toBe(5)
	})
})

describe('an imported file', () => {
	it('keeps the values of a column with no name, past the names, and of two with one name', () => {
		const { source } = oneField({ type: 'text' }, 'kept')
		const r = importCSV(source, 'Name,F,,F,Notes,notes\nA,1,2,3,4,5,6')
		expect(r.added).toEqual(['Column 3', 'F 2', 'Notes', 'notes 2', 'Column 7'])
		const row = source.rows.at(-1)!
		expect(source.fields.map((f) => plainText(source.cell(row, f.id).value))).toEqual(['A', '1', '2', '3', '4', '5', '6'])
	})
	it('names what it left out where the properties can’t change, and makes no option there', () => {
		const { source } = oneField({ type: 'choice', options: [opt('a', 'A')] }, 'a')
		source.can = { ...source.can, editFields: false }
		const r = importCSV(source, 'Name,F,Notes,F\nOne,New one,words,A')
		expect(r.skipped).toEqual(['Notes', 'F 2'])
		expect(r.blank).toEqual([{ field: 'F', text: 'New one' }])
		expect(source.fields[1].options).toHaveLength(1)
	})
	it('a paste makes no option there either, and keeps the value', () => {
		const { source, vm } = oneField({ type: 'choice', options: [opt('a', 'A')] }, 'a')
		source.can = { ...source.can, editFields: false }
		vm.sel.pick({ row: 'one', field: 'f' })
		vm.paste('New one')
		expect(source.cell('one', 'f').value).toBe('a')
		expect(source.fields[1].options).toHaveLength(1)
		expect(vm.note).toBe('Nothing pasted · 1 didn’t fit')
	})
})
