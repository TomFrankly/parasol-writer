// Opening a row lets go of the table's selected values, as Notion does: a value or range left
// selected on another row (with its fill handle) read as still in play beside the open page. The
// arrows moving the open page keep theirs: it's where the keys are.
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import { cleanup, fireEvent, render } from '@testing-library/svelte'
import { flushSync, tick } from 'svelte'
import ViewHost from './ViewHost.svelte'
import { ViewModel } from './view-model.svelte'
import { MemorySource } from './sources/memory.svelte'
import { FIELDS, sampleRows } from './sample/features'
import { makeView } from './core/view'
import type { Field } from './core/model'
import { tableKey } from './table/keys'
import { loadAll } from './load-all'
import tableSource from './table/Table.svelte?raw'

beforeAll(loadAll)
afterEach(cleanup)

const model = () => new ViewModel(new MemorySource(structuredClone(FIELDS), sampleRows()), makeView(structuredClone(FIELDS), { kind: 'table' }))
const key = (k: string, mods: KeyboardEventInit = {}) => new KeyboardEvent('keydown', { key: k, ...mods })

describe('opening a row clears the selected values', () => {
	it('drops a range on another row', () => {
		const vm = model()
		const [a, b, c] = vm.rows
		vm.sel.pick({ row: a, field: vm.fieldIds[0] })
		vm.sel.pick({ row: b, field: vm.fieldIds[1] }, true)
		vm.open(c)
		expect(vm.opened).toBe(c)
		expect(vm.sel.size).toBe(0)
		expect(vm.sel.anchor).toBeNull()
		expect(vm.sel.focus).toBeNull()
	})

	it('drops the value ⌘↵ opened the row from, and closing puts one back on that row', () => {
		const vm = model()
		const b = vm.rows[1]
		vm.sel.pick({ row: b, field: vm.fieldIds[1] })
		vm.open(b)
		expect(vm.sel.focus).toBeNull()
		vm.close()
		expect(vm.sel.focus?.row).toBe(b)
	})

	it('drops a value being typed into', () => {
		const vm = model()
		const [a, b] = vm.rows
		vm.sel.edit({ row: a, field: vm.fieldIds[1] })
		vm.open(b)
		expect(vm.sel.editing).toBeNull()
		expect(vm.sel.focus).toBeNull()
	})

	it('keeps ticked rows ticked', () => {
		const vm = model()
		const [a, b, c] = vm.rows
		vm.sel.pickRow(a)
		vm.sel.pickRow(b, 'toggle')
		vm.open(c)
		expect(vm.sel.rows).toEqual([a, b])
	})

	it('keeps the value the arrows moved when the open page follows them', () => {
		const vm = model()
		const b = vm.rows[1]
		vm.open(b)
		tableKey(key('ArrowDown'), vm)
		tableKey(key('ArrowRight'), vm)
		tableKey(key('ArrowDown'), vm)
		expect(vm.opened).toBe(vm.rows[3])
		expect(vm.sel.focus).toEqual({ row: vm.rows[3], field: vm.fieldIds[1] })
	})
})

describe('in the table', () => {
	const fields: Field[] = [
		{ id: 'name', name: 'Name', type: 'text', primary: true },
		{ id: 'no', name: 'No.', type: 'number' },
	]
	function host() {
		const source = new MemorySource(
			structuredClone(fields),
			['a', 'b', 'c'].map((id, i) => ({ id, values: { name: id.toUpperCase(), no: i + 1 } })),
		)
		const view = $state(makeView(source.fields, { kind: 'table' }))
		render(ViewHost, { source, view })
	}

	it('the Open button leaves no selected value or fill handle on another row', async () => {
		host()
		const grid = document.querySelector('[role="grid"]') as HTMLElement
		// The first arrow selects the first value; the next moves it down to row b.
		await fireEvent.keyDown(grid, { key: 'ArrowDown' })
		await fireEvent.keyDown(grid, { key: 'ArrowDown' })
		flushSync()
		expect(document.querySelectorAll('.dv-cell.in').length).toBe(1)
		expect(document.querySelector('[data-testid="fill-handle"]')).not.toBeNull()
		const open = document.querySelector('[data-row-id="c"] [data-testid="open-row"]') as HTMLElement
		await fireEvent.click(open)
		await tick()
		expect(document.querySelector('[data-row-id="c"]')?.classList.contains('opened')).toBe(true)
		expect(document.querySelectorAll('.dv-cell.in').length).toBe(0)
		expect(document.querySelector('[data-testid="fill-handle"]')).toBeNull()
	})
})

// A frozen column's last cell drew both its selection frame and the shade it casts when the table
// scrolls sideways with one ::after. The frame took the shade's 8px width and its opacity (0 until
// scrolled), so a selected frozen value had no frame, and once scrolled a thin bar stood at its edge.
describe("a frozen value's selection frame and the frozen edge's shade", () => {
	const css = tableSource.slice(tableSource.indexOf('<style>'))
	const rules = [...css.matchAll(/([^{}]+)\{([^}]*)\}/g)].map((m) => ({ sel: m[1].trim(), body: m[2] }))
	const pseudo = (sel: string) => (sel.match(/::(before|after)/) ?? [])[1]
	it('are different pseudo-elements', () => {
		const frame = rules.filter((r) => /\.dv-cell\.in::/.test(r.sel)).map((r) => pseudo(r.sel))
		const shade = rules.filter((r) => /\.lastfrozen::/.test(r.sel)).map((r) => pseudo(r.sel))
		expect(frame.length).toBeGreaterThan(0)
		expect(shade.length).toBeGreaterThan(0)
		for (const p of shade) expect(frame).not.toContain(p)
	})
})
