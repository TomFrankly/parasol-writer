/**
 * The moments a page may be going away for good, when typing not yet handed back must be saved:
 * `pagehide` (a reload, the tab closed, the page into the back-forward cache),
 * `beforeunload`, and the tab hidden (`visibilitychange`; on a phone the browser may end a hidden
 * tab without another event). PageEditor saves there and ends the typing step, so what's typed
 * after coming back is a step of its own.
 *
 * `leave` is told which: `'closing'` for pagehide and beforeunload, when only a request the
 * browser finishes after the page is gone (fetch with keepalive) can still save; `'hidden'` for a
 * hidden tab, which is often only another tab in front (⌘T, a preview opened): the page is still
 * there, so an app's ordinary save works and keeps its own bookkeeping (a document's revision).
 *
 * As Bifocal's persist on beforeunload, pagehide and visibilitychange (src/app.ts, main at 2004c62).
 */
export type PageLeaveReason = 'hidden' | 'closing'

export function onPageLeave(leave: (reason: PageLeaveReason) => void, win: Window = window): () => void {
	const doc = win.document
	const closing = () => leave('closing')
	const hidden = () => doc.visibilityState === 'hidden' && leave('hidden')
	win.addEventListener('pagehide', closing)
	win.addEventListener('beforeunload', closing)
	doc.addEventListener('visibilitychange', hidden)
	return () => {
		win.removeEventListener('pagehide', closing)
		win.removeEventListener('beforeunload', closing)
		doc.removeEventListener('visibilitychange', hidden)
	}
}
