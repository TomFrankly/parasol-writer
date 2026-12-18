/**
 * A click outside an open editor or popup only closes it (design rule 89). While `clickAway` is on
 * an element, the first press outside it is taken: it closes the element (`onAway`: keep what was
 * typed, shut the popup) and goes no further, so it doesn't also select a row, press a button,
 * start a drag or open another editor. The next press is an ordinary one.
 *
 *   <input {@attach clickAway(() => commit())} />
 *   <div role="dialog" {@attach clickAway(() => (open = false))}>
 *
 * Nested ones stack: only the newest takes the press (a list opened from a popover closes first,
 * then the popover). A press inside another layer that's open above the page (a menu or list
 * the element opened, a toast) is that layer's own. Mark anything else a press may reach with
 * `data-parasol-click-through`.
 *
 * `through`: for a field typed into in place (a cell's text, a row's name), as Google Sheets and
 * Notion have it: the press outside keeps what was typed (`onAway`) and still does what it was
 * for (selects the next cell, presses the button, opens the folder). Pickers and popups that
 * float over the page keep the default: the press only closes them.
 *
 *   <input {@attach clickAway(() => commit(), { through: true })} />
 */
import type { Attachment } from 'svelte/attachments'

type Entry = { el: HTMLElement; onAway: (event: PointerEvent) => void; through: boolean }
const stack: Entry[] = []
let installed = false
/** A press was taken: its click (and the rest of that gesture) is taken too. */
let swallowing = false

/** Layers that float over the page: a press in one belongs to it, not to what's under it. */
const LAYER = '[data-bits-floating-content-wrapper], [data-parasol-click-through], [data-sonner-toaster]'

function inside(entry: Entry, target: Element) {
	if (entry.el.contains(target)) return true
	// Another layer that this element doesn't sit inside (one it opened, a toast): its own press.
	const layer = target.closest(LAYER)
	return !!layer && !layer.contains(entry.el)
}

/** Still open: on the page, and not playing its closing animation (Bits keeps it there, closed). */
const live = (entry: Entry) => entry.el.isConnected && !entry.el.closest('[data-state="closed"], [inert]')

function swallow(event: Event) {
	if (!swallowing) return
	event.preventDefault()
	event.stopImmediatePropagation()
	if (event.type === 'click' || event.type === 'contextmenu') swallowing = false
}

function onPointerDown(event: PointerEvent) {
	swallowing = false
	const top = stack.findLast(live)
	if (!top) return
	if (event.button !== 0 && event.button !== 2) return
	const target = event.target instanceof Element ? event.target : null
	if (!target || inside(top, target)) return
	// A field typed into in place: what was typed is kept, and the press goes on to what it landed on.
	if (top.through) return top.onAway(event)
	event.preventDefault()
	event.stopImmediatePropagation()
	// Its click is taken too; a press that never makes one stops being taken at the next press.
	swallowing = true
	top.onAway(event)
}

function install() {
	if (installed) return
	installed = true
	window.addEventListener('pointerdown', onPointerDown, true)
	for (const type of ['mousedown', 'mouseup', 'click', 'dblclick', 'contextmenu', 'auxclick'])
		window.addEventListener(type, swallow, true)
}

/** While on an element, a press outside it only closes it (`onAway`); with `through` it closes it and still acts. Off with `false`. */
export function clickAway(onAway: ((event: PointerEvent) => void) | false, options: { through?: boolean } = {}): Attachment<HTMLElement> {
	return (el) => {
		if (!onAway) return
		const entry: Entry = { el, onAway, through: !!options.through }
		stack.push(entry)
		install()
		return () => {
			const i = stack.indexOf(entry)
			if (i >= 0) stack.splice(i, 1)
			// The listeners stay: the click after a taken press arrives once the element has gone.
		}
	}
}
