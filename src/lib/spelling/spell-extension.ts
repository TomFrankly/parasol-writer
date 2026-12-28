/**
 * Spell check in the editor: a red wavy underline under each word the dictionary doesn't know
 * (not in code, web addresses or the word being typed). A right-click on one has its spellings,
 * Add to Dictionary and Ignore Spelling at the top of the page's own menu (SpellItems.svelte). The
 * browser's own spell check is off in the page, so there is only one.
 *
 * On a touch screen (`pointer: coarse`: a phone, a tablet) Writer's checker steps aside and the
 * page keeps the system's spell check and the keyboard's autocorrect. A phone keyboard corrects as
 * you type and underlines words itself, and a long press on a word opens the system's own menu
 * (the iPhone's callout), so Writer's menu couldn't be reached there anyway. Its dictionary isn't
 * loaded either, which saves a phone about 1 MB.
 */
import type { ContextItems, Extension } from '@parasolui/editor'
import { Plugin, PluginKey, type EditorState } from 'prosemirror-state'
import { Decoration, DecorationSet, type EditorView } from 'prosemirror-view'
import SpellItems from './SpellItems.svelte'
import type { Speller } from './speller.svelte'
import { wordsIn } from './words'

const key = new PluginKey<DecorationSet>('spelling')
const REFRESH = 'spelling:refresh'

/** Each word the checker reads between two places, with where it starts and ends. */
function eachWord(state: EditorState, start: number, end: number, fn: (word: string, from: number, to: number) => void) {
	const code = state.schema.marks.code
	state.doc.nodesBetween(start, end, (node, pos, parent) => {
		if (node.type.spec.code || node.type.name === 'code_block') return false
		if (!node.isText || !node.text || parent?.type.spec.code) return
		if (code?.isInSet(node.marks) || node.marks.some((m) => m.type.name === 'link')) return
		for (const w of wordsIn(node.text)) fn(w.word, pos + w.from, pos + w.to)
	})
}

function underlines(state: EditorState, speller: Speller, composing: boolean): DecorationSet {
	if (!speller.on || composing) return DecorationSet.empty
	const out: Decoration[] = []
	const caret = state.selection.empty ? state.selection.from : null
	eachWord(state, 0, state.doc.content.size, (word, from, to) => {
		// The word being typed isn't marked until you've moved on.
		if (caret !== null && caret >= from && caret <= to) return
		if (speller.wrong(word)) out.push(Decoration.inline(from, to, { class: 'pw-misspelled', 'data-word': word }))
	})
	return DecorationSet.create(state.doc, out)
}

/** The misspelled word at a place in the text, and what the right-click menu has for it. */
function itemsAt(view: EditorView, pos: number, speller: Speller): ContextItems | null {
	if (!speller.on) return null
	let hit: { word: string; from: number; to: number } | null = null
	const { doc } = view.state
	eachWord(view.state, Math.max(0, pos - 1), Math.min(doc.content.size, pos + 1), (word, from, to) => {
		if (!hit && pos >= from && pos <= to && speller.wrong(word)) hit = { word, from, to }
	})
	if (!hit) return null
	const { word, from, to } = hit as { word: string; from: number; to: number }
	const suggestions = speller.suggest(word)
	return { from, to, component: SpellItems, props: { speller, view, word, from, to, suggestions }, ready: suggestions, replaces: ['add-to-dictionary'] }
}

/** A touch screen, where the keyboard checks spelling (see above). */
export const keyboardSpells = () => typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches

export function spelling(speller: Speller, touch = keyboardSpells()): Extension {
	// The system's spell check and the keyboard's autocorrect stay on (the page's defaults).
	if (touch) return { name: 'app-spelling', plugins: () => [] }
	let composing = false
	return {
		name: 'app-spelling',
		contextItems: (view, pos) => itemsAt(view, pos, speller),
		plugins: () => [
			new Plugin<DecorationSet>({
				key,
				state: {
					init: (_, state) => underlines(state, speller, false),
					apply: (tr, old, _, state) => (tr.docChanged || tr.selectionSet || tr.getMeta(REFRESH) ? underlines(state, speller, composing) : old),
				},
				view: (view) => {
					const stop = speller.listen(() => {
						if (!view.isDestroyed) view.dispatch(view.state.tr.setMeta(REFRESH, true).setMeta('addToHistory', false))
					})
					return { destroy: stop }
				},
				props: {
					decorations: (state) => key.getState(state),
					attributes: { spellcheck: 'false', autocorrect: 'off' },
					handleDOMEvents: {
						// Its spellings are looked up as the pointer comes to it, so the right-click menu opens with them in it.
						mouseover: (_view, e) => {
							const word = (e.target as Element | null)?.closest?.<HTMLElement>('.pw-misspelled')?.dataset.word
							if (word) void speller.suggest(word)
							return false
						},
						compositionstart: () => ((composing = true), false),
						compositionend: (view) => {
							composing = false
							view.dispatch(view.state.tr.setMeta(REFRESH, true).setMeta('addToHistory', false))
							return false
						},
					},
				},
			}),
		],
	}
}
