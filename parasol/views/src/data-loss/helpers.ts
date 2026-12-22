/** What the data-loss tests share: a source of one property, and values as text that tells -0 and null apart. */
import { ViewModel } from '../view-model.svelte'
import { MemorySource, type MemoryRow } from '../sources/memory.svelte'
import { CELLS_TYPE } from '../core/cells'
import { makeView, type Field, type Value, type ViewConfig } from '../core'

export const opt = (id: string, label: string) => ({ id, label, hue: 'gray' as const })
export const NAME: Field = { id: 'name', name: 'Name', type: 'text', primary: true }

/** Two rows, `one` and `two`, with the property `f`; only `one` has a value in it. */
export function oneField(f: Partial<Field>, value?: Value, more: Partial<ViewConfig> = {}) {
	const fields = [structuredClone(NAME), { id: 'f', name: 'F', type: 'text', ...structuredClone(f) } as Field]
	const rows: MemoryRow[] = [
		{ id: 'one', values: { name: 'One', ...(value === undefined ? {} : { f: structuredClone(value) }) } },
		{ id: 'two', values: { name: 'Two' } },
	]
	const source = new MemorySource(fields, rows)
	const vm = new ViewModel(source, { ...makeView(source.fields, { kind: 'table' }), ...more })
	return { source, vm }
}

/** Everything a source stores, so undo can be held to bringing back exactly that. */
export const stored = (s: MemorySource) => JSON.stringify({ fields: $snap(s.fields), rows: s.data.map((r) => ({ id: r.id, values: Object.fromEntries(Object.entries($snap(r.values)).sort(([a], [b]) => (a < b ? -1 : 1))) })) })
const $snap = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T

/** A copy or cut event's data, or a paste's. */
export function clipboard(parts: Record<string, string> = {}) {
	return { getData: (t: string) => parts[t] ?? '', setData: (t: string, v: string): void => void (parts[t] = v) } as unknown as DataTransfer
}
/** Copies the selection as ⌘C does, and pastes as ⌘V does. */
export function copied(vm: ViewModel, cut = false) {
	const data = clipboard()
	vm.copyTo(data, cut)
	return data
}
export const pasted = (vm: ViewModel, data: DataTransfer) => vm.paste(data.getData('text/plain'), data.getData(CELLS_TYPE))
