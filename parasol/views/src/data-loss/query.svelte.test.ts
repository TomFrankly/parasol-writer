// A source whose rows live on a server (QuerySource): what it holds is a part of each value and a
// part of the rows, and an edit made from that part must not cut the rest away.
import { describe, expect, it, vi } from 'vitest'
import { QuerySource, type QueryTransport } from '../sources/query.svelte'
import { MemorySource } from '../sources/memory.svelte'
import { ViewModel } from '../view-model.svelte'
import { answerFromSource, makeView, type Field, type Value } from '../core'
import { opt } from './helpers'

const OPTIONS = Array.from({ length: 80 }, (_, i) => opt(`o${i}`, `Option ${i}`))
const FIELDS: Field[] = [
	{ id: 'name', name: 'Name', type: 'text', primary: true },
	{ id: 'note', name: 'Note', type: 'text', plain: true },
	{ id: 'tags', name: 'Tags', type: 'multi', options: OPTIONS },
	{ id: 'n', name: 'N', type: 'number' },
]
const wait = async (n = 6) => {
	for (let i = 0; i < n; i++) await new Promise((r) => setTimeout(r, 0))
}
type Hold = { resolve: () => void; reject: () => void; edits: unknown }

/** A database of `count` rows, the first with 80 tags, and a source over it. `hold`: writes wait to be let through. */
async function make(count: number, { hold = false, ...options }: { hold?: boolean; pageSize?: number; maxPages?: number; prefetch?: number } = {}) {
	const db = new MemorySource(structuredClone(FIELDS), Array.from({ length: count }, (_, i) => ({ id: `r${i}`, values: { name: `Row ${i}`, note: `note ${i}`, n: i, tags: i ? ['o0'] : OPTIONS.map((o) => o.id) } })))
	const held: Hold[] = []
	const t: QueryTransport = {
		query: async (req) => answerFromSource(db, req),
		records: async (req) => ({ rows: req.ids.map((id) => ({ id, values: Object.fromEntries(db.fields.map((f) => [f.id, db.cell(id, f.id).value])) as Record<string, Value> })), labels: {} }),
		write: async (req) => {
			if (hold) await new Promise<void>((resolve, reject) => held.push({ resolve, reject: () => reject(new Error('no')), edits: req.edits }))
			db.write(structuredClone(req.edits))
			return { rows: [], labels: {} }
		},
	}
	const source = new QuerySource('x', structuredClone(FIELDS), t, { prefetch: 0, ...options })
	const vm = new ViewModel(source, makeView(source.fields, { kind: 'table' }))
	source.want(0, 20)
	void vm.rows
	await wait()
	return { db, source, vm, held }
}

describe('a list longer than the part of it the source holds', () => {
	const all = OPTIONS.map((o) => o.id)
	/** The names in a list as its editor hands them back, less the first `less`. */
	const names = (v: Value, less = 0) => (v as string[]).slice(less).map((id) => OPTIONS.find((o) => o.id === id)!.label).join(', ')
	it('keeps the rest when its editor is closed with nothing changed', async () => {
		const { db, source, vm } = await make(5)
		expect(source.cell('r0', 'tags').value).not.toEqual(all)
		vm.startEdit({ row: 'r0', field: 'tags' })
		// The editor opens once the rest of the list is here.
		expect(vm.sel.editing).toBeNull()
		await wait()
		expect(vm.sel.editing).toEqual({ row: 'r0', field: 'tags' })
		vm.commitEdit(names(source.cell('r0', 'tags').value), null)
		await wait()
		expect(db.cell('r0', 'tags').value).toEqual(all)
	})
	it('keeps the rest when one is taken off, and undo brings that one back', async () => {
		const { db, source, vm } = await make(5)
		vm.startEdit({ row: 'r0', field: 'tags' })
		await wait()
		vm.commitEdit(names(source.cell('r0', 'tags').value, 1), null)
		await wait()
		expect(db.cell('r0', 'tags').value).toEqual(all.slice(1))
		vm.undo()
		await wait()
		expect(db.cell('r0', 'tags').value).toEqual(all)
	})
	it('comes back whole when undo follows a clear', async () => {
		const { db, vm } = await make(5)
		vm.clear([{ row: 'r0', field: 'tags' }])
		await wait()
		vm.undo()
		await wait()
		expect(db.cell('r0', 'tags').value).toEqual(all)
	})
	it('is not opened over another value picked while the rest was on its way', async () => {
		const { vm } = await make(5)
		vm.startEdit({ row: 'r0', field: 'tags' })
		vm.sel.pick({ row: 'r1', field: 'note' })
		await wait()
		expect(vm.sel.editing).toBeNull()
	})
	it('keeps every key typed while the rest was on its way', async () => {
		const { vm } = await make(5)
		for (const k of 'abc') vm.startEdit({ row: 'r0', field: 'tags' }, k)
		await wait()
		expect(vm.sel.seed).toBe('abc')
	})
	it('keeps the rest when its row is moved to another group', async () => {
		const { db, vm } = await make(5)
		vm.view.group = { field: 'tags', collapsed: [] }
		vm.moveRowsBefore(['r0'], null, { from: 'o0', to: 'o1' })
		await wait()
		expect(db.cell('r0', 'tags').value).toHaveLength(79)
	})
	it('is whole in a row filled or pasted from it', async () => {
		const { db, vm } = await make(5)
		vm.sel.pick({ row: 'r0', field: 'tags' })
		vm.sel.pick({ row: 'r1', field: 'tags' }, true)
		vm.fillDown()
		await wait()
		expect(db.cell('r1', 'tags').value).toEqual(all)
	})
})

describe('rows not loaded', () => {
	it('a block pasted above a gap goes into the rows it covers, not the next ones that happen to be loaded', async () => {
		const { db, source, vm } = await make(1000, { pageSize: 50 })
		source.want(500, 540)
		await wait()
		void vm.rows
		// Rows 0 to 49 and 500 to 549 are loaded.
		vm.sel.pick({ row: 'r48', field: 'note' })
		vm.paste(['a', 'b', 'c', 'd'].join('\n'))
		await wait()
		expect(['r500', 'r501'].map((r) => db.cell(r, 'note').value)).toEqual(['note 500', 'note 501'])
	})
	it('a paste that runs past the loaded rows says how many values it really wrote', async () => {
		const { db, vm } = await make(1000, { pageSize: 50 })
		vm.sel.pick({ row: 'r49', field: 'note' })
		vm.paste('a\nb\nc')
		await wait()
		const wrote = ['r49', 'r50', 'r51'].filter((r, i) => db.cell(r, 'note').value === 'abc'[i]).length
		expect(vm.note).toBe(wrote === 1 ? 'Pasted a value' : `Pasted ${wrote} values`)
		// Nothing says two lines were dropped.
		expect(wrote).toBe(3)
	})
	it('a range copied across a gap says so rather than copy blanks for the rows not loaded', async () => {
		const { source, vm } = await make(1000, { pageSize: 50 })
		source.want(500, 540)
		await wait()
		void vm.rows
		vm.sel.pick({ row: 'r48', field: 'note' })
		vm.sel.pick({ row: 'r501', field: 'note' }, true)
		expect(vm.copy()).toBe('')
		expect(vm.note).toBe('Some of these values are still loading')
		await wait()
		expect(vm.note).toBe('These values are loaded now. Copy again')
	})
	it('a cut across a gap copies every row, and clears only what it copied', async () => {
		const { db, source, vm } = await make(1000, { pageSize: 50 })
		source.want(500, 540)
		await wait()
		void vm.rows
		const cut = async (writeText: (t: string) => Promise<void>) => {
			vi.stubGlobal('navigator', { clipboard: { writeText } })
			vm.sel.pick({ row: 'r48', field: 'note' })
			vm.sel.pick({ row: 'r501', field: 'note' }, true)
			vm.copyTo({ setData: () => {} } as unknown as DataTransfer, true)
			await wait(12)
			vi.unstubAllGlobals()
		}
		await cut(() => Promise.reject(new Error('no')))
		expect(db.cell('r300', 'note').value).toBe('note 300')
		let text = ''
		await cut(async (t) => void (text = t))
		expect(text.split('\n')).toEqual(Array.from({ length: 454 }, (_, i) => `note ${48 + i}`))
		expect([47, 48, 300, 501, 502].map((i) => db.cell(`r${i}`, 'note').value)).toEqual(['note 47', null, null, null, 'note 502'])
	})
	it('a range cleared, set or filled across a gap changes every row in it', async () => {
		const { db, vm } = await make(1000, { pageSize: 50 })
		const range = () => (vm.sel.pick({ row: 'r48', field: 'note' }), vm.sel.move(4, 0, true))
		const at = () => [47, 48, 49, 50, 51, 52, 53].map((i) => db.cell(`r${i}`, 'note').value)
		range()
		vm.fillDown()
		await wait()
		expect(at()).toEqual(['note 47', 'note 48', 'note 48', 'note 48', 'note 48', 'note 48', 'note 53'])
		vm.setAll(vm.sel.cells, 'x')
		await wait()
		expect(at()).toEqual(['note 47', 'x', 'x', 'x', 'x', 'x', 'note 53'])
		vm.clear()
		await wait()
		expect(at()).toEqual(['note 47', null, null, null, null, null, 'note 53'])
	})
})

describe('writes and undo', () => {
	it('a write that fails leaves a later edit of the same value on screen', async () => {
		const { source, held } = await make(5, { hold: true })
		source.write([{ row: 'r1', field: 'note', value: 'first' }])
		source.write([{ row: 'r1', field: 'note', value: 'second' }])
		held[0].reject()
		await wait()
		expect(source.cell('r1', 'note').value).toBe('second')
		held[1].resolve()
		await wait()
		expect(source.cell('r1', 'note').value).toBe('second')
	})
	it('undo after a write that failed does not write the value from before it over a newer one', async () => {
		const { db, source, held } = await make(5, { hold: true })
		source.write([{ row: 'r1', field: 'note', value: 'mine' }])
		held[0].reject()
		await wait()
		db.write([{ row: 'r1', field: 'note', value: 'theirs' }])
		source.applyChanges([{ row: 'r1', op: 'put', fields: { note: 'theirs' } }])
		source.undo()
		await wait()
		held[1]?.resolve()
		await wait()
		expect(db.cell('r1', 'note').value).toBe('theirs')
	})
	it('undo does not write over what someone else put in the value since', async () => {
		const { db, source } = await make(5)
		source.write([{ row: 'r1', field: 'note', value: 'mine' }])
		await wait()
		db.write([{ row: 'r1', field: 'note', value: 'theirs' }])
		source.applyChanges([{ row: 'r1', op: 'put', fields: { note: 'theirs' } }])
		source.undo()
		await wait()
		expect(db.cell('r1', 'note').value).toBe('theirs')
	})
	it('says when a name typed for an option is not one, and so was not kept', async () => {
		const { source, vm } = await make(5)
		vm.setAll([{ row: 'r1', field: 'tags' }], 'Brand new')
		await wait()
		expect(source.cell('r1', 'tags').value).toEqual(['o0'])
		expect(vm.note || source.error).toBeTruthy()
	})
	it('undo and redo of an edit write back exactly what was there', async () => {
		const { db, source } = await make(5)
		source.write([{ row: 'r1', field: 'note', value: 'x' }, { row: 'r2', field: 'n', value: null }])
		await wait()
		source.undo()
		await wait()
		expect([db.cell('r1', 'note').value, db.cell('r2', 'n').value]).toEqual(['note 1', 2])
		source.redo()
		await wait()
		expect([db.cell('r1', 'note').value, db.cell('r2', 'n').value]).toEqual(['x', null])
	})
})
