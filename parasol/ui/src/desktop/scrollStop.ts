/**
 * A scroll region the keyboard can reach (axe's scrollable-region-focusable). A region that
 * scrolls and holds nothing focusable needs a tab stop of its own, or a keyboard can't scroll it;
 * one that holds a link or a button doesn't (Tab reaches those, and the browser scrolls to them).
 * `scrollStop` watches the region and says which it is, as its size and content change:
 *
 *   <div class="body" {@attach scrollStop()}>…</div>                  sets tabindex="0" itself
 *   <div tabindex={stop ? 0 : -1} {@attach scrollStop((on) => (stop = on))}>…</div>
 *
 * A region that takes the stop draws the ring inside (`parasol-focus-inset`), since it clips.
 */

const FOCUSABLE =
	'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [contenteditable=""], [contenteditable="true"], [tabindex]:not([tabindex="-1"])'

/** Does the element scroll on either axis? */
export function scrolls(el: HTMLElement): boolean {
	const style = getComputedStyle(el)
	const y = /auto|scroll/.test(style.overflowY) && el.scrollHeight > el.clientHeight + 1
	const x = /auto|scroll/.test(style.overflowX) && el.scrollWidth > el.clientWidth + 1
	return x || y
}

/** Does it need its own tab stop: it scrolls and nothing inside it takes focus. */
export function needsStop(el: HTMLElement): boolean {
	return scrolls(el) && !el.querySelector(FOCUSABLE)
}

/** Without `set`, it puts tabindex="0" on the region while it needs one and takes it off after. */
export function scrollStop(set?: (on: boolean) => void) {
	return (el: HTMLElement) => {
		let last: boolean | null = null
		const apply =
			set ??
			((on: boolean) => {
				if (on) el.setAttribute('tabindex', '0')
				else el.removeAttribute('tabindex')
			})
		const check = () => {
			const on = needsStop(el)
			if (on === last) return
			last = on
			apply(on)
		}
		const sized = new ResizeObserver(check)
		sized.observe(el)
		const watchChildren = () => {
			for (const child of el.children) sized.observe(child)
		}
		watchChildren()
		const changed = new MutationObserver(() => {
			watchChildren()
			check()
		})
		changed.observe(el, { childList: true, subtree: true })
		return () => {
			sized.disconnect()
			changed.disconnect()
		}
	}
}
