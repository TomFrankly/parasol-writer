<!--
  A plain text box for a list, one item on each line: a small ProseMirror editor with only lines of
  text (no marks, no blocks), so a pasted list keeps its lines and Undo works as in the page.
  `value` is the lines as they are; `onsubmit` is Mod+Enter.
-->
<script lang="ts">
	import { Schema } from 'prosemirror-model'
	import { EditorState, Plugin } from 'prosemirror-state'
	import { EditorView, Decoration, DecorationSet } from 'prosemirror-view'
	import { history, undo, redo } from 'prosemirror-history'
	import { keymap } from 'prosemirror-keymap'
	import { baseKeymap } from 'prosemirror-commands'
	import { onMount } from 'svelte'

	let {
		value = $bindable(''),
		label,
		placeholder = '',
		onsubmit,
		'data-testid': testid,
	}: {
		/** The text, its lines joined by newlines. */
		value?: string
		/** The box's accessible name. */
		label: string
		/** Shown while the box is empty. */
		placeholder?: string
		/** Mod+Enter. */
		onsubmit?: () => void
		'data-testid'?: string
	} = $props()

	const schema = new Schema({
		nodes: {
			doc: { content: 'line+' },
			line: { content: 'text*', parseDOM: [{ tag: 'p' }, { tag: 'div' }, { tag: 'li' }], toDOM: () => ['p', 0] },
			text: {},
		},
	})
	const docOf = (text: string) => schema.node('doc', null, (text ? text.split('\n') : ['']).map((l) => schema.node('line', null, l ? [schema.text(l)] : [])))
	const textOf = (state: EditorState) => {
		const lines: string[] = []
		state.doc.forEach((n) => lines.push(n.textContent))
		return lines.join('\n')
	}
	const empty = new Plugin({
		props: {
			decorations: (state) => (state.doc.childCount === 1 && !state.doc.firstChild!.content.size && placeholder ? DecorationSet.create(state.doc, [Decoration.node(0, state.doc.firstChild!.nodeSize, { class: 'pw-wordlist-empty', 'data-placeholder': placeholder })]) : null),
		},
	})

	let box: HTMLDivElement
	let view: EditorView | undefined
	onMount(() => {
		view = new EditorView(box, {
			state: EditorState.create({
				doc: docOf(value),
				plugins: [history(), keymap({ 'Mod-z': undo, 'Shift-Mod-z': redo, 'Mod-y': redo, 'Mod-Enter': () => (onsubmit?.(), true) }), keymap(baseKeymap), empty],
			}),
			attributes: { role: 'textbox', 'aria-multiline': 'true', 'aria-label': label, class: 'pw-wordlist-text border-input hover:border-input-hover focus-visible:border-input-focus focus-visible:ring-input-ring outline-none focus-visible:ring-(length:--parasol-focus-ring-field-width) rounded-lg border bg-(--color-parasol-field-bg) transition-colors', ...(testid ? { 'data-testid': testid } : {}) },
			// Pasted text: its lines, as lines (a single pasted line break would otherwise be lost).
			clipboardTextParser: (text) => docOf(text.replace(/\r\n?/g, '\n')).slice(0),
			dispatchTransaction(tr) {
				const next = view!.state.apply(tr)
				view!.updateState(next)
				if (tr.docChanged) value = textOf(next)
			},
		})
		view.focus()
		return () => view?.destroy()
	})
</script>

<div class="pw-wordlist" bind:this={box}></div>

<style>
	/* The box is the editable itself, drawn as the kit's Textarea (its border, fill and focus ring). */
	.pw-wordlist :global(.pw-wordlist-text) {
		height: calc(var(--parasol-space-12) * 5);
		overflow-y: auto;
		padding: var(--parasol-space-2) var(--parasol-space-2-5);
		font-size: var(--parasol-type-body);
		white-space: pre-wrap;
	}
	.pw-wordlist :global(.pw-wordlist-text p) {
		margin: 0;
	}
	.pw-wordlist :global(.pw-wordlist-empty::before) {
		content: attr(data-placeholder);
		float: left;
		height: 0;
		color: var(--subtle-foreground);
		pointer-events: none;
	}
</style>
