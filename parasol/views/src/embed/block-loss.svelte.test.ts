// A database view block in a page: what's typed in it is kept when the block lets go of its view
// (scrolled far away, another tab picked, the page closed), and nothing typed goes to a stand-in.
import { cleanup, fireEvent, render, screen } from '@testing-library/svelte'
import { tick } from 'svelte'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { makeView } from '../core/view'
import type { Field } from '../core/model'
import { loadAll } from '../load-all'
import { MemorySource } from '../sources/memory.svelte'
import DatabaseBlock from './DatabaseBlock.svelte'
import type { DatabaseBlockHost, DatabaseHandle } from './host'

const FIELDS: Field[] = [{ id: 'name', name: 'Name', type: 'text', primary: true }, { id: 'size', name: 'Size', type: 'number' }]

/** The block's observers, so a test can scroll it away: the first says it's near, the second that it's gone. */
let seen: ((near: boolean) => void)[] = []
beforeAll(loadAll)
beforeEach(() => {
	seen = []
	vi.stubGlobal(
		'IntersectionObserver',
		class {
			constructor(tell: (es: { isIntersecting: boolean }[]) => void) {
				seen.push((isIntersecting) => tell([{ isIntersecting }]))
			}
			observe() {}
			disconnect() {}
			unobserve() {}
		},
	)
})
afterEach(() => (cleanup(), vi.unstubAllGlobals()))

function show(source: MemorySource | null) {
	const views = [makeView(FIELDS, { name: 'Table', kind: 'table' }), makeView(FIELDS, { name: 'List', kind: 'list' })]
	const handle: DatabaseHandle = $state({ name: 'Things', source, views, canEdit: true, makeView: (): string => '', duplicateView: (): string => '', deleteView: () => {} })
	const host: DatabaseBlockHost = { databases: () => [{ id: 'db', name: 'Things' }], database: () => handle }
	const none = () => {}
	const props = { host, database: 'db', title: 'Things', pending: '', tabs: views.map((v) => ({ view: v.id, name: v.name })), default: views[0].id, blockId: 'b', readOnly: false, selected: false, setDatabase: none, refreshNames: none, addTab: none, removeTab: none, setDefault: none, remove: none, select: none }
	const drawn: { unmount(): unknown } = render(DatabaseBlock, props as never)
	const [come, go] = seen
	come(true)
	return { handle, unmount: (): void => void drawn.unmount(), go: (): void => go(false) }
}

async function type(text: string) {
	await tick()
	const cell = document.getElementById('dv-a-size')!
	// The table finds the value under the pointer, which jsdom has no layout for.
	document.elementFromPoint = () => cell
	await fireEvent(cell, new MouseEvent('pointerdown', { button: 0, bubbles: true, cancelable: true }))
	await fireEvent(window, new MouseEvent('pointerup', { button: 0, bubbles: true }))
	await vi.waitFor(() => expect(document.querySelector('.parasol-db-block-body input:not([type=checkbox])')).not.toBeNull())
	const field = document.querySelector<HTMLInputElement>('.parasol-db-block-body input:not([type=checkbox])')!
	field.focus()
	await fireEvent.input(field, { target: { value: text } })
}

describe('what’s typed in a database view block', () => {
	const ways: [string, (b: ReturnType<typeof show>) => void][] = [
		['is scrolled far away', (b) => b.go()],
		['is closed with its page', (b) => b.unmount()],
		['moves to another tab', () => void fireEvent.click(screen.getByRole('tab', { name: /List/ }))],
		['has its database asked for again', (b) => void (b.handle.source = null)],
	]
	for (const [how, leave] of ways)
		it(`is kept when the block ${how}`, async () => {
			const source = new MemorySource(structuredClone(FIELDS), [{ id: 'a', values: { name: 'One', size: 7 } }])
			const block = show(source)
			await type('42')
			expect(source.cell('a', 'size').value).toBe(7)
			leave(block)
			await tick()
			await vi.waitFor(() => expect(source.cell('a', 'size').value).toBe(42))
		})

	it('a block whose rows are on their way takes no new row, by button or by key', async () => {
		show(null)
		await tick()
		for (const b of document.querySelectorAll<HTMLElement>('button')) if (/new/i.test(b.textContent + (b.getAttribute('aria-label') ?? ''))) expect(b.textContent).not.toMatch(/New(?! view)/)
		await fireEvent.keyDown(document.querySelector('.parasol-db-block-body [tabindex]') ?? document.body, { key: 'n', altKey: true })
		expect(document.querySelectorAll('.parasol-db-block-body [data-row]')).toHaveLength(0)
	})
})
