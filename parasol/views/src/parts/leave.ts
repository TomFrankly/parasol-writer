/**
 * What to do when an editor in a row loses the focus. Usually the person went elsewhere, and `leave`
 * keeps what's typed. But a row that moves (a sort, a change from outside) is taken off the page and
 * put back, which drops the focus too: then `back` gives it back, and the typing goes on.
 */
export function onLeave(e: FocusEvent, el: Element, leave: () => void, back: () => void) {
	// The focus went to something (or it's the window that lost it): the person left.
	if (e.relatedTarget || (document.activeElement && document.activeElement !== document.body)) return leave()
	const beside = sides(el)
	queueMicrotask(() => {
		// Taken off the page for good: the editor keeps what's typed as it goes (its onDestroy).
		if (!el.isConnected) return
		const now = sides(el)
		if (now.length === beside.length && now.every((n, i) => n === beside[i])) leave()
		else back()
	})
}
/** What sits on each side of an element and of all it's in: a move changes it. */
function sides(el: Element): (Element | null)[] {
	const out: (Element | null)[] = []
	for (let e: Element | null = el; e; e = e.parentElement) out.push(e.parentElement, e.previousElementSibling, e.nextElementSibling)
	return out
}
