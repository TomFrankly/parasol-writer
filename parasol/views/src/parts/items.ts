/**
 * What every item layout (gallery, list, board) does with the pointer and keys, so each layout is
 * only its look: click an item to open it (⌘ or Shift selects it) and drag it to move it,
 * double-click its title to rename it, right-click (or ⌘/) for its menu; on a touch screen a long
 * press opens the menu and a long press then a move drags it, while a swipe scrolls; arrows walk the items as
 * the layout draws them (`vm.arrow`: ↓ is the card below in a gallery; the first ↓ selects the
 * first), ⌘↵ opens (↵ never does, as in Notion), F2 renames, ⌘A selects all,
 * ⌘⇧D duplicates, ⌘⇧ and an arrow moves the selected items (ViewModel.moveSelected), Delete or ⌫ deletes the selected items (a toast with Undo, design rule 97), Esc
 * closes the open page (the arrows go on from its row), then lets go.
 */
import { pictureOf, type Picture } from '@parasolui/ui/picture'
import type { Arrow, ViewModel } from '../view-model.svelte'
import { titleRenames } from '../core/view'
import type { SubitemCount } from '../core/subitems'
import { isContextMenuKey } from '@parasolui/ui/context-menu'
import { dragItems, type Flow } from './item-drag'
import { dragFrom } from '@parasolui/ui/drag'
import { passedByEditor } from './edit-keys'
export { lineStep } from './line-step'

export function pressItem(e: PointerEvent, vm: ViewModel, id: string, root: HTMLElement | undefined, flow: Flow) {
	if (e.button !== 0 || !root) return
	// A press on a control inside the item (a checkbox, a link) is the control's.
	if ((e.target as HTMLElement).closest('button, a, input')) return
	e.preventDefault()
	root.focus({ preventScroll: true })
	// On a touch screen nothing happens until the finger lifts or rests: a swipe is the page's scroll,
	// and a long press opens the item's menu (it doesn't also open the item or start a rename).
	const touch = e.pointerType === 'touch'
	// A list set to rename on click (its Layout settings): a press on the title types in it, and
	// the Open button beside the title opens the item.
	const renames = !e.shiftKey && !e.metaKey && !e.ctrlKey && titleRenames(vm.view) && !!(e.target as HTMLElement).closest('[data-title]') && vm.canRename
	const rename = () => {
		vm.sel.clear()
		vm.sel.rowAnchor = id
		vm.renaming = id
	}
	if (renames && !touch) return rename()
	if (e.shiftKey) return vm.sel.pickRow(id, 'extend')
	if (e.metaKey || e.ctrlKey) return vm.sel.pickRow(id, 'toggle')
	// A click opens the item, as a page or an email opens: it isn't a selection. Selecting is ⌘ or
	// Shift, a box dragged from empty space, or the arrows. Pressing one of several selected items
	// drags them all; a click on it opens it and lets go of the rest.
	// A press on a property's value that can be set (ItemFields and Card mark them): the click opens
	// that property's editor over the value, as Notion's list rows and cards do. It still drags the item.
	const value = (e.target as HTMLElement).closest<HTMLElement>('[data-set-field]')
	const click = value
		? () => vm.setProperty(value.dataset.setField!, [id], value.getBoundingClientRect(), true)
		: renames
		? rename
		: () => {
				vm.sel.clear()
				vm.sel.rowAnchor = id
				vm.open(id)
			}
	const onhold = touch ? holdMenu(vm, id, e.clientX, e.clientY) : undefined
	if (vm.canDragRows) dragItems(e, { vm, id, root, flow, onclick: click, onhold })
	else if (onhold) tapOrHold(e, click, onhold)
	else click()
}

/**
 * A long press's menu (on a touch screen): the item's menu where the finger rests, as a right-click
 * opens it. Returns how to close it again, for a held finger that moves on to drag the item.
 */
export function holdMenu(vm: ViewModel, id: string, x: number, y: number, field?: string) {
	return () => {
		if (!vm.sel.isRow(id)) vm.sel.pickRow(id, 'only')
		vm.menu = { x, y, row: id, field }
		return () => {
			// Only this menu: not one opened since (vm.menu holds a copy, so it's matched by its place).
			const m = vm.menu
			if (m && m.row === id && m.x === x && m.y === y) vm.menu = null
		}
	}
}

/** A touch press on something that doesn't drag: a tap is its click, a long press its `onhold`, a swipe the scroll. */
export function tapOrHold(e: PointerEvent, onclick: () => void, onhold: () => void) {
	dragFrom(e, { hold: onhold, move: () => {}, end: (dragged, _, cancelled) => !dragged && !cancelled && onclick() })
}

/** What a parent's sub-item toggle says: "Hide sub-items" while open, else how many it shows ("Show 2 sub-items"), of how many when a filter leaves some out ("Show 1 of 3 sub-items"). */
export function subitemsLabel(count: SubitemCount, open: boolean): string {
	if (open) return 'Hide sub-items'
	const n = count.shown === count.total ? count.total.toLocaleString() : `${count.shown.toLocaleString()} of ${count.total.toLocaleString()}`
	return `Show ${n} sub-item${count.total === 1 ? '' : 's'}`
}

/** Right-click: the item's menu at the pointer. An item that isn't selected becomes the selection first. */
export function menuItem(e: MouseEvent, vm: ViewModel, id: string) {
	if ((e.target as HTMLElement).closest('input, textarea, [contenteditable="true"]')) return
	e.preventDefault()
	if (!vm.sel.isRow(id)) vm.sel.pickRow(id, 'only')
	vm.menu = { x: e.clientX, y: e.clientY, row: id }
}

/** Double-click opens the item; on its title it renames it. */
export function openItem(e: MouseEvent, vm: ViewModel, id: string) {
	// A value that a click sets: the second click of a double one is its editor's, never the row's page.
	if ((e.target as HTMLElement).closest('button, a, input, [data-set-field]')) return
	if ((e.target as HTMLElement).closest('[data-title]') && vm.canRename) vm.renaming = id
	else vm.open(id)
}

/** The keys that open a row's menu at it: ⌘/ (Ctrl+/), the ContextMenu key and ⇧F10. */
export const isRowMenuKey = (e: KeyboardEvent) => isContextMenuKey(e) || ((e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey && (e.key === '/' || e.code === 'Slash'))

export function itemKey(e: KeyboardEvent, vm: ViewModel): boolean {
	if (passedByEditor(e)) return false
	const mod = e.metaKey || e.ctrlKey
	const k = e.key
	const one = vm.sel.rows.length === 1 ? vm.sel.rows[0] : vm.sel.rows.length ? null : vm.opened
	// The row the keys act on: the one selected item, the anchor of several, else the open one.
	const cursor = vm.cursor
	if (mod && k.toLowerCase() === 'z') vm[e.shiftKey ? 'redo' : 'undo']()
	else if (mod && e.shiftKey && k.toLowerCase() === 'd' && vm.sel.rows.length) vm.duplicate(vm.rows.filter((r) => vm.sel.isRow(r)))
	// ⌘↵ opens; a plain ↵ never opens a page (Notion's model, design rule 32).
	else if (k === 'Enter' && mod && cursor) vm.open(cursor)
	else if (k === 'F2' && one && vm.canRename) vm.renaming = one
	else if (isRowMenuKey(e)) {
		if (!cursor) return false
		// The item in this view (the open page can show the same row elsewhere on the page).
		const r = (vm.root ?? document).querySelector(`[data-row-id="${CSS.escape(cursor)}"]`)?.getBoundingClientRect()
		if (r) vm.menu = { x: r.left + 12, y: r.top + 12, row: cursor, keyboard: true }
	}
	else if (mod && k.toLowerCase() === 'a') vm.sel.selectAllRows()
	// Esc steps out one level: an open page first (keeping your place on its row), then the selection.
	else if (k === 'Escape' && vm.opened) vm.close()
	else if (k === 'Escape') vm.sel.clear()
	// Delete deletes the selected items, with an Undo toast (design rule 97).
	else if ((k === 'Delete' || k === 'Backspace') && vm.sel.rows.length && vm.source.removeRows) vm.removeRows(vm.rows.filter((r) => vm.sel.isRow(r)))
	// ⌘⇧ and an arrow moves the selected items: up and down in their column or list, left and right to the next group.
	else if (mod && e.shiftKey && !e.altKey && MOVES[k]) return vm.moveSelected(MOVES[k])
	else if (k === 'ArrowDown' || k === 'ArrowRight' || k === 'ArrowUp' || k === 'ArrowLeft') return stepItem(vm, k === 'ArrowDown' || k === 'ArrowRight' ? 1 : -1, e.shiftKey, k)
	else return false
	return true
}

const MOVES: Record<string, 'up' | 'down' | 'left' | 'right'> = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' }

/** Up to this many selected rows, `pickedInOrder` finds each one's place in the order. */
const FEW_PICKED = 8

/**
 * The selected rows, in the view's order. A step reads them on every key, so it never asks
 * `isRow` (a reactive read) of every row in the view: a few are found by their place, more are
 * read against a plain set of them. Only select all (`sel.all`), which has no list of ids, walks
 * every row.
 */
function pickedInOrder(vm: ViewModel, rows: string[]): string[] {
	if (vm.sel.all) return rows.filter((r) => vm.sel.isRow(r))
	const ids = vm.sel.rows
	if (ids.length <= FEW_PICKED) {
		const at = ids.map((id) => [rows.indexOf(id), id] as const).filter(([i]) => i >= 0)
		return at.sort((a, b) => a[0] - b[0]).map(([, id]) => id)
	}
	const set = new Set(ids)
	return rows.filter((r) => set.has(r))
}

/**
 * Steps the selection one item down (1) or up (-1), as ↓ ↑ do; `extend` (Shift) grows it. With the
 * arrow pressed, the layout says where it goes (`vm.arrow`: the card below in a gallery);
 * else the next item in order. False with no items.
 */
export function stepItem(vm: ViewModel, step: 1 | -1, extend = false, key?: Arrow): boolean {
	const rows = vm.rows
	if (!rows.length) return false
	// From the anchor; a plain arrow with several selected (a box) steps out past the selection's
	// end, and with nothing selected from the open item. Shift goes on from the end that moves (the
	// one away from the anchor), so each Shift+arrow grows the selection one more.
	const picked = pickedInOrder(vm, rows)
	const anchor = vm.sel.rowAnchor
	const lead = picked.length > 1 && anchor && vm.sel.isRow(anchor) ? (picked[0] === anchor ? picked.at(-1) : picked[0]) : null
	const from = extend ? (lead ?? anchor ?? (picked.length ? null : vm.opened)) : picked.length > 1 ? (step > 0 ? picked.at(-1) : picked[0]) : (anchor ?? (picked.length ? null : vm.opened))
	const at = from ? rows.indexOf(from) : -1
	const laid = from && at >= 0 && key ? vm.arrow?.(from, key) : undefined
	const next = laid ?? rows[Math.max(0, Math.min(rows.length - 1, at < 0 ? 0 : at + step))]
	vm.sel.pickRow(next, extend ? 'extend' : 'only')
	// An open page follows the selection as it moves: the peek shows the row the keys are on.
	if (vm.opened && !extend && next !== vm.opened) vm.open(next)
	if (vm.reveal) vm.reveal(next)
	else (vm.root ?? document).querySelector(`[data-row-id="${CSS.escape(next)}"]`)?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
	return true
}

/**
 * Triage keys (flourish 109), with ViewHost's `triage` on, as in Gmail and Superhuman: J and K step
 * down and up like ↓ ↑, bare and from the view, never from a field (there they type). The other half
 * is in `ViewModel.removeRows`: a deleted row hands the selection to the row now in its place.
 */
export function triageKey(e: KeyboardEvent, vm: ViewModel): boolean {
	if (!vm.triage || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || e.isComposing) return false
	if ((e.target as Element | null)?.closest?.('input, textarea, select, [contenteditable]:not([contenteditable="false"])')) return false
	const k = e.key.toLowerCase()
	return k === 'j' ? stepItem(vm, 1) : k === 'k' ? stepItem(vm, -1) : false
}

export function itemCopy(e: ClipboardEvent, vm: ViewModel) {
	if (!vm.sel.rows.length) return
	e.preventDefault()
	e.clipboardData?.setData('text/plain', vm.copy())
}

/**
 * A row's cover picture: the value of the view's cover field (Cards → Cover, `view.gallery.cover`)
 * as a URL, or null when the view has no cover or the row no picture. Every layout shows it: on top
 * of a gallery or board card, at the end of a list row, and beside a table row's title.
 */
export function coverOf(vm: ViewModel, id: string): string | null {
	return coverPicture(vm, id)?.src ?? null
}

/** The same cover as a Picture: its URL with its framing (focal point, zoom) and credit, for drawing it framed. */
export function coverPicture(vm: ViewModel, id: string): Picture | null {
	const f = vm.view.gallery.cover
	return f ? pictureOf(vm.cell(id, f).value) : null
}

/**
 * Whether any row in the view has a cover picture. A row's picture slot before its title shows only
 * then: with no picture anywhere, an empty slot on every row reads as a broken image.
 */
export const anyCover = (vm: ViewModel) => !!vm.view.gallery.cover && vm.rows.some((id) => coverPicture(vm, id))
