// A link typed, pasted, imported or read from another type points at the thing it names, or it
// doesn't fit: never at a near match, nor at one of several things of that name.
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { MemorySource } from '../sources/memory.svelte'
import { ViewModel } from '../view-model.svelte'
import { exportCSV, importCSV, makeView, setRefResolver, type Field, type Value } from '../core'
import { convertValue } from '../core/convert'
import { copied, NAME, oneField, pasted } from './helpers'
import { FieldEdit } from '../parts/field-edit.svelte'

const NAMES: Record<string, string> = { 'page:1': 'Plan', 'page:2': 'Planning', 'page:3': 'Notes', 'page:4': 'Notes', 'page:5': 'Red, dark' }
beforeEach(() =>
	setRefResolver({
		resolve: (id) => (NAMES[id] ? { name: NAMES[id], kind: 'page' } : null),
		search: (q) => Object.entries(NAMES).filter(([, n]) => n.toLowerCase().includes(q.toLowerCase())).map(([id, name]) => ({ id, name, kind: 'page' })),
	}),
)
afterEach(() => setRefResolver(null))

const LINK: Partial<Field> = { type: 'ref', refKinds: ['page'] }
const LINKS: Partial<Field> = { ...LINK, many: true }
const at = { row: 'one', field: 'f' }
const typed = (f: Partial<Field>, value: Value, text: string) => {
	const { source, vm } = oneField(f, value)
	vm.sel.pick(at)
	vm.startEdit(at)
	vm.commitEdit(text, null, at)
	return { value: source.cell('one', 'f').value, note: vm.note }
}

describe('a link typed', () => {
	it.each(['Plann', 'Notes', 'https://a.test'])('%s keeps the old one and says so', (text) => {
		const r = typed(LINK, 'page:1', text)
		expect(r.value).toBe('page:1')
		expect(r.note).toContain('doesn’t fit')
	})
	it('is the one of that name', () => expect(typed(LINK, 'page:1', 'planning').value).toBe('page:2'))
	it('beside others keeps those, whatever else has their names, and their order', () => {
		expect(typed(LINKS, ['page:4', 'page:5'], 'Notes, Plan, "Red, dark"').value).toEqual(['page:4', 'page:1', 'page:5'])
		expect(typed(LINKS, ['page:4', 'page:3'], 'Notes, Notes, Plan').value).toEqual(['page:4', 'page:3', 'page:1'])
		expect(typed(LINKS, ['page:4', 'page:gone'], 'Notes, page:gone, Plan').value).toEqual(['page:4', 'page:gone', 'page:1'])
	})
	it('beside others, one that doesn’t fit leaves them all', () => {
		const r = typed(LINKS, ['page:4', 'page:1'], 'Notes, Plan, Pla')
		expect(r.value).toEqual(['page:4', 'page:1'])
		expect(r.note).toContain('doesn’t fit')
	})
	it('on a page keeps the old one, however near the letters so far came', () => {
		const { source, vm } = oneField(LINK, 'page:3')
		const edit = new FieldEdit(() => vm, () => 'one')
		edit.start(source.fields[1])
		for (const text of ['P', 'Plan', 'Plann']) edit.live(text)
		edit.commit('Plann')
		expect(source.cell('one', 'f').value).toBe('page:3')
		expect(vm.note).toContain('doesn’t fit')
	})
})

describe('a link pasted', () => {
	it('as text that names no one thing keeps the old one', () => {
		const { source, vm } = oneField(LINK, 'page:1')
		vm.sel.pick(at)
		vm.paste('Notes')
		expect(source.cell('one', 'f').value).toBe('page:1')
		expect(vm.note).toBe('Nothing pasted · 1 didn’t fit')
	})
	it('from another value is that same thing', () => {
		const { source, vm } = oneField(LINK, 'page:4')
		vm.sel.pick(at)
		const data = copied(vm)
		vm.sel.pick({ row: 'two', field: 'f' })
		pasted(vm, data)
		expect(source.cell('two', 'f').value).toBe('page:4')
	})
})

it('an import leaves out what names no one thing, and lists it', () => {
	const { source } = oneField(LINKS)
	const r = importCSV(source, 'Name,F\nA,Notes\nB,Pla\nC,"Plan, ""Red, dark"""\nD,page:4')
	expect(r.blank).toEqual([{ field: 'F', text: 'Notes' }, { field: 'F', text: 'Pla' }])
	expect(source.rows.slice(-4).map((id) => source.cell(id, 'f').value ?? null).map((v) => (Array.isArray(v) && !v.length ? null : v))).toEqual([null, null, ['page:1', 'page:5'], ['page:4']])
	expect(exportCSV(source, source.rows.slice(-2), ['name', 'f'])).toContain('Plan')
})

describe('a property changed to links', () => {
	const f = (o: Partial<Field>) => ({ id: 'f', name: 'F', type: 'text', ...o }) as Field
	it('takes no near match', () => {
		for (const text of ['Pla', 'Notes']) expect(convertValue(text, f({}), f(LINK)).value).toBeUndefined()
		expect(convertValue('Plan', f({}), f(LINK)).value).toBe('page:1')
	})
	it('from links keeps the things themselves, though another has the name', () => {
		expect(convertValue('page:4', f(LINK), f(LINKS)).value).toEqual(['page:4'])
		expect(convertValue(['page:4', 'page:1'], f(LINKS), f(LINK)).value).toBe('page:4')
	})
})

it('a link worked out from another property is the same thing, though another has its name; from text it’s that name or none', () => {
	const fields: Field[] = [structuredClone(NAME), { id: 'a', name: 'A', type: 'ref' }, { id: 't', name: 'T', type: 'text' }, { id: 'f', name: 'F', type: 'ref', formula: '{A}' }, { id: 'g', name: 'G', type: 'ref', formula: '{T}' }]
	const source = new MemorySource(fields, [{ id: 'one', values: { a: 'page:4', t: 'Pla' } }, { id: 'two', values: { t: 'Plan' } }])
	void new ViewModel(source, makeView(source.fields, { kind: 'table' }))
	expect(source.cell('one', 'f').value).toBe('page:4')
	expect(source.cell('one', 'g').value ?? null).toBeNull()
	expect(source.cell('two', 'g').value).toBe('page:1')
})
