// Property types a person adds from a view: Image where the source can store a picture, and a
// Reference to each kind of thing the app's resolver can link, Email and Phone, and the auto
// properties a source fills in (ID, Created time, Last edited time, Created by, Last edited by).
import { afterEach, describe, expect, it } from 'vitest'
import { MemorySource } from './sources/memory.svelte'
import { ViewModel } from './view-model.svelte'
import { formatValue, groupable, isEmail, makeView, setRefResolver, telHref, TYPES, type Field } from './core'
import { addChoices, isChoice } from './parts/field-ui'

const fields: Field[] = [{ id: 'name', name: 'Name', type: 'text', primary: true }]
const rows = [{ id: 'r1', values: { name: 'One' } }]
const model = (source = new MemorySource(fields, rows)) => {
	const view = $state(makeView(source.fields, { kind: 'table' }))
	return new ViewModel(source, view)
}

afterEach(() => setRefResolver(null))

describe('the add menus', () => {
	it('offer Image only where the source can store a picture', () => {
		expect(addChoices(undefined, { image: true }).map((c) => c.key)).toContain('image')
		expect(addChoices().map((c) => c.key)).not.toContain('image')
		expect(model().addChoices.map((c) => c.key)).toContain('image')
	})

	it('offer a Reference to each kind the resolver can link, named for it', () => {
		setRefResolver({ resolve: () => null, linkable: () => ['project'], kindInfo: () => ({ label: 'Project' }) })
		const vm = model()
		const ref = vm.addChoices.find((c) => c.key === 'ref:project')!
		expect(ref.label).toBe('Reference to Project')
		expect(ref.slug).toBe('ref-project')
		const id = vm.addProperty(ref)!
		const f = vm.field(id)!
		expect(f.type).toBe('ref')
		expect(f.name).toBe('Project')
		expect(f.refKinds).toEqual(['project'])
		expect(isChoice(ref, f)).toBe(true)
	})

	it('offer no Reference when the resolver names nothing to link', () => {
		setRefResolver({ resolve: () => null })
		expect(model().addChoices.some((c) => c.type === 'ref')).toBe(false)
	})
})

describe('Email and Phone', () => {
	it('are in the add menus, and test and sort as text', () => {
		const keys = addChoices().map((c) => c.key)
		expect(keys).toContain('email')
		expect(keys).toContain('phone')
		const f: Field = { id: 'e', name: 'Email', type: 'email' }
		expect(TYPES.email.ops.find((o) => o.id === 'contains')!.test('Ada@Example.com', 'example', f)).toBe(true)
		expect(TYPES.email.compare('b@x.io', 'a@x.io', f)).toBeGreaterThan(0)
	})

	it('read an address as an email, and keep text that isn’t one', () => {
		expect(isEmail('ada@example.com')).toBe(true)
		expect(isEmail(' ada@example.co.uk ')).toBe(true)
		for (const bad of ['ada', 'ada@', 'ada@example', '@example.com', 'a b@example.com']) expect(isEmail(bad)).toBe(false)
		expect(TYPES.email.parse('not an address', { id: 'e', name: 'Email', type: 'email' }).value).toBe('not an address')
	})

	it('call a phone number by its digits, kept as typed', () => {
		expect(telHref('+1 (555) 010-2030')).toBe('tel:+15550102030')
		expect(telHref('020 7946 0000 ext. 12')).toBe('tel:02079460000')
		expect(telHref('call me')).toBeNull()
		expect(telHref('12')).toBeNull()
		expect(TYPES.phone.parse(' (555) 010-2030 ', { id: 'p', name: 'Phone', type: 'phone' }).value).toBe('(555) 010-2030')
	})

	it('aren’t offered to group by', () => {
		expect(groupable({ id: 'e', name: 'Email', type: 'email' })).toBe(false)
		expect(groupable({ id: 'p', name: 'Phone', type: 'phone' })).toBe(false)
	})
})

describe('auto properties', () => {
	const source = () => new MemorySource(structuredClone(fields), [{ id: 'r1', values: { name: 'One' } }, { id: 'r2', values: { name: 'Two' } }], { user: 'Ada' })
	const add = (vm: ViewModel, auto: string) => vm.addProperty(vm.addChoices.find((c) => c.key === `auto:${auto}`)!)!

	it('are offered where the source stamps its rows, and not in the Type submenu', () => {
		const keys = model(source()).addChoices.map((c) => c.key)
		expect(keys).toEqual(expect.arrayContaining(['auto:id', 'auto:created', 'auto:edited', 'auto:created-by', 'auto:edited-by']))
		expect(addChoices().map((c) => c.key).filter((k) => k.startsWith('auto:'))).toEqual([])
		const vm = model(source())
		const f = vm.field(add(vm, 'id'))!
		expect(f).toMatchObject({ name: 'ID', type: 'number', auto: 'id', readOnly: true })
	})

	it('an ID numbers the rows there are, gives each new row the next, and never gives a number twice', () => {
		const s = source()
		const vm = model(s)
		const id = add(vm, 'id')
		expect(s.rows.map((r) => s.cell(r, id).value)).toEqual([1, 2])
		const r3 = s.addRow()
		expect(s.cell(r3, id).value).toBe(3)
		s.removeRows([r3])
		expect(s.cell(s.addRow(), id).value).toBe(4)
		s.undo()
		expect(s.cell(s.addRow(), id).value).toBe(5)
	})

	it('an ID shows its prefix, reads it back, and a duplicate gets a number of its own', () => {
		const s = source()
		const vm = model(s)
		const id = add(vm, 'id')
		s.updateField(id, { idPrefix: 'TASK' })
		const f = s.fields.find((x) => x.id === id)!
		expect(formatValue(s.cell('r2', id).value, f)).toBe('TASK-2')
		expect(formatValue(1234, f)).toBe('TASK-1234')
		expect(TYPES.number.parse('TASK-12', f).value).toBe(12)
		vm.duplicate(['r1'])
		const copy = s.rows[1]
		expect(copy).not.toBe('r2')
		expect(s.cell(copy, id).value).toBe(3)
		expect(s.cell(copy, 'name').value).toBe('One')
	})

	it('Created and Last edited stamp a new row; an edit moves only Last edited', async () => {
		const s = source()
		const vm = model(s)
		const [created, edited, by, editedBy] = ['created', 'edited', 'created-by', 'edited-by'].map((a) => add(vm, a))
		// The rows already there don't say when they were made, so they start empty.
		expect(s.cell('r1', created).value).toBeNull()
		const r = s.addRow()
		const made = s.cell(r, created).value as string
		expect(Number.isNaN(Date.parse(made))).toBe(false)
		expect(s.cell(r, edited).value).toBe(made)
		expect([s.cell(r, by).value, s.cell(r, editedBy).value]).toEqual(['Ada', 'Ada'])
		await new Promise((done) => setTimeout(done, 5))
		s.user = 'Grace'
		s.write([{ row: r, field: 'name', value: 'Three' }])
		expect(s.cell(r, created).value).toBe(made)
		expect(s.cell(r, edited).value).not.toBe(made)
		expect([s.cell(r, by).value, s.cell(r, editedBy).value]).toEqual(['Ada', 'Grace'])
		expect(TYPES.date.compare(s.cell(r, edited).value, made, s.fields.find((f) => f.id === edited)!)).toBeGreaterThan(0)
	})

	it('typing in a row\'s page moves its Last edited time and by, as a value does', async () => {
		const s = source()
		const vm = model(s)
		const [created, edited, editedBy] = ['created', 'edited', 'edited-by'].map((a) => add(vm, a))
		const r = s.addRow()
		const made = s.cell(r, edited).value as string
		let changed: string[] = []
		s.subscribe((c) => (changed = c.changes?.flatMap((x) => x.fields) ?? []))
		await new Promise((done) => setTimeout(done, 5))
		s.user = 'Grace'
		s.setBody(r, { type: 'doc', content: [] })
		expect(s.cell(r, created).value).toBe(made)
		expect(TYPES.date.compare(s.cell(r, edited).value, made, s.fields.find((f) => f.id === edited)!)).toBeGreaterThan(0)
		expect(s.cell(r, editedBy).value).toBe('Grace')
		// The change event names the stamped values, so a view sorted by Last edited moves the row.
		expect(changed).toEqual(expect.arrayContaining([edited, editedBy]))
	})

	describe('a row from outside keeps the date it came with', () => {
		const OLD = '2020-01-02T03:04:05.000Z'
		const NEWER = '2021-01-02T03:04:05.000Z'
		const fields = (): Field[] => [
			{ id: 'edited', name: 'Last edited time', type: 'date', auto: 'edited', readOnly: true },
			{ id: 'by', name: 'Last edited by', type: 'text', auto: 'edited-by', readOnly: true },
			{ id: 'name', name: 'Name', type: 'text' },
		]
		const filled = (raw: boolean) => new MemorySource(fields(), [{ id: 'a', values: { edited: OLD, by: 'Ada', name: 'One' } }], { user: 'Grace', raw })
		const stamps = (s: MemorySource) => [s.cell('a', 'edited').value, s.cell('a', 'by').value]

		for (const raw of [true, false]) {
			const kind = raw ? 'raw' : 'deep'
			it(`put, whatever order its values are in (${kind})`, () => {
				const s = filled(raw)
				const seen: string[][] = []
				s.subscribe((c) => seen.push(...(c.changes ?? []).map((x) => x.fields)))
				s.put({ id: 'a', values: { edited: NEWER, by: 'Linus', name: 'Two' } })
				expect(stamps(s)).toEqual([NEWER, 'Linus'])
				s.put({ id: 'a', values: { edited: NEWER, by: 'Linus', name: 'Three' } })
				expect(stamps(s)).toEqual([NEWER, 'Linus'])
				// A stamp that didn't change isn't named as changed.
				expect(seen).toEqual([['edited', 'by', 'name'], ['name']])
			})

			it(`put of a row that says when but not who (${kind})`, () => {
				const s = filled(raw)
				s.put({ id: 'a', values: { edited: NEWER, name: 'Two' } })
				expect(stamps(s)).toEqual([NEWER, null])
			})

			it(`put of a row with no date of its own is stamped as an edit (${kind})`, () => {
				const s = filled(raw)
				s.put({ id: 'a', values: { name: 'Two' } })
				expect(String(stamps(s)[0]) > NEWER).toBe(true)
			})

			it(`a write that gives the date (${kind})`, () => {
				const s = filled(raw)
				s.write([{ row: 'a', field: 'edited', value: NEWER }, { row: 'a', field: 'name', value: 'Two' }])
				expect(stamps(s)).toEqual([NEWER, 'Ada'])
			})

			it(`undo and redo bring back the date with the value (${kind})`, () => {
				const s = filled(raw)
				s.write([{ row: 'a', field: 'name', value: 'Two' }])
				const now = stamps(s)
				expect(now[0]).not.toBe(OLD)
				s.undo()
				expect(stamps(s)).toEqual([OLD, 'Ada'])
				s.redo()
				expect(stamps(s)).toEqual(now)
			})

			it(`a page that's only loaded, and one that comes back from the trash (${kind})`, () => {
				const s = filled(raw)
				s.setBody('a', { type: 'doc', content: [] }, { outside: true })
				expect(stamps(s)).toEqual([OLD, 'Ada'])
				s.removeRows(['a'])
				s.restoreRows(['a'])
				expect(stamps(s)).toEqual([OLD, 'Ada'])
				expect(s.body('a')).toEqual({ type: 'doc', content: [] })
			})
		}
	})
})
