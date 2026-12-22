import { ViewModel } from '@parasolui/views'
import { copyValueText, editText, type Field, type Value } from '@parasolui/views/core'
import type { PluginApp } from '../../lib/plugins/plugin.svelte'
import type { MenuRow } from '../../lib/phone/native-cards'
import { blockTree, rowOf } from '../../lib/blocks/block-tree.svelte'
import { versionTime } from '../../lib/history/version-name'
import { factsOfRow } from './facts'

const TYPED = new Set(['text', 'number', 'url', 'email', 'phone'])
const plain = (icon: string) => icon.replace('lucide:', '')

/** Page Info on the phone's card: the note's properties, each edited in place, then its counts. What a card can't edit (a relation, a date) opens the panel. */
export default (_app: PluginApp, panel: () => void) => (): MenuRow[] => {
	const at = rowOf(blockTree.current)
	const db = at && blockTree.notes ? blockTree.dbs.get(at.db) : null
	const vm = db?.loaded ? new ViewModel(db.source, db.views.view) : null
	const properties = vm && at ? vm.source.fields.filter((f) => !f.primary && !f.pageIcon && !f.pageCover).map((f) => property(vm, at.row, f, panel)) : []
	return [...properties, ...factsOfRow(blockTree.current).map((f) => ({ id: `fact:${f.key}`, label: f.label, icon: plain(f.icon ?? 'lucide:info'), value: f.value, group: 'facts' }))]
}

function property(vm: ViewModel, row: string, f: Field, panel: () => void): MenuRow {
	const { value } = vm.source.cell(row, f.id)
	const shown: MenuRow = { id: `prop:${f.id}`, label: f.name, icon: plain(vm.icon(f)), value: f.auto && value ? versionTime(new Date(String(value)).getTime()) : copyValueText(value, f, vm.kinds), group: 'properties' }
	if (!vm.writes(f) || f.computed) return shown
	const write = (to: Value) => vm.source.write([{ row, field: f.id, value: to }], `Edit ${f.name}`)
	if (f.type === 'checkbox') return { ...shown, value: undefined, on: value === true, run: () => write(value !== true) }
	if (f.type === 'choice' || f.type === 'multi') {
		const many = f.type === 'multi'
		const now = (Array.isArray(value) ? value : value ? [value] : []).map(String)
		const pick = (id: string) => write(!many ? (now.includes(id) ? null : id) : now.includes(id) ? now.filter((x) => x !== id) : [...now, id])
		const name = f.id === 'tags' ? 'New Tag' : 'New Option'
		return {
			...shown,
			items: [
				{ id: `${shown.id}:new`, label: `${name}…`, icon: 'plus', group: 'new', ask: { title: name, placeholder: 'Name', button: 'Add', run: (text) => add(vm, row, f, text, many ? now : []) } },
				...(f.options ?? []).map((o) => ({ id: `${shown.id}:${o.id}`, label: o.label, group: 'options', pressed: now.includes(o.id), stays: true, run: () => pick(o.id) })),
			],
		}
	}
	if (TYPED.has(f.type)) return { ...shown, ask: { title: f.name, text: editText(value, f, vm.kinds), button: 'Save', run: (text) => type(vm, row, f, text) } }
	return { ...shown, run: panel }
}

function type(vm: ViewModel, row: string, f: Field, text: string) {
	const left = vm.source.writeText([{ row, field: f.id, text }], `Edit ${f.name}`)
	if (left && left.length) vm.sayUnfit(f, text)
}

let steps = 0
/** Typing a name gives the row that option, made if there is none, beside the ones it has: one step to undo. */
function add(vm: ViewModel, row: string, f: Field, text: string, had: string[]) {
	if (!text.trim()) return
	const step = `card:${f.id}:${++steps}`
	vm.source.writeText([{ row, field: f.id, text }], `Edit ${f.name}`, step)
	const made = vm.source.cell(row, f.id).value
	if (had.length && Array.isArray(made)) vm.source.write([{ row, field: f.id, value: [...new Set([...had, ...made.map(String)])] }], `Edit ${f.name}`, step)
}
