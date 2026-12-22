/**
 * Editing one property of an open row (its page, its details dialog): what's typed is written as
 * it's typed, in one undo step, and Esc puts back what was there. A value opened and left with
 * nothing typed isn't written, so a number shown rounded keeps its decimals and a formula's value
 * goes on following its formula.
 */
import type { CellData, Field } from '../core/model'
import type { ViewModel } from '../view-model.svelte'
import { editText, keepLinks } from '../core/types'

type Open = { row: string; field: Field; key: string; was: CellData; opened: string; last: string }

export class FieldEdit {
	#open = $state.raw<{ row: string; field: string } | null>(null)
	/** The property whose editor is open. Stepping to another row closes it; its editor keeps what was typed, in its own row. */
	get field(): string | null {
		return this.#open && this.#open.row === this.#row() ? this.#open.field : null
	}
	#row: () => string
	#vm: () => ViewModel
	#n = 0
	/** The row and value the open editor is for; it outlives `field`, so an editor taken off the page still writes what was typed, to its own row. */
	#at: Open | null = null

	constructor(vm: () => ViewModel, row: () => string) {
		this.#vm = vm
		this.#row = row
	}

	/** Opens a property's editor, once all of its value is here (vm.held). */
	start(f: Field) {
		const vm = this.#vm()
		const row = this.#row()
		const n = ++this.#n
		vm.held([row], [f.id], () => {
			if (n !== this.#n || row !== this.#row()) return
			const was = $state.snapshot(vm.source.cell(row, f.id)) as CellData
			const opened = editText(was.value, f, vm.kinds)
			this.#at = { row, field: f, key: `field:${row}:${f.id}:${n}`, was, opened, last: opened }
			this.#open = { row, field: f.id }
		})
	}

	/** Writes the text so far. Typed back to what it opened as: the value it had, as it was. */
	live(text: string) {
		const at = this.#at
		if (!at || text === at.last) return
		at.last = text
		if (text === at.opened) return this.#wrote ? this.#back(at) : void (this.#unfit = false)
		const left = this.#vm().source.writeText([{ row: at.row, field: at.field.id, text: keepLinks(text, at.was.value, at.field, this.#vm().kinds) }], `Edit ${at.field.name}`, at.key)
		// Text that doesn't fit so far ("12:"): the old value, not the last text that did fit.
		const unfit = !!left && left.length > 0
		if (!unfit) this.#wrote = true
		else if (this.#wrote) this.#back(at)
		this.#unfit = unfit
	}
	#wrote = false
	#unfit = false
	#back(at: Open) {
		this.#unfit = false
		const cell = { row: at.row, field: at.field.id }
		this.#vm().source.write([at.was.origin === 'typed' ? { ...cell, value: at.was.value } : { ...cell, revert: true }], `Edit ${at.field.name}`, at.key)
	}

	/** Keeps the text and closes the editor. Text that doesn't fit the property is said, and the old value stays. */
	commit(text: string) {
		const at = this.#at
		if (!at) return
		this.live(text)
		if (this.#unfit) this.#vm().sayUnfit(at.field, text)
		this.#close(at)
	}

	/** Esc: the value it had. */
	cancel() {
		const at = this.#at
		if (!at) return
		if (this.#wrote) this.#back(at)
		this.#close(at)
	}
	#close(at: Open) {
		this.#at = null
		this.#wrote = this.#unfit = false
		if (this.#open?.row === at.row && this.#open.field === at.field.id) this.#open = null
	}
}
