/**
 * Escape closes only the innermost thing: a dialog that holds a row's page (the modal, the centre
 * peek) stays open when something inside it took the Escape: a picker that closed, a property its
 * page let go of (they call preventDefault or stopPropagation). The kit Dialog (bits-ui) hears
 * Escape on the document and would close anyway.
 *
 *   const esc = innerEscape()
 *   <Dialog.Content onEscapeKeydown={esc.onEscapeKeydown}>
 *     <div style="display: contents" {@attach esc.attach}>…the page…</div>
 * The box goes on a wrapper inside the dialog, not on Dialog.Content (an attachment passed to
 * the kit's Content doesn't reach bits-ui's element).
 *
 * The box notes whether the page took the Escape as the key leaves it, and the dialog reads that
 * note when it hears the key, on the document. It can't look at the event itself by then: bits
 * prevents the key before it asks. Two things keep the note honest:
 * - It is taken with Svelte's `on`, which runs the page's own `onkeydown` handlers (delegated to
 *   the app's root) first; a plain bubble listener here would run before them.
 * - A noted Escape that something stops between here and the document never reaches the dialog,
 *   so the dialog only believes a note whose key press is still on its way (`eventPhase`), never
 *   one left from an earlier press. (bits hands the dialog a copy made on the spot, so the two
 *   can't be matched by `timeStamp`, and a microtask would clear the note between two listeners
 *   of one real key press.)
 */
import { on } from 'svelte/events'

export function innerEscape(): { attach: (el: HTMLElement) => () => void; onEscapeKeydown: (e: KeyboardEvent) => void } {
	/** The Escape the page took, while it is the one being heard. */
	let taken: KeyboardEvent | null = null
	const attach = (el: HTMLElement): (() => void) => {
		const off = on(el, 'keydown', (e) => {
			if (e.key === 'Escape') taken = e.defaultPrevented ? e : null
		})
		return () => {
			off()
			taken = null
		}
	}
	const onEscapeKeydown = (e: KeyboardEvent): void => {
		// Once a key press is over its event's phase is NONE, so an old one says nothing about this press.
		if (taken && taken.eventPhase !== Event.NONE) e.preventDefault()
		taken = null
	}
	return { attach, onEscapeKeydown }
}
