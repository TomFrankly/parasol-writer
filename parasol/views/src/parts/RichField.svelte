<!--
  A text field's value typed with its marks: bold, italic, underline, strikethrough
  and paragraphs, in a small ProseMirror field. CellEditor draws it for a text field that isn't
  `plain`, in the table, a list, a card and a row's page alike; it hands back text like every other
  editor (core/rich `richText`), so whatever writes the editor's text keeps the marks.

  Why ProseMirror, and not a contenteditable of its own: marks across a selection, undo, paste from
  other apps and IME are what ProseMirror already gets right, and the views ship it already for a
  row's page (@parasolui/editor). This field reuses @parasolui/editor's mark specs (so a paste reads <b>, <i>,
  <u>, <s> and links the way the page does, links through its guard) in a schema of paragraphs
  only; it doesn't take the page editor (blocks, slash menu, media), which a value has no use for.

  Keys: ⌘B ⌘I ⌘U ⌘⇧X toggle the marks, ⌘K links the selection (or edits the link the caret is
  in), ⌘Z ⌘⇧Z undo and redo; Enter keeps it and moves down,
  Shift+Enter starts a paragraph where the value wraps (else moves up), Tab and Shift+Tab move
  across, Esc drops it. A press outside keeps it and goes on to what it landed on (design rule 89). A bar over
  a selection has the marks as buttons, and Link: a field in the bar to type or paste the address
  (one with no scheme gets https://), which goes through the link guard (webHref, rule 75) before
  it's kept; ↵ links it, an empty one unlinks, Esc goes back to the text.
-->
<script lang="ts">
	import { onDestroy, onMount, untrack } from 'svelte'
	import { Schema, type MarkType, type Node as PMNode } from 'prosemirror-model'
	import { EditorState, Selection, TextSelection, type Transaction } from 'prosemirror-state'
	import { EditorView } from 'prosemirror-view'
	import { keymap } from 'prosemirror-keymap'
	import { baseKeymap, toggleMark } from 'prosemirror-commands'
	import { history, redo, undo } from 'prosemirror-history'
	import { schema as pageSchema } from '@parasolui/editor/schema'
	import { Button } from '@parasolui/ui/button'
	import { Input } from '@parasolui/ui/input'
	import { ParasolIcon } from '@parasolui/ui/icon'
	import { shellTooltip } from '@parasolui/ui/desktop'
	import { clickAway } from '@parasolui/ui/pointer'
	import { cleanRich, richFromPlain, webHref, type RichParas, type RichRun, type RichMark } from '@parasolui/ui/value'
	import type { Value } from '../core/model'
	import { isRich, plainText, richText } from '../core/rich'
	import type { IconName } from '@parasolui/ui/icon'
	import { fixedAt } from './fixed-place'
	import { keepEditorKey } from './edit-keys'
	import { onLeave } from './leave'

	type Move = 'down' | 'up' | 'right' | 'left' | null

	let {
		value,
		seed = null,
		label,
		wrap = false,
		oncommit,
		oncancel,
		onlive,
	}: {
		value: Value
		/** Typed over what's there (a key pressed on a cell): the field starts with this alone. */
		seed?: string | null
		label: string
		/** Shift+Enter starts a paragraph (a wrapping value); without it, Shift+Enter keeps it and moves up. */
		wrap?: boolean
		oncommit: (text: string, move: Move) => void
		oncancel: () => void
		onlive?: (text: string) => void
	} = $props()

	// The page's marks, under this field's names.
	const pageMark = (name: string) => pageSchema.spec.marks.get(name)!
	const schema = new Schema({
		nodes: {
			doc: { content: 'paragraph+' },
			paragraph: { content: 'text*', toDOM: () => ['p', 0], parseDOM: [{ tag: 'p' }, { tag: 'div' }, { tag: 'li' }, { tag: 'h1' }, { tag: 'h2' }, { tag: 'h3' }] },
			text: {},
		},
		marks: { bold: pageMark('strong'), italic: pageMark('em'), underline: pageMark('underline'), strike: pageMark('strikethrough'), link: pageMark('link') },
	})
	const MARKS: RichMark[] = ['bold', 'italic', 'underline', 'strike']

	function toDoc(paras: RichParas): PMNode {
		const list = paras.length ? paras : [[]]
		return schema.node(
			'doc',
			null,
			list.map((p) =>
				schema.node(
					'paragraph',
					null,
					p.filter((r) => r.text).map((r) => schema.text(r.text, [...MARKS.filter((m) => r[m]).map((m) => schema.marks[m].create()), ...(r.link ? [schema.marks.link.create({ href: r.link })] : [])])),
				),
			),
		)
	}
	function fromDoc(doc: PMNode): RichParas {
		const out: RichRun[][] = []
		doc.forEach((p) => {
			const runs: RichRun[] = []
			p.forEach((n) => {
				const r: RichRun = { text: n.text ?? '' }
				for (const m of n.marks) {
					if (m.type.name === 'link') r.link = String(m.attrs.href ?? '')
					else r[m.type.name as RichMark] = true
				}
				runs.push(r)
			})
			out.push(runs)
		})
		// Links through the guard again (cleanRich): a paste's links were checked by the page's guard, this is the views' own.
		return cleanRich(out)
	}
	const start = (): RichParas => (seed !== null ? richFromPlain(seed) : isRich(value) ? cleanRich(value.rich) : richFromPlain(plainText(value)))

	let host = $state<HTMLDivElement>()
	let box = $state<HTMLDivElement>()
	let view: EditorView | undefined
	let done = false
	let typed = false
	let bar = $state<{ x: number; y: number; below: boolean } | null>(null)
	let active = $state<Record<RichMark, boolean>>({ bold: false, italic: false, underline: false, strike: false })
	let linked = $state(false)
	/** The link being typed in the bar: the text it goes on, and the address so far. */
	let linking = $state<{ from: number; to: number; href: string } | null>(null)
	let linkBad = $state(false)
	/** Whether the focus is anywhere in the field: its text, or the bar's link field. */
	const inside = () => !!view?.hasFocus() || !!box?.contains(document.activeElement)

	const text = () => (view ? richText(fromDoc(view.state.doc)) : '')
	function commit(move: Move) {
		if (done) return
		done = true
		oncommit(text(), move)
	}
	function cancel() {
		if (done) return
		done = true
		oncancel()
	}

	function markOn(state: EditorState, type: MarkType) {
		const sel = state.selection
		if (sel.empty) return !!type.isInSet(state.storedMarks || sel.$from.marks())
		return state.doc.rangeHasMark(sel.from, sel.to, type)
	}
	/** Where the bar sits over the text from `from` to `to`. */
	function place(from: number, to: number) {
		if (!view) return null
		const a = view.coordsAtPos(from)
		const b = view.coordsAtPos(to)
		const top = Math.min(a.top, b.top)
		// Fixed to the window, so a scroller around the cell never cuts it off; below the text when there's no room above.
		const below = top < 48
		return { x: (a.left + b.right) / 2, y: below ? Math.max(a.bottom, b.bottom) : top, below }
	}
	function sync(state: EditorState): void {
		for (const m of MARKS) active[m] = markOn(state, schema.marks[m])
		linked = markOn(state, schema.marks.link)
		const sel = state.selection
		if (!view || sel.empty || !view.hasFocus()) {
			if (!linking) bar = null
			return
		}
		linking = null
		bar = place(sel.from, sel.to)
	}

	/** The text a link goes on: the selection, or with none the link the caret is in. Its address, if it has one. */
	function linkRange(state: EditorState): { from: number; to: number; href: string } | null {
		const type = schema.marks.link
		const sel = state.selection
		if (!sel.empty) {
			let href = ''
			state.doc.nodesBetween(sel.from, sel.to, (n) => {
				const m = type.isInSet(n.marks)
				if (m && !href) href = String(m.attrs.href ?? '')
			})
			return { from: sel.from, to: sel.to, href }
		}
		const caret = sel.$from
		const mark = type.isInSet(caret.marks())
		if (!mark) return null
		// The run of text around the caret with this same link.
		const para = caret.parent
		const start = caret.start()
		const off = caret.parentOffset
		let from = -1
		let to = -1
		let pos = 0
		para.forEach((n) => {
			const a = pos
			pos += n.nodeSize
			if (to >= 0) return
			if (n.marks.some((m) => m.type === type && m.attrs.href === mark.attrs.href)) {
				if (from < 0) from = a
			} else if (from >= 0 && a >= off) to = a
			else from = -1
		})
		if (from < 0) return null
		if (to < 0) to = pos
		return { from: start + from, to: start + to, href: String(mark.attrs.href ?? '') }
	}
	/** The caret as the page has it: an arrow key's move reaches ProseMirror a moment later (selectionchange), so a quick ⌘K reads it here. */
	function readCaret() {
		const dom = getSelection()
		if (!view || !dom?.anchorNode || !dom.focusNode || !view.dom.contains(dom.anchorNode) || !view.dom.contains(dom.focusNode)) return
		try {
			const anchor = view.posAtDOM(dom.anchorNode, dom.anchorOffset)
			const head = view.posAtDOM(dom.focusNode, dom.focusOffset)
			const sel = view.state.selection
			if (anchor !== sel.anchor || head !== sel.head) view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, anchor, head)))
		} catch {
			// A position ProseMirror can't place: it keeps the selection it has.
		}
	}
	function startLink(): boolean {
		if (!view) return false
		readCaret()
		const r = linkRange(view.state)
		if (!r) return false
		linkBad = false
		linking = r
		bar = place(r.from, r.to)
		return true
	}
	/** The typed address through the guard: one with no scheme gets https://; null when the guard won't have it. */
	function guarded(raw: string): string | null {
		const t = raw.trim()
		return webHref(/^[a-z][a-z0-9+.-]*:/i.test(t) ? t : `https://${t}`)
	}
	function applyLink() {
		if (!view || !linking) return
		const { from, to } = linking
		const raw = linking.href.trim()
		const href = raw ? guarded(raw) : null
		if (raw && !href) {
			linkBad = true
			return
		}
		const type = schema.marks.link
		const tr = view.state.tr.removeMark(from, to, type)
		if (href) tr.addMark(from, to, type.create({ href }))
		tr.setSelection(TextSelection.create(tr.doc, to))
		linking = null
		bar = null
		view.dispatch(tr)
		view.focus()
	}
	function endLink() {
		linking = null
		bar = null
		view?.focus()
	}
	function linkKey(e: KeyboardEvent) {
		if (e.key === 'Enter') {
			e.preventDefault()
			applyLink()
		} else if (e.key === 'Escape') {
			e.preventDefault()
			endLink()
		}
	}
	function linkBlur() {
		// After this turn: back in the text (a press on it), the link field just closes; anywhere else ends the edit.
		queueMicrotask(() => {
			if (!linking || box?.contains(document.activeElement)) return
			linking = null
			bar = null
			if (!inside()) commit(null)
		})
	}
	/** Focuses the link field when it opens, with what's there selected to type over. */
	const focusField = (el: HTMLInputElement) => {
		el.focus()
		el.select()
	}
	function toggle(m: RichMark) {
		if (!view) return
		toggleMark(schema.marks[m])(view.state, view.dispatch)
		view.focus()
	}

	onMount(() => {
		if (!host) return
		const move = (m: Move) => () => (commit(m), true)
		const state = EditorState.create({
			doc: toDoc(untrack(start)),
			plugins: [
				history(),
				keymap({
					'Mod-z': undo,
					'Mod-Shift-z': redo,
					'Mod-y': redo,
					'Mod-b': toggleMark(schema.marks.bold),
					'Mod-i': toggleMark(schema.marks.italic),
					'Mod-u': toggleMark(schema.marks.underline),
					'Mod-Shift-x': toggleMark(schema.marks.strike),
					// ⌘K is the field's link key, so it never goes on to the app's ⌘K (keepEditorKey), even with no text to link.
					'Mod-k': () => (startLink(), true),
					Enter: move('down'),
					'Shift-Enter': wrap ? baseKeymap.Enter : move('up'),
					Tab: move('right'),
					'Shift-Tab': move('left'),
					Escape: () => (cancel(), true),
				}),
				keymap(baseKeymap),
			],
		})
		view = new EditorView(host, {
			state,
			attributes: { class: 'dv-rich-doc', role: 'textbox', 'aria-multiline': String(wrap), 'aria-label': label, 'data-testid': 'rich-field' },
			dispatchTransaction(tr: Transaction) {
				if (!view) return
				const next = view.state.apply(tr)
				view.updateState(next)
				if (tr.docChanged) typed = true
				if (tr.docChanged && !done) onlive?.(text())
				sync(next)
			},
			handleDOMEvents: {
				blur: (_, e) => {
					// After this turn: focus that went to the bar (it never takes it) or stayed in the field isn't a leave.
					if (box) onLeave(e, box, () => queueMicrotask(() => view && !inside() && commit(null)), () => view?.focus())
					return false
				},
			},
		})
		// The caret after what's there, ready to add to it, as the plain field does.
		view.dispatch(view.state.tr.setSelection(Selection.atEnd(view.state.doc) as TextSelection))
		view.focus()
	})
	onDestroy(() => {
		// Taken off the page while it's typed in: what was typed is kept, as a click away keeps it.
		if (view && (typed || seed !== null)) commit(null)
		const v = view
		view = undefined
		v?.destroy()
	})

	const BUTTONS: [RichMark, IconName, string, string][] = [
		['bold', 'lucide:bold', 'Bold', '⌘B'],
		['italic', 'lucide:italic', 'Italic', '⌘I'],
		['underline', 'lucide:underline', 'Underline', '⌘U'],
		['strike', 'lucide:strikethrough', 'Strikethrough', '⌘⇧X'],
	]
</script>

<!-- Typed in place, its keys are its own: Enter that ends the edit mustn't also reach the view around it. A ⌘ key its keymap
     didn't take (its ⌘K makes a link) goes on to the app (keepEditorKey). -->
<!-- svelte-ignore a11y_no_static_element_interactions -->
<div bind:this={box} class="dv-rich parasol-field-focus" class:wrap onkeydown={keepEditorKey} {@attach clickAway(() => commit(null), { through: true })}>
	<div bind:this={host} class="dv-rich-host"></div>
	{#if bar}
		<div class="dv-rich-bar" class:below={bar.below} {@attach fixedAt(() => ({ left: bar!.x, top: bar!.y }))} role="toolbar" aria-label="Text formatting" data-testid="format-bar">
			{#if linking}
				<!-- field-ok: the link field in the floating format bar, the bar's control height (rule 101). -->
				<Input
					type="url"
					class="dv-rich-link h-7"
					placeholder="Paste or type a link"
					aria-label="Link address"
					aria-invalid={linkBad}
					bind:value={linking.href}
					oninput={() => (linkBad = false)}
					onkeydown={linkKey}
					onblur={linkBlur}
					data-testid="rich-link-input"
					{@attach focusField}
				/>
				<Button variant="ghost" size="icon-sm" aria-label="Link" onmousedown={(e: MouseEvent) => (e.preventDefault(), applyLink())} data-testid="rich-link-apply" {@attach shellTooltip({ text: 'Link', keys: '↵' })}><ParasolIcon name="lucide:check" /></Button>
			{:else}
				{#each BUTTONS as [m, icon, name, keys] (m)}
					<Button variant="ghost" size="icon-sm" aria-label={name} aria-pressed={active[m]} class={active[m] ? 'bg-accent' : ''} onmousedown={(e: MouseEvent) => (e.preventDefault(), toggle(m))} {@attach shellTooltip({ text: name, keys })}><ParasolIcon name={icon} /></Button>
				{/each}
				<Button variant="ghost" size="icon-sm" aria-label="Link" aria-pressed={linked} class={linked ? 'bg-accent' : ''} onmousedown={(e: MouseEvent) => (e.preventDefault(), startLink())} data-testid="rich-link" {@attach shellTooltip({ text: 'Link', keys: '⌘K' })}><ParasolIcon name="lucide:link" /></Button>
			{/if}
		</div>
	{/if}
</div>

<style>
	/* Over the value, as the plain field is (CellEditor's .dv-edit), growing down as it wraps. */
	.dv-rich {
		position: absolute;
		top: 0;
		left: 0;
		right: 0;
		min-height: 100%;
		min-width: max(100%, calc(var(--parasol-space-12) * 5));
		border-radius: var(--parasol-radius-6);
		background: var(--background);
		color: var(--foreground);
		font: inherit;
		z-index: 3;
	}
	/* In a table's wrapped cell the field takes the value's place in the row, as the plain
	   field does (Table.svelte), so the row keeps the height of what's typed and nothing moves. */
	:global(.dv-cell.wrap.editing:has(> .dv-rich) > .dv-val) {
		display: none;
	}
	:global(.dv-cell.wrap.editing) > .dv-rich {
		position: relative;
		flex: 1;
		align-self: stretch;
		min-width: 0;
		min-height: 0;
		margin-inline: calc(-1 * var(--parasol-space-2));
	}
	/* Lifted out of the cell as a small card, as the plain field is (CellEditor's .dv-edit). */
	.dv-rich:focus-within {
		outline: 1px solid var(--border);
		outline-offset: -1px;
		box-shadow: var(--parasol-elevation-popover);
	}
	/* focus-ok: the field's frame shows its focus (.dv-rich:focus-within, the lifted card), as the plain field's does. */
	.dv-rich-host :global(.dv-rich-doc) {
		padding: var(--parasol-edit-pad-y, var(--parasol-space-1-5)) var(--parasol-space-2);
		white-space: pre-wrap;
		overflow-wrap: anywhere;
		outline: none;
	}
	.dv-rich-host :global(p) {
		margin: 0;
	}
	.dv-rich-host :global(strong) {
		font-weight: 600;
	}
	.dv-rich-host :global(a) {
		color: inherit;
		text-decoration-line: underline;
		text-decoration-color: color-mix(in oklab, currentColor 35%, transparent);
	}
	.dv-rich-bar {
		position: fixed;
		z-index: 60;
		display: flex;
		gap: var(--parasol-space-0-5);
		padding: var(--parasol-space-0-5);
		translate: -50% calc(-100% - var(--parasol-space-1-5));
		border: 1px solid var(--border);
		border-radius: var(--parasol-radius-8);
		background: var(--popover);
		color: var(--popover-foreground);
		box-shadow: var(--parasol-elevation-popover);
	}
	.dv-rich-bar :global(.dv-rich-link) {
		width: calc(var(--parasol-space-12) * 4);
		font-size: var(--parasol-type-label);
	}
	.dv-rich-bar.below {
		translate: -50% var(--parasol-space-1-5);
	}
</style>
