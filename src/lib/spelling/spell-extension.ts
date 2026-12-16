/**
 * Spell check in the editor: a red wavy underline under each word the dictionary doesn't know
 * (not in code, web addresses or the word being typed), and a right-click on one opens the
 * speller's menu (suggestions, Add to Dictionary, Ignore). The browser's own spell check is off
 * in the page, so there is only one.
 *
 * On a touch screen (`pointer: coarse`: a phone, a tablet) Writer's checker steps aside and the
 * page keeps the system's spell check and the keyboard's autocorrect. A phone keyboard corrects as
 * you type and underlines words itself, and a long press on a word opens the system's own menu
 * (the iPhone's callout), so Writer's menu couldn't be reached there anyway. Its dictionary isn't
 * loaded either, which saves a phone about 1 MB.
 */
import type { Extension } from '@parasolui/editor'
import { Plugin, PluginKey, type EditorState } from 'prosemirror-state'
import { Decoration, DecorationSet } from 'prosemirror-view'
import type { Speller } from './speller.svelte'
import { wordsIn } from './words'

const key = new PluginKey<DecorationSet>('spelling')
const REFRESH = 'spelling:refresh'

function underlines(state: EditorState, speller: Speller, composing: boolean): DecorationSet {
	if (!speller.on || composing) return DecorationSet.empty
	const out: Decoration[] = []
	const caret = state.selection.empty ? state.selection.from : null
	const code = state.schema.marks.code
	state.doc.descendants((node, pos, parent) => {
		if (node.type.spec.code || node.type.name === 'code_block') return false
		if (!node.isText || !node.text || parent?.type.spec.code) return
		if (code?.isInSet(node.marks) || node.marks.some((m) => m.type.name === 'link')) return
		for (const w of wordsIn(node.text)) {
			const from = pos + w.from
			const to = pos + w.to
			// The word being typed isn't marked until you've moved on.
			if (caret !== null && caret >= from && caret <= to) continue
			if (speller.wrong(w.word)) out.push(Decoration.inline(from, to, { class: 'pw-misspelled', 'data-word': w.word }))
		}
	})
	return DecorationSet.create(state.doc, out)
}

/** A touch screen, where the keyboard checks spelling (see above). */
export const keyboardSpells = () => typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches

export function spelling(speller: Speller, touch = keyboardSpells()): Extension {
	// The system's spell check and the keyboard's autocorrect stay on (the page's defaults).
	if (touch) return { name: 'app-spelling', plugins: () => [] }
	let composing = false
	return {
		name: 'app-spelling',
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
						compositionstart: () => ((composing = true), false),
						compositionend: (view) => {
							composing = false
							view.dispatch(view.state.tr.setMeta(REFRESH, true).setMeta('addToHistory', false))
							return false
						},
						contextmenu: (view, e) => {
							const at = view.posAtCoords({ left: e.clientX, top: e.clientY })
							if (!at) return false
							const hit = key.getState(view.state)?.find(at.pos, at.pos)[0]
							if (!hit) return false
							e.preventDefault()
							const word = view.state.doc.textBetween(hit.from, hit.to)
							speller.menu = { x: e.clientX, y: e.clientY, word, from: hit.from, to: hit.to, view }
							return true
						},
					},
				},
			}),
		],
	}
}
