/**
 * A row opening in the modal grows out of its row, and the modal shrinks back into the row when it
 * closes (flourish 5, `view-transition`): the open and close run through @parasolui/ui's `swapLayout`,
 * with the row and the page (the modal) named as one part, so the view transition carries the one
 * box into the other and crossfades the rest.
 *
 *   vm.swapOpen = openMorph(vm, () => document.querySelector('[data-dv-page="…"]'), { when: () => rowIn === 'modal' })
 *
 * The page surfaces carry `data-dv-page` (ViewHost's and an app's own composition, as the
 * task board's WorkView, @parasolui/tasks). Its CSS comes with it.
 *
 * - Only from a row on screen: a row scrolled away, a page `when` turns down or the flourish
 *   off, and the change just happens.
 * - A part is named only while it is in the swap (`MORPH_ATTR`, and the name only applies under
 *   `SWAP_CLASS`), so two views never clash.
 * - Reduced motion: swapLayout's crossfade. No view transitions (older engines, jsdom): the open
 *   or close happens at once, as before.
 */
import { tick } from 'svelte'
import { flourishOn } from '@parasolui/ui/flourish'
import { SWAP_CLASS, swapLayout } from '@parasolui/ui/motion'
import type { OpenAs, ViewModel } from '../view-model.svelte'

/** Marks the one part (the row, then the page) the swap carries; the CSS below names it. */
export const MORPH_ATTR = 'data-dv-morph'

// The marked part is named only during a swap. A dialog page doesn't also zoom in on its own
// meanwhile (the swap carries it); one closing keeps its exit until the swap has its picture
// (a dialog closed with Esc starts closing before the swap does), then hides (`LEAVING_ATTR`).
const LEAVING_ATTR = 'data-dv-morph-leaving'
const STYLES = `
:root.${SWAP_CLASS} [${MORPH_ATTR}] { view-transition-name: dv-open-row; }
:root.${SWAP_CLASS} [data-dv-page][data-slot='dialog-content'][data-state='open'] { animation: none; }
:root.${SWAP_CLASS} [${LEAVING_ATTR}] { visibility: hidden; }
`
const styled = new WeakSet<Document>()
function adoptStyles(doc: Document) {
	const view = doc.defaultView
	if (styled.has(doc) || !view || !('adoptedStyleSheets' in doc)) return
	const sheet = new view.CSSStyleSheet()
	sheet.replaceSync(STYLES)
	doc.adoptedStyleSheets = [...doc.adoptedStyleSheets, sheet]
	styled.add(doc)
}

function onScreen(el: Element | null | undefined): el is HTMLElement {
	if (!(el instanceof HTMLElement) || !el.isConnected) return false
	const r = el.getBoundingClientRect()
	const view = el.ownerDocument.defaultView
	if (!view || r.width === 0 || r.height === 0) return false
	return r.bottom > 0 && r.right > 0 && r.top < view.innerHeight && r.left < view.innerWidth
}

/** Where a box is, as one number for swapLayout's distance (its centre and size, in layout px). */
function spot(el: Element | null | undefined): number {
	if (!el) return 0
	const r = el.getBoundingClientRect()
	return Math.abs(r.left + r.width / 2) + Math.abs(r.top + r.height / 2) + r.width / 2 + r.height / 2
}

export function openMorph(
	vm: ViewModel,
	page: () => Element | null | undefined,
	{ when = () => true }: { when?: (as: OpenAs) => boolean } = {},
): NonNullable<ViewModel['swapOpen']> {
	return (update, id, as, opening) => {
		const rowEl = () => vm.root?.querySelector(`[data-row-id="${CSS.escape(id)}"]`)
		const from = opening ? rowEl() : page()
		if (!flourishOn('view-transition') || !when(as) || !onScreen(from) || !from) return update()
		const doc = from.ownerDocument
		adoptStyles(doc)
		let named: Element | null | undefined = from
		from.setAttribute(MORPH_ATTR, '')
		void swapLayout(
			async () => {
				// The old picture is taken: the page that closes goes now, so only the swap shows it.
				named?.removeAttribute(MORPH_ATTR)
				if (!opening) from.setAttribute(LEAVING_ATTR, '')
				update()
				await tick()
				// A dialog draws its page a moment after it opens (its portal): wait a few turns for it.
				const find = () => (opening ? page() : rowEl())
				for (let i = 0; i < 3 && !find(); i++) await new Promise((r) => setTimeout(r))
				const to = find()
				named = onScreen(to) ? to : null
				named?.setAttribute(MORPH_ATTR, '')
			},
			{
				doc,
				distance: () => spot(named),
				onfinish: () => {
					named?.removeAttribute(MORPH_ATTR)
					from.removeAttribute(MORPH_ATTR)
					from.removeAttribute(LEAVING_ATTR)
				},
			},
		)
	}
}
