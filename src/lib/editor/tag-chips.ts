/**
 * `#tags` in the page drawn as tags: a tinted pill in the tag's color (from its icon), the same
 * tag the Info tab and the note's header list. Only the look changes: the text stays `#tag`, typed
 * and edited as text, and the note's file keeps it as written. Not in code or links.
 */
import type { Extension } from '@parasolui/editor'
import type { Hue } from '@parasolui/tokens/hues'
import { Plugin, PluginKey, type EditorState } from 'prosemirror-state'
import { Decoration, DecorationSet } from 'prosemirror-view'
import { tagSpans } from '../workspace/tags'

const key = new PluginKey<DecorationSet>('tag-chips')
const REFRESH = 'tag-chips:refresh'

function chips(state: EditorState, hueOf: (tag: string) => Hue | undefined): DecorationSet {
	const out: Decoration[] = []
	state.doc.descendants((node, pos) => {
		if (node.type.spec.code) return false
		if (!node.isTextblock) return
		// The block's text, a character per position: code, links and anything not text blanked.
		let text = ''
		node.forEach((child) => {
			const plain = child.isText && !child.marks.some((m) => m.type.spec.code || m.type.name === 'code' || m.type.name === 'link')
			text += plain ? child.text! : ' '.repeat(child.nodeSize)
		})
		for (const s of tagSpans(text)) {
			const hue = hueOf(s.tag.toLowerCase()) ?? 'gray'
			out.push(Decoration.inline(pos + 1 + s.from, pos + 1 + s.to, { class: 'pw-tag', 'data-tag': s.tag, style: `--tag-text: var(--parasol-hue-${hue}-text); --tag-tint: var(--parasol-hue-${hue}-tint)` }))
		}
		return false
	})
	return DecorationSet.create(state.doc, out)
}

/** Tag pills in the page. `listen` calls back when tags' colors change, so the page redraws them. */
export function tagChips(hueOf: (tag: string) => Hue | undefined, listen?: (redraw: () => void) => () => void): Extension {
	return {
		name: 'app-tag-chips',
		plugins: () => [
			new Plugin<DecorationSet>({
				key,
				state: {
					init: (_, state) => chips(state, hueOf),
					apply: (tr, old, _, state) => (tr.docChanged || tr.getMeta(REFRESH) ? chips(state, hueOf) : old),
				},
				view: (view) => {
					const stop = listen?.(() => {
						if (!view.isDestroyed) view.dispatch(view.state.tr.setMeta(REFRESH, true).setMeta('addToHistory', false))
					})
					return { destroy: () => stop?.() }
				},
				props: { decorations: (state) => key.getState(state) },
			}),
		],
	}
}
