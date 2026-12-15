// A data view is one of the app's undo router surfaces: ⌘Z from outside the view (the
// sidebar, the page) undoes its last change, a newer change elsewhere goes first, and ⌘Z inside the
// view undoes once even with the router and a CommandStack's ⌘Z action on as well.
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { ActionRegistry } from '@parasolui/ui/actions'
import { CommandStack, installUndoRouter, resetUndoRouter, routeUndo } from '@parasolui/ui/undo'
import { MemorySource } from './sources/memory.svelte'
import { ViewModel } from './view-model.svelte'
import { makeView } from './core/view'
import { itemKey } from './parts/items'
import type { Field } from './core/model'

const FIELDS: Field[] = [{ id: 'name', name: 'Name', type: 'text', primary: true }]
function make() {
	const s = new MemorySource(structuredClone(FIELDS), [{ id: 'a', values: { name: 'A' } }])
	const view = $state(makeView(s.fields))
	const vm = new ViewModel(s, view)
	return { s, vm, name: () => s.cell('a', 'name').value }
}
const rename = (vm: ViewModel, to: string) => {
	vm.startEdit({ row: 'a', field: 'name' })
	vm.commitEdit(to, null)
}

let off: (() => void)[] = []
beforeEach(() => {
	resetUndoRouter()
	document.body.innerHTML = ''
	off = []
})
afterEach(() => off.forEach((f) => f()))

describe('a view on the undo router', () => {
	it('⌘Z from outside the view undoes its last change', () => {
		const { vm, name } = make()
		off.push(vm.joinUndo())
		rename(vm, 'A2')
		expect(routeUndo('undo', document.body)).toBe(true)
		expect(name()).toBe('A')
		expect(routeUndo('redo', document.body)).toBe(true)
		expect(name()).toBe('A2')
	})

	it('a newer change in a CommandStack goes first, then the view', () => {
		const { vm, name } = make()
		off.push(vm.joinUndo())
		let links = 0
		const stack = new CommandStack()
		off.push(() => stack.dispose())
		rename(vm, 'A2')
		stack.run({ label: 'Archived a link', do: () => links++, undo: () => links-- })
		routeUndo('undo', document.body)
		expect([links, name()]).toEqual([0, 'A2'])
		routeUndo('undo', document.body)
		expect(name()).toBe('A')
	})

	it('⌘Z inside the view undoes once with the router and a ⌘Z action on too', () => {
		const { vm, name } = make()
		off.push(vm.joinUndo())
		const stack = new CommandStack()
		off.push(() => stack.dispose())
		const actions = new ActionRegistry().register(...stack.actions())
		const root = document.body.appendChild(document.createElement('div'))
		root.tabIndex = 0
		vm.root = root
		root.addEventListener('keydown', (e) => itemKey(e, vm) && e.preventDefault())
		const win = (e: Event) => actions.handleKey(e as KeyboardEvent)
		window.addEventListener('keydown', win)
		off.push(() => window.removeEventListener('keydown', win))
		off.push(installUndoRouter(window, { mac: true }))
		let links = 0
		stack.run({ label: 'Archived a link', do: () => links++, undo: () => links-- })
		rename(vm, 'A2')
		rename(vm, 'A3')
		root.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', code: 'KeyZ', metaKey: true, bubbles: true, cancelable: true }))
		expect(name()).toBe('A2')
		expect(links).toBe(1)
	})

	it('leaving the router takes the view off it', () => {
		const { vm } = make()
		const leave = vm.joinUndo()
		rename(vm, 'A2')
		leave()
		expect(routeUndo('undo', document.body)).toBe(false)
	})
})
