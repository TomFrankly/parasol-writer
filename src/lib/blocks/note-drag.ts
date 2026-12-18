/**
 * A note dragged out of a Notes workspace's list pane onto the sidebar: onto a folder it moves
 * there, onto Bookmarks it's bookmarked, as a Markdown workspace's notes list and folders do. The
 * list's rows are the kit's, whose own drag only reorders inside the view, so this follows the
 * same press beside it: the sidebar's rows say what they take (`data-note-drop`), and the one the
 * pointer is over is ringed as the sidebar's own drop inside a row is (`data-drop-inside`).
 */
import { liftGhost } from '@parasolui/ui/drag'

/** On a sidebar row that takes dropped notes: a folder's id, or Bookmarks. */
export const NOTE_DROP = 'data-note-drop'
const RING = 'data-drop-inside'
/** How far the pointer moves before a press is a drag, as the kit's. */
const SLOP = 4

export function dragNotesOut(
	e: PointerEvent,
	opts: {
		/** The row pressed. */
		row: HTMLElement
		/** How many notes are held (the selected rows, when the pressed one is among them). */
		count: number
		/** Draw what's held under the pointer (when the view isn't dragging it itself). */
		ghost: boolean
		/** Whether a sidebar row (its `data-note-drop`) takes what's held. */
		accepts: (target: string) => boolean
		drop: (target: string) => void
	},
) {
	// A touch scrolls the list; a note moves from its menu there.
	if (e.button !== 0 || e.pointerType === 'touch') return
	let dragging = false
	let ghost: ReturnType<typeof liftGhost> | null = null
	let over: HTMLElement | null = null
	const ring = (el: HTMLElement | null) => {
		if (el === over) return
		over?.removeAttribute(RING)
		over = el
		over?.setAttribute(RING, '')
	}
	const at = (ev: PointerEvent) => {
		const el = document.elementFromPoint(ev.clientX, ev.clientY)?.closest<HTMLElement>(`[${NOTE_DROP}]`) ?? null
		return el && opts.accepts(el.getAttribute(NOTE_DROP)!) ? el : null
	}
	const move = (ev: PointerEvent) => {
		if (!dragging) {
			if (Math.hypot(ev.clientX - e.clientX, ev.clientY - e.clientY) < SLOP) return
			dragging = true
			if (opts.ghost) ghost = liftGhost([opts.row], e, { count: opts.count })
		}
		ghost?.move(ev)
		ring(at(ev))
	}
	const stop = () => {
		window.removeEventListener('pointermove', move, true)
		window.removeEventListener('pointerup', up, true)
		window.removeEventListener('pointercancel', cancel, true)
		window.removeEventListener('keydown', key, true)
	}
	const finish = (to: HTMLElement | null) => {
		stop()
		ring(null)
		ghost?.drop(to ? () => to : 'start')
		if (to) opts.drop(to.getAttribute(NOTE_DROP)!)
	}
	const up = (ev: PointerEvent) => finish(dragging ? at(ev) : null)
	const cancel = () => finish(null)
	const key = (ev: KeyboardEvent) => ev.key === 'Escape' && finish(null)
	window.addEventListener('pointermove', move, true)
	window.addEventListener('pointerup', up, true)
	window.addEventListener('pointercancel', cancel, true)
	window.addEventListener('keydown', key, true)
}
