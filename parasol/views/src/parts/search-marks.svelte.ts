/**
 * The view's search marked in its rows (`::highlight(parasol-search-match)`), as Notion and most
 * apps mark it: wherever an item shows the searched text (a title, a text, a tag, a relation, a
 * number), in every layout.
 *
 *   <div {@attach searchMarks(() => vm.view.search)}>…</div>
 *
 * Marked with the CSS Custom Highlight API, so no cell's markup changes, and only in the items
 * drawn (`[data-row-id]`): what a search costs doesn't grow with the rows it matches. The marks
 * follow the items as they're drawn, scrolled in or changed. A browser without the API marks nothing.
 */
import type { Attachment } from 'svelte/attachments'

export const SEARCH_MATCH_HIGHLIGHT = 'parasol-search-match'
/** On an element inside an item whose text isn't the row's (a table row's number, the title's Open button): its text is never marked. */
export const SEARCH_SKIP_ATTR = 'data-search-skip'

type HighlightRegistry = { set(name: string, h: unknown): void; delete(name: string): void }
const registry = (): HighlightRegistry | undefined => (globalThis.CSS as unknown as { highlights?: HighlightRegistry } | undefined)?.highlights
const HighlightCtor = (): (new (...ranges: AbstractRange[]) => unknown) | undefined => (globalThis as unknown as { Highlight?: new (...ranges: AbstractRange[]) => unknown }).Highlight

/** Each view's marks: the page has one highlight of this name, so every view on it shares it. */
const marks = new Map<Element, AbstractRange[]>()
function publish() {
	const highlights = registry()
	const Ctor = HighlightCtor()
	if (!highlights || !Ctor) return
	const all = [...marks.values()].flat()
	if (all.length) highlights.set(SEARCH_MATCH_HIGHLIGHT, new Ctor(...all))
	else highlights.delete(SEARCH_MATCH_HIGHLIGHT)
}

/** The outermost item `item` is in (an item inside another is walked with it), within `root`. */
function outermost(root: Element, item: Element): Element {
	for (let outer = item.parentElement?.closest('[data-row-id]'); outer && root.contains(outer); outer = outer.parentElement?.closest('[data-row-id]')) item = outer
	return item
}

/** `root`'s drawn items, the outermost ones. */
function itemsOf(root: Element): Element[] {
	return [...root.querySelectorAll('[data-row-id]')].filter((item) => outermost(root, item) === item)
}

/** Where `q` (lowercase) is in one item's text, any case. */
function rangesIn(item: Element, q: string): AbstractRange[] {
	const out: AbstractRange[] = []
	const walker = item.ownerDocument.createTreeWalker(item, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, {
		acceptNode: (n) => (n.nodeType !== Node.ELEMENT_NODE ? NodeFilter.FILTER_ACCEPT : (n as Element).hasAttribute(SEARCH_SKIP_ATTR) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_SKIP),
	})
	for (let node = walker.nextNode(); node; node = walker.nextNode()) {
		const raw = node.nodeValue ?? ''
		if (raw.length < q.length) continue
		const text = raw.toLowerCase()
		// A letter whose lowercase is longer (İ) would put the marks off by one: that text goes unmarked.
		if (text.length !== raw.length) continue
		for (let at = text.indexOf(q); at >= 0; at = text.indexOf(q, at + q.length)) {
			// A static range: the browser keeps a live one up to date on every change to the page, which made scrolling with a search several times slower.
			out.push(new StaticRange({ startContainer: node, startOffset: at, endContainer: node, endOffset: at + q.length }))
		}
	}
	return out
}

/** Where `q` (lowercase) is in the text of `root`'s drawn items, any case. */
export function matchRanges(root: Element, q: string): AbstractRange[] {
	return q ? itemsOf(root).flatMap((item) => rangesIn(item, q)) : []
}

/**
 * The items a change touched (not the rest of the view, such as a count that changes as rows
 * load) into `into`; whether it took any away.
 */
function touched(root: Element, r: MutationRecord, into: Set<Element>): boolean {
	const at = r.target.nodeType === Node.ELEMENT_NODE ? (r.target as Element) : r.target.parentElement
	const item = at?.closest('[data-row-id]')
	if (item && root.contains(item)) into.add(outermost(root, item))
	for (const n of r.addedNodes) {
		if (n.nodeType !== Node.ELEMENT_NODE || !(n as Element).isConnected) continue
		const el = n as Element
		if (el.matches('[data-row-id]')) into.add(outermost(root, el))
		else for (const inner of el.querySelectorAll('[data-row-id]')) into.add(outermost(root, inner))
	}
	for (const n of r.removedNodes) if (n.nodeType === Node.ELEMENT_NODE && ((n as Element).matches('[data-row-id]') || (n as Element).querySelector('[data-row-id]'))) return true
	return false
}

/**
 * Marks `search` in the element's drawn items while it's set, again whenever what's drawn changes:
 * only the items a change touched are read again (a table drawing its rows in full a few a frame
 * reads those few, not every row on screen each frame).
 */
export function searchMarks(search: () => string): Attachment<HTMLElement> {
	return (el) => {
		let q = ''
		let frame = 0
		/** Each item's marks, read once and again only when it changes. */
		const byItem = new Map<Element, AbstractRange[]>()
		const dirty = new Set<Element>()
		let all = true
		let gone = false
		const mark = () => {
			frame = 0
			if (!q) byItem.clear()
			else if (all) {
				byItem.clear()
				for (const item of itemsOf(el)) byItem.set(item, rangesIn(item, q))
			} else {
				if (gone) for (const item of byItem.keys()) if (!el.contains(item)) byItem.delete(item)
				for (const item of dirty) {
					if (!el.contains(item)) byItem.delete(item)
					else byItem.set(item, rangesIn(item, q))
				}
			}
			all = gone = false
			dirty.clear()
			if (byItem.size) marks.set(el, [...byItem.values()].flat())
			else marks.delete(el)
			publish()
		}
		const soon = () => {
			if (!frame) frame = requestAnimationFrame(mark)
		}
		const watch = new MutationObserver((records) => {
			const before = dirty.size
			let took = false
			for (const r of records) took = touched(el, r, dirty) || took
			gone ||= took
			if (took || dirty.size > before) soon()
		})
		$effect(() => {
			q = search().trim().toLowerCase()
			watch.disconnect()
			all = true
			// Only while there's a search: a view without one watches nothing.
			if (q) watch.observe(el, { childList: true, subtree: true, characterData: true })
			soon()
		})
		return () => {
			watch.disconnect()
			if (frame) cancelAnimationFrame(frame)
			marks.delete(el)
			publish()
		}
	}
}
