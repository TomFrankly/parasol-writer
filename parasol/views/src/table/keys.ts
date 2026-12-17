/**
 * The table's keys while it has focus and nothing is being typed into, as one function so the
 * rules read in one place. Returns true when it handled the key.
 *
 * Notion's model (design rule 32): ↵ edits a value you can type into and never opens a page (on
 * a value it can't edit it does nothing, as before); ⌘↵ opens the row from any value, or the one
 * row ticked in the gutter. Delete or ⌫ clears the selected values, and deletes the selected rows
 * when whole rows are ticked (a toast with Undo, design rule 97). ⌘/ opens the row's menu
 * (Table.svelte). Esc closes an open page first, keeping the selection, then lets go of it.
 */
import type { ViewModel } from '../view-model.svelte'
import { passedByEditor } from '../parts/edit-keys'

const mod = (e: KeyboardEvent) => e.metaKey || e.ctrlKey

export function tableKey(e: KeyboardEvent, vm: ViewModel): boolean {
	// A ⌘ key a value's editor let through is the app's, never the table's.
	if (passedByEditor(e)) return false
	const { sel } = vm
	const k = e.key
	if (mod(e) && k.toLowerCase() === 'z') {
		if (e.shiftKey) vm.redo()
		else vm.undo()
		return true
	}
	if (mod(e) && k.toLowerCase() === 'y') return (vm.redo(), true)
	if (mod(e) && k.toLowerCase() === 'a') return (sel.selectAll(), true)
	if (mod(e) && k.toLowerCase() === 'd') return (vm.fillDown(), true)

	// ⌘⇧↑ ↓ with whole rows ticked moves them up or down (ViewModel.moveSelected); with values selected it selects to the edge.
	if (mod(e) && e.shiftKey && !e.altKey && (k === 'ArrowUp' || k === 'ArrowDown') && !sel.focus && sel.rows.length) return vm.moveSelected(k === 'ArrowUp' ? 'up' : 'down')
	const arrows: Record<string, [number, number]> = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] }
	if (arrows[k]) {
		const back = vm.opened ?? sel.rowAnchor
		// From selected rows, arrows step to a value in the first one.
		if (!sel.focus && sel.rows.length) sel.pick({ row: sel.rows[0], field: vm.fieldIds[0] })
		// From the open page's row, or after one closes, the arrows go on from its row.
		else if (!sel.focus && back && vm.rows.includes(back) && !mod(e)) {
			sel.pick({ row: back, field: vm.fieldIds[0] })
			sel.move(arrows[k][0], arrows[k][1])
		}
		// Nothing selected yet: the first arrow selects the first value; the next one moves.
		else if (!sel.focus && !mod(e) && !e.shiftKey && vm.rows.length && vm.fieldIds.length) sel.pick({ row: vm.rows[0], field: vm.fieldIds[0] })
		else if (mod(e)) sel.jump(k === 'ArrowUp' ? 'top' : k === 'ArrowDown' ? 'bottom' : k === 'ArrowLeft' ? 'start' : 'end', e.shiftKey)
		else sel.move(arrows[k][0], arrows[k][1], e.shiftKey)
		// An open page follows the value as it moves to another row, as the item layouts' does.
		if (vm.opened && !e.shiftKey && sel.focus && sel.focus.row !== vm.opened) vm.follow(sel.focus.row)
		return true
	}
	if (k === 'Home' || k === 'End') return (sel.jump(k === 'Home' ? 'start' : 'end', e.shiftKey), true)
	if (k === 'Tab') return (sel.move(0, e.shiftKey ? -1 : 1), true)
	if (k === 'Escape' && vm.opened) return (vm.close(), true)
	if (k === 'Escape') {
		if (!sel.size && !sel.rows.length) return false
		sel.clear()
		return true
	}
	if (k === 'Delete' || k === 'Backspace') {
		// Whole rows ticked in the gutter: delete them (Notion's Delete). Values: clear them (an edit).
		if (!sel.size && sel.rows.length) {
			if (!vm.source.removeRows) return false
			vm.removeRows(vm.rows.filter((r) => sel.isRow(r)))
			return true
		}
		if (!sel.size) return false
		vm.clear()
		return true
	}

	// ⌘↵ with rows ticked in the gutter opens the first (with a value selected, Table.svelte opens its row).
	if (k === 'Enter' && mod(e) && !sel.focus && sel.rows.length && vm.canOpen) return (vm.open(vm.rows.find((r) => sel.isRow(r)) ?? sel.rows[0]), true)
	const f = sel.focus && vm.field(sel.focus.field)
	if (!sel.focus || !f) return false
	// A view whose rows open with a click on them (ViewHost's `open="row"`): ↵ opens the row too.
	if (k === 'Enter' && !mod(e) && !e.shiftKey && !e.altKey && vm.opens === 'row' && vm.canOpen) return (vm.open(sel.focus.row), true)
	if (k === ' ' && f.type === 'checkbox' && !vm.kind(f)?.editor) {
		const on = vm.cell(sel.focus.row, f.id).value === true
		const cells = sel.cells.filter((c) => vm.field(c.field)?.type === 'checkbox')
		vm.setAll(cells, on ? 'no' : 'yes')
		return true
	}
	// A tick box and a picture have no editor to open, unless the field's kind brings one.
	if (f.readOnly || ((f.type === 'checkbox' || f.type === 'image') && !vm.kind(f)?.editor)) return false
	if (k === 'Enter' || k === 'F2') return (vm.startEdit(sel.focus, null), true)
	// Typing a character starts editing with it, as a spreadsheet does.
	if (k.length === 1 && !mod(e) && !e.altKey) {
		vm.startEdit(sel.focus, vm.typeOf(f).freeText || f.type === 'choice' || f.type === 'multi' ? k : null)
		return true
	}
	return false
}
