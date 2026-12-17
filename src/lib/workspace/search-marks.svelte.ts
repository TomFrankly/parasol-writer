/**
 * What a notes-list search marks. The list's rows mark the typed words where they show (the title,
 * the matched line, tags), and the note open beside the list marks them in its text with the
 * editor's find highlights, scrolled to the first one, as VS Code's editor does for its Search
 * view. The marks last while the search does: clearing it clears them, and the reader's own ⌘F
 * search is never touched.
 *
 * The list's rows are the kit's, so they're marked with the CSS Custom Highlight API (no change to
 * their markup); a browser without it shows the rows unmarked.
 */
import type { Attachment } from 'svelte/attachments'
import type { Node } from 'prosemirror-model'
import { clearSearch, findKey, findMatches, findState, setSearch, type PageEditorHandle } from '@parasolui/editor'
import type { NoteViews } from '../editor/note-views.svelte'
import { queryWords } from './note-search'

type View = PageEditorHandle['view']

/** The notes list's search while it has one (NotesPane sets it); '' when there's none. */
export const listSearch = $state({ query: '' })

/**
 * What to mark in a note for `query`: the words as typed, side by side, where the note has them so;
 * else the longest typed word it has. '' when its text has none (a match on its title or tags).
 */
export function markIn(doc: Node, query: string): string {
	const words = queryWords(query)
	if (!words.length) return ''
	const phrase = words.join(' ')
	if (words.length > 1 && findMatches(doc, phrase).length) return phrase
	return [...words].sort((a, b) => b.length - a.length).find((w) => findMatches(doc, w).length) ?? ''
}

/** What this module marked in each editor, so it clears only its own marks. */
const marked = new WeakMap<View, { note: string; mark: string }>()

function follow(view: View, note: string, query: string) {
	if (view.isDestroyed) return
	const was = marked.get(view)
	const now = findState(view.state).query
	// The reader searched the note themself (⌘F): theirs stays.
	if (now && now !== was?.mark) return
	const mark = query ? markIn(view.state.doc, query) : ''
	if (!mark) {
		if (was && now === was.mark) clearSearch(view, false)
		marked.delete(view)
		return
	}
	if (was?.note === note && was.mark === mark) return
	// Another note: scroll to its first match. The same note, a new word typed: mark it where the reader is.
	if (was?.note !== note) setSearch(view, mark, false)
	else view.dispatch(view.state.tr.setMeta(findKey, { query: mark, caseSensitive: false }))
	marked.set(view, { note, mark })
}

/** Keeps each open note's marks in step with the notes list's search. Call once, in the app's script. */
export function followListSearch(views: NoteViews) {
	$effect(() => {
		const query = listSearch.query.trim()
		for (const v of views.views.values()) {
			const editor = v.current
			if (editor && v.shown) follow(editor.view, v.shown.id, query)
		}
	})
}

/** The highlight the list's marks are drawn with (`::highlight(pw-search)` in NotesPane). */
const HIGHLIGHT = 'pw-search'

/** Ranges of every typed word in the text under `box`. */
function rangesIn(box: HTMLElement, words: string[]): Range[] {
	const out: Range[] = []
	const walk = box.ownerDocument.createTreeWalker(box, NodeFilter.SHOW_TEXT)
	for (let n = walk.nextNode(); n; n = walk.nextNode()) {
		const text = n.nodeValue?.toLowerCase() ?? ''
		if (!text.trim()) continue
		for (const w of words) {
			for (let at = text.indexOf(w); at >= 0; at = text.indexOf(w, at + w.length)) {
				const r = box.ownerDocument.createRange()
				r.setStart(n, at)
				r.setEnd(n, at + w.length)
				out.push(r)
			}
		}
	}
	return out
}

/**
 * Marks the typed words in the rows under the element it's attached to, again as the rows change
 * (a scroll in a long list draws new ones). `query` is read in an effect: a new query re-marks.
 */
export function markRows(query: () => string): Attachment<HTMLElement> {
	return (box) => {
		const highlights = (globalThis.CSS as { highlights?: Map<string, unknown> } | undefined)?.highlights
		const Made = (globalThis as { Highlight?: new (...r: Range[]) => unknown }).Highlight
		if (!highlights || !Made) return
		const words = queryWords(query())
		let frame = 0
		const draw = () => {
			frame = 0
			if (words.length) highlights.set(HIGHLIGHT, new Made(...rangesIn(box, words)))
			else highlights.delete(HIGHLIGHT)
		}
		const later = () => (frame ||= requestAnimationFrame(draw))
		draw()
		const seen = new MutationObserver(later)
		if (words.length) seen.observe(box, { subtree: true, childList: true, characterData: true })
		return () => {
			seen.disconnect()
			cancelAnimationFrame(frame)
			highlights.delete(HIGHLIGHT)
		}
	}
}
