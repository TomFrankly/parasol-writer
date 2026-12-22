// Duplicate copies a row's page too. A source that fetches pages (`DataSource.loadBody`) is waited
// for, so a copy never comes without its text; when a page can't be read, no copy is made.
import { describe, expect, it, vi } from 'vitest'
import { flushSync } from 'svelte'
import { createToaster } from '@parasolui/ui/toast'
import { MemorySource } from './sources/memory.svelte'
import { ViewModel } from './view-model.svelte'
import { makeView, type Field } from './core'

const FIELDS: Field[] = [{ id: 'name', name: 'Name', type: 'text', primary: true }]
const doc = (text: string) => ({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] })

/** Rows in memory whose pages are read from elsewhere, only when asked. */
class LatePages extends MemorySource {
	broken = new Set<string>()
	loadBody = vi.fn(async (row: string) => {
		await Promise.resolve()
		if (this.broken.has(row)) throw new Error('offline')
		if (!super.body(row)) this.setBody(row, doc(`Page of ${row}`))
	})
}
function setup<S extends MemorySource>(source: S) {
	const view = $state(makeView(source.fields, { kind: 'table' }))
	const vm = new ViewModel(source, view)
	vm.toaster = createToaster()
	return { source, vm, toasts: () => (flushSync(), vm.toaster!.toasts) }
}
const rows = () => ['a', 'b'].map((id) => ({ id, values: { name: id.toUpperCase() } }))

describe('Duplicate and a row’s page', () => {
	it('waits for pages that haven’t been read yet', async () => {
		const { source, vm, toasts } = setup(new LatePages(structuredClone(FIELDS), rows()))
		vm.duplicate(['a', 'b'])
		expect(source.rows).toHaveLength(2)
		await vi.waitFor(() => expect(source.rows).toHaveLength(4))
		const [, a2, , b2] = source.rows
		expect(source.body(a2)).toEqual(doc('Page of a'))
		expect(source.body(b2)).toEqual(doc('Page of b'))
		expect(vm.sel.rows).toEqual([a2, b2])
		expect(toasts().map((t) => t.title)).toEqual(['Duplicated 2 rows'])
	})

	it('leaves no copy when a page can’t be read, says so, and can try again', async () => {
		const { source, vm, toasts } = setup(new LatePages(structuredClone(FIELDS), rows()))
		source.broken.add('b')
		vm.duplicate(['a', 'b'])
		await vi.waitFor(() => expect(toasts()).toHaveLength(1))
		expect(source.rows).toEqual(['a', 'b'])
		expect(source.canUndo).toBe(false)
		expect(toasts()[0]).toMatchObject({ title: 'Couldn’t duplicate 2 rows', status: 'error' })
		source.broken.clear()
		toasts()[0].action!.onClick()
		await vi.waitFor(() => expect(source.rows).toHaveLength(4))
	})

	it('doesn’t copy a row deleted while its page came', async () => {
		const { source, vm } = setup(new LatePages(structuredClone(FIELDS), rows()))
		vm.duplicate(['a'])
		source.removeRows(['a'])
		await new Promise((r) => setTimeout(r, 5))
		expect(source.rows).toEqual(['b'])
	})

	it('copies at once from a source that has its pages', () => {
		const { source, vm } = setup(new MemorySource(structuredClone(FIELDS), rows()))
		source.setBody('a', doc('Here'))
		vm.duplicate(['a'])
		expect(source.body(source.rows[1])).toEqual(doc('Here'))
	})
})
