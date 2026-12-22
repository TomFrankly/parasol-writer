<script lang="ts">
	import { shellTooltip } from './host'
	import type { FormulaRefStatus, FormulaVariableOption } from './types'
	import type { FormulaDocument, FormulaError, FormulaRef, FormulaRegistry } from '../types'
	import { onDestroy, onMount } from 'svelte'
	import { EditorState, Plugin, TextSelection } from 'prosemirror-state'
	import { EditorView } from 'prosemirror-view'
	import { baseKeymap } from 'prosemirror-commands'
	import { history, redo, undo } from 'prosemirror-history'
	import { keymap } from 'prosemirror-keymap'
	import { announce } from '@parasolui/ui/a11y'
	import { formulaHighlightPlugin } from './formulaHighlight'
	import {
		backspaceIndent,
		breakPair,
		closesPair,
		dedentCloser,
		indentEdit,
		newlineEdit,
		pairEdit,
	} from './indent'
	import { applySourceEdit } from './sourceEdit'
	import { formulaFromPastedText } from './pastedFormula'
	import { paintOptionChip, refSourceLabel } from './optionChip'
	import { OPTION_REF_PLUGIN } from './kit/option-ref'
	import {
		docFromFormula,
		formulaDocumentFromDoc,
		mapFormulaDoc,
		sourceIndexFromPm,
	} from './formulaSerialize'

	function boundaryAt(el: HTMLElement, clientX: number, pos: number, size: number) {
		const rect = el.getBoundingClientRect()
		return clientX < rect.left + rect.width / 2 ? pos : pos + size
	}

	function headForChipDrag(
		view: EditorView,
		el: HTMLElement,
		event: MouseEvent,
		pos: number,
		size: number,
		startX: number,
	) {
		const rect = el.getBoundingClientRect()
		const end = pos + size
		const overY = event.clientY >= rect.top - 4 && event.clientY <= rect.bottom + 4
		const coords = view.posAtCoords({ left: event.clientX, top: event.clientY })
		const raw = coords ? coords.pos : pos
		if (!overY) return raw
		if (event.clientX > rect.right) return Math.max(raw, end)
		if (event.clientX < rect.left) return Math.min(raw, pos)
		return event.clientX >= startX ? end : pos
	}

	function selectBetween(view: EditorView, anchor: number, head: number) {
		const sel = TextSelection.create(view.state.doc, anchor, head)
		if (!view.state.selection.eq(sel)) view.dispatch(view.state.tr.setSelection(sel))
		const base = view.domAtPos(anchor)
		const focus = view.domAtPos(head)
		const domSel = view.dom.ownerDocument.getSelection()
		if (!domSel) return
		domSel.setBaseAndExtent(base.node, base.offset, focus.node, focus.offset)
	}

	// A drag that starts after a chip leaves the chip out of the browser's
	// selection. Once the pointer crosses back over that chip, include it.
	function headAcrossChips(view: EditorView, event: MouseEvent, anchor: number) {
		const coords = view.posAtCoords({ left: event.clientX, top: event.clientY })
		const pointer = coords ? coords.pos : view.state.selection.head
		let head = view.state.selection.head
		let pulled = false
		view.state.doc.descendants((node, pos) => {
			if (node.type.name !== 'formulaRef') return
			const dom = view.nodeDOM(pos)
			if (!(dom instanceof HTMLElement)) return
			const rect = dom.getBoundingClientRect()
			if (event.clientY < rect.top - 8 || event.clientY > rect.bottom + 8) return
			const end = pos + node.nodeSize
			if (anchor >= end && event.clientX < rect.right) {
				const next = Math.min(head, pointer, pos)
				if (next !== head) pulled = true
				head = next
			}
			if (anchor <= pos && event.clientX > rect.left) {
				const next = Math.max(head, pointer, end)
				if (next !== head) pulled = true
				head = next
			}
		})
		return pulled ? head : null
	}

	function paintChipSelection(view: EditorView) {
		const { selection } = view.state
		view.dom.querySelectorAll('.data-inline-mention.is-selected').forEach((el) => {
			el.classList.remove('is-selected')
		})
		if (selection.empty) return
		let text = false
		view.state.doc.nodesBetween(selection.from, selection.to, (node) => {
			if (node.isText && node.text) text = true
		})
		if (text) return
		view.state.doc.nodesBetween(selection.from, selection.to, (node, pos) => {
			if (node.type.name !== 'formulaRef') return
			if (pos < selection.from || pos + node.nodeSize > selection.to) return
			const dom = view.nodeDOM(pos)
			if (dom instanceof HTMLElement) dom.classList.add('is-selected')
		})
	}

	type Props = {
		value: FormulaDocument
		onChange: (value: FormulaDocument, caret: number) => void
		onKeyDown?: (event: KeyboardEvent) => boolean
		/** Pixels the field may grow past its starting height. The sheet raises this as lines are added. */
		extraHeight?: number
		/** Content height of the field, and the height it starts at, so the sheet can grow with it. */
		onEditorBox?: (contentHeight: number, minHeight: number) => void
		/** Type and runtime errors for the current source. The sheet passes the same run as the preview. */
		formulaErrors?: (source: string) => FormulaError[]
		/** The functions the formula can call, for colouring and errors. */
		registry?: FormulaRegistry
		/** Ids of data items on this page. A chip whose item is absent is a warning. */
		pageIds?: ReadonlySet<string>
		/** Page data a pasted `{Name}` or `prop("Name")` turns into a chip. */
		variables?: readonly FormulaVariableOption[]
		/** Tab / Shift+Tab move focus instead of indenting (Ctrl+M toggles it). Bindable for a hint. */
		tabMoves?: boolean
		/** Extra ARIA on the field: the reference list's controls and highlighted row (FormulaEditor). */
		ariaAttrs?: Record<string, string | undefined>
	}

	let {
		value,
		onChange,
		onKeyDown,
		extraHeight = 0,
		onEditorBox,
		formulaErrors,
		registry,
		pageIds,
		variables = [],
		tabMoves = $bindable(false),
		ariaAttrs = {},
	}: Props = $props()
	let host: HTMLDivElement | null = $state(null)
	let view: EditorView | null = null
	let boxObserver: ResizeObserver | null = null
	let textDrag: { x: number; y: number; anchor: number } | null = null
	let textDragFrame = 0

	function reportBox() {
		if (!host || !onEditorBox) return
		const pm = host.querySelector('.ProseMirror') as HTMLElement | null
		if (!pm) return
		const box = getComputedStyle(host)
		const min = parseFloat(box.minHeight)
		const chrome =
			parseFloat(box.paddingTop) +
			parseFloat(box.paddingBottom) +
			parseFloat(box.borderTopWidth) +
			parseFloat(box.borderBottomWidth)
		if (!Number.isFinite(min) || min <= 0) return
		// min-height is the border box. The document height is the editor plus that chrome.
		onEditorBox(pm.scrollHeight + chrome, min)
	}

	function emit() {
		if (!view) return
		const doc = formulaDocumentFromDoc(view.state.doc)
		const mapped = mapFormulaDoc(view.state.doc)
		const caret = sourceIndexFromPm(mapped, view.state.selection.from)
		onChange(doc, caret)
		queueMicrotask(reportBox)
	}

	function sourceRange(): { source: string; from: number; to: number } | null {
		if (!view) return null
		const mapped = mapFormulaDoc(view.state.doc)
		return {
			source: mapped.source,
			from: sourceIndexFromPm(mapped, view.state.selection.from),
			to: sourceIndexFromPm(mapped, view.state.selection.to),
		}
	}

	function dispatchEdit(
		edit: {
			start: number
			end: number
			text: string
			cursor: number
			cursorEnd: number
		},
		extraRefs: Record<string, FormulaRef> = {},
	) {
		if (!view) return
		const tr = applySourceEdit(view.state, edit, extraRefs, pageIds)
		view.dispatch(tr.scrollIntoView())
		view.focus()
	}

	export function replaceSource(
		start: number,
		end: number,
		text: string,
		cursor: number,
		extraRefs: Record<string, FormulaRef> = {},
		cursorEnd = cursor,
	) {
		dispatchEdit(
			{ start, end, text, cursor, cursorEnd },
			extraRefs,
		)
	}

	function applyBackspace(): boolean {
		const range = sourceRange()
		if (!range || range.from !== range.to) return false
		const pair = breakPair(range.source, range.from)
		if (pair) {
			dispatchEdit(pair)
			return true
		}
		const indent = backspaceIndent(range.source, range.from)
		if (indent) {
			dispatchEdit(indent)
			return true
		}
		return false
	}

	function applyNewline() {
		const range = sourceRange()
		if (!range) return
		dispatchEdit(newlineEdit(range.source, range.from, range.to))
	}

	function applyIndent(dir: 1 | -1) {
		const range = sourceRange()
		if (!range) return
		dispatchEdit(indentEdit(range.source, range.from, range.to, dir))
	}

	/** Shift+Tab with no indentation to remove anywhere in the selected lines: nothing to outdent. */
	function nothingToOutdent(): boolean {
		const range = sourceRange()
		if (!range) return true
		const edit = indentEdit(range.source, range.from, range.to, -1)
		return edit.text === range.source.slice(edit.start, edit.end)
	}

	const TAB_DESCRIPTION = 'Tab indents. Press Control M to make Tab move focus instead.'
	const TAB_MOVES_DESCRIPTION = 'Tab moves focus out of the formula. Press Control M to make Tab indent again.'

	/**
	 * Ctrl+M (VS Code's tab-focus mode): while on, Tab and Shift+Tab leave the field like in any
	 * other control, so the keyboard is never trapped here (WCAG 2.1.2). Announced both ways.
	 */
	export function toggleTabMoves(on = !tabMoves) {
		tabMoves = on
		view?.setProps({ attributes: editorAttributes() })
		announce(
			on ? 'Tab now moves focus out of the formula. Press Control M to indent with Tab again.'
			: 'Tab now indents. Press Control M to move focus with Tab.',
		)
	}

	function editorAttributes() {
		return {
			role: 'textbox',
			'aria-multiline': 'true',
			'aria-label': 'Formula',
			'aria-description': tabMoves ? TAB_MOVES_DESCRIPTION : TAB_DESCRIPTION,
			...Object.fromEntries(Object.entries(ariaAttrs).filter(([, value]) => value !== undefined)),
		}
	}

	$effect(() => {
		void tabMoves
		void ariaAttrs['aria-activedescendant']
		void ariaAttrs['aria-controls']
		view?.setProps({ attributes: editorAttributes() })
	})

	function applyTyped(text: string): boolean {
		const range = sourceRange()
		if (!range || text.length !== 1) return false
		const { source, from, to } = range
		if (from === to && closesPair(source, from, text)) {
			dispatchEdit({
				start: from,
				end: from,
				text: '',
				cursor: from + 1,
				cursorEnd: from + 1,
			})
			return true
		}
		if ((text === ')' || text === ']') && from === to) {
			const dedent = dedentCloser(source, from, text)
			if (dedent) {
				dispatchEdit(dedent)
				return true
			}
		}
		if (text === '(' || text === '[' || text === '"') {
			const pair = pairEdit(source, from, to, text)
			if (pair) {
				dispatchEdit(pair)
				return true
			}
		}
		return false
	}

	function selectionClip(): {
		source: string
		display: string
		refs: Record<string, FormulaRef>
	} | null {
		const range = sourceRange()
		if (!range || range.from === range.to || !view) return null
		const mapped = mapFormulaDoc(view.state.doc)
		const source = range.source.slice(range.from, range.to)
		const refs: Record<string, FormulaRef> = {}
		const display = source.replace(/\{\{ref:([^}]+)\}\}/g, (_match, key: string) => {
			const ref = mapped.refs[key]
			if (ref) refs[key] = ref
			return ref?.name || 'Missing'
		})
		return { source, display, refs }
	}

	function writeClipboard(event: ClipboardEvent): boolean {
		const clip = selectionClip()
		if (!clip || !event.clipboardData) return false
		event.clipboardData.setData('text/plain', clip.display)
		event.clipboardData.setData(
			'application/x-parasol-formula',
			JSON.stringify({ source: clip.source, refs: clip.refs }),
		)
		event.preventDefault()
		return true
	}

	function applyPaste(event: ClipboardEvent): boolean {
		const range = sourceRange()
		if (!range || !event.clipboardData) return false
		const raw =
			event.clipboardData.getData('application/x-parasol-formula') ||
			event.clipboardData.getData('web application/x-parasol-formula')
		let text = ''
		let refs: Record<string, FormulaRef> = {}
		if (raw) {
			try {
				const parsed = JSON.parse(raw) as {
					source?: string
					refs?: Record<string, FormulaRef>
				}
				text = parsed.source || ''
				refs = parsed.refs || {}
			} catch {
				text = ''
			}
		}
		if (!text) {
			text = event.clipboardData.getData('text/plain')
			const pasted = text ? formulaFromPastedText(text, variables) : null
			if (pasted) {
				text = pasted.source
				refs = pasted.refs
			}
		}
		if (!text) return false
		event.preventDefault()
		dispatchEdit(
			{
				start: range.from,
				end: range.to,
				text,
				cursor: range.from + text.length,
				cursorEnd: range.from + text.length,
			},
			refs,
		)
		return true
	}

	export function focus() {
		view?.focus()
	}

	/** Undoes the last change, as ⌘Z in the field does (Write with AI's Undo button). */
	export function undoLast(): boolean {
		return view ? undo(view.state, view.dispatch) : false
	}

	/**
	 * Whether ↑ (-1) or ↓ (1) would move the caret to another line of a multi-line formula: not on
	 * the first (or last) line, and not on the first (or last) wrapped row of its line. The
	 * reference list takes ↑ ↓ only when the caret has nowhere to go (CE-10).
	 */
	export function caretCanMoveLine(dir: 1 | -1): boolean {
		if (!view) return false
		const { state } = view
		const index = state.selection.$head.index(0)
		const lineEdge = dir > 0 ? index >= state.doc.childCount - 1 : index <= 0
		if (!lineEdge) return true
		return !view.endOfTextblock(dir > 0 ? 'down' : 'up')
	}

	/** Move the selection head one line, keeping the anchor so Shift+arrows select. */
	export function extendLine(dir: 1 | -1) {
		if (!view) return
		const { state } = view
		const { selection } = state
		const headPos = selection.$head
		if (headPos.depth < 1) return
		const nextIndex = headPos.index(0) + dir
		if (nextIndex < 0 || nextIndex >= state.doc.childCount) return
		let pos = 0
		for (let i = 0; i < nextIndex; i++) pos += state.doc.child(i).nodeSize
		const next = state.doc.child(nextIndex)
		const inside = Math.min(headPos.parentOffset, next.content.size)
		const head = pos + 1 + inside
		const tr = state.tr.setSelection(
			TextSelection.create(state.doc, selection.anchor, head),
		)
		view.dispatch(tr.scrollIntoView())
	}

	/**
	 * Mark chips by whether the page they point at can be reached. Keys are chip
	 * keys; chips not listed lose their mark. Only the marks change: the text,
	 * the refs and the undo history stay as they are.
	 */
	export function setRefStatuses(statuses: Record<string, FormulaRefStatus>) {
		if (!view) return
		let tr = view.state.tr
		let changed = false
		view.state.doc.descendants((node, pos) => {
			if (node.type.name !== 'formulaRef') return true
			const status = statuses[String(node.attrs.key || '')]
			const state = status && status.state !== 'ok' ? status.state : ''
			const message = status?.message || ''
			if (node.attrs.status !== state || node.attrs.statusMessage !== message) {
				tr = tr.setNodeMarkup(pos, undefined, {
					...node.attrs,
					status: state,
					statusMessage: message,
				})
				changed = true
			}
			return false
		})
		if (!changed) return
		view.dispatch(tr.setMeta('addToHistory', false).setMeta('refStatus', true))
	}

	/** Redraw error underlines after a debounced preview, without changing the text. */
	export function refreshDecorations() {
		if (!view) return
		view.dispatch(view.state.tr.setMeta('formula-preview', true))
	}

	onMount(() => {
		if (!host) return
		const doc = docFromFormula(value, pageIds)
		const state = EditorState.create({
			doc,
			selection: TextSelection.atEnd(doc),
			plugins: [
				history(),
				formulaHighlightPlugin(formulaErrors, registry),
				keymap({
					'Mod-z': undo,
					'Mod-y': redo,
					'Mod-Shift-z': redo,
					Enter: () => true,
					'Shift-Enter': () => true,
					Tab: () => !tabMoves,
					'Shift-Tab': () => !tabMoves && !nothingToOutdent(),
				}),
				// Backspace, Delete, and Mod-a. Without this, a select-all
				// that crosses lines is swallowed and nothing is deleted.
				keymap(baseKeymap),
				new Plugin({
					view() {
						return { update: paintChipSelection }
					},
				}),
			],
		})
		view = new EditorView(host, {
			state,
			attributes: editorAttributes,
			nodeViews: {
				formulaRef(node, view, getPos) {
					const el = document.createElement('span')
					let untip: (() => void) | null = null
					const onMouseDown = (event: MouseEvent) => {
						if (event.button !== 0) return
						const pos = getPos()
						if (pos == null) return
						const chip = view.state.doc.nodeAt(pos)
						if (!chip) return
						event.preventDefault()
						event.stopPropagation()
						view.focus()
						const startX = event.clientX
						const startY = event.clientY
						const opening =
							event.shiftKey ? view.state.selection.anchor
							:	boundaryAt(el, event.clientX, pos, chip.nodeSize)
						let dragged = false
						const onMove = (ev: MouseEvent) => {
							if (
								!dragged &&
								Math.abs(ev.clientX - startX) < 4 &&
								Math.abs(ev.clientY - startY) < 4
							) {
								return
							}
							dragged = true
							const at = getPos()
							if (at == null) return
							const current = view.state.doc.nodeAt(at)
							if (!current) return
							selectBetween(
								view,
								opening,
								headForChipDrag(view, el, ev, at, current.nodeSize, startX),
							)
						}
						const onUp = () => {
							document.removeEventListener('mousemove', onMove)
							document.removeEventListener('mouseup', onUp)
							if (dragged) return
							const at = getPos()
							if (at == null) return
							const current = view.state.doc.nodeAt(at)
							if (!current) return
							const caret = boundaryAt(el, event.clientX, at, current.nodeSize)
							if (!event.shiftKey) {
								selectBetween(view, caret, caret)
								return
							}
							const end = at + current.nodeSize
							let head = caret
							if (opening <= at && head === at) head = end
							if (opening >= end && head === end) head = at
							selectBetween(view, opening, head)
						}
						document.addEventListener('mousemove', onMove)
						document.addEventListener('mouseup', onUp)
					}
					el.addEventListener('mousedown', onMouseDown)
					const paint = (current: typeof node) => {
						const missing = !!current.attrs.missing
						const option = current.attrs.plugin === OPTION_REF_PLUGIN
						const unreachable = current.attrs.status === 'unreachable'
						const checking = current.attrs.status === 'checking'
						el.className = `data-inline-mention${missing ? ' is-missing' : ''}${option ? ' is-option' : ''}${unreachable ? ' is-unreachable' : ''}${checking ? ' is-checking' : ''}`
						el.dataset.ref = String(current.attrs.key || '')
						const name = String(current.attrs.name || 'Missing')
						const source = option ? '' : refSourceLabel(current.attrs)
						el.setAttribute('role', 'img')
						paintOptionChip(el, {
							name,
							color: option ? String(current.attrs.color || '') : '',
							icon: option ? String(current.attrs.icon || '') : '',
							source,
						})
						// A chip has at most one tooltip: the reason it can't be used, if any.
						const note =
							unreachable ?
								String(current.attrs.statusMessage || "This page can't be reached.")
							: checking ? 'Checking that this page still exists…'
							: missing ?
								!option && current.attrs.plugin && name !== 'Missing' ?
									`${source ? `${source} ` : ''}${name} isn't on this page.`
								:	"This data item isn't on the current page."
							: ''
						el.setAttribute('aria-label', `${source ? `${source} ` : ''}${name}`)
						if (note) el.setAttribute('aria-description', note)
						else el.removeAttribute('aria-description')
						untip?.()
						untip = note ? ((shellTooltip(note)(el) as (() => void) | void) || null) : null
					}
					paint(node)
					return {
						dom: el,
						update(next) {
							if (next.type.name !== 'formulaRef') return false
							paint(next)
							return true
						},
						destroy() {
							untip?.()
							el.removeEventListener('mousedown', onMouseDown)
						},
						stopEvent: (event: Event) => event.type === 'mousedown',
						ignoreMutation: () => true,
					}
				},
			},
			dispatchTransaction(transaction) {
				if (!view) return
				view.updateState(view.state.apply(transaction))
				if (transaction.docChanged || transaction.selectionSet) emit()
			},
			handleKeyDown(_editor, event) {
				if (
					event.key === 'Backspace' &&
					!event.metaKey &&
					!event.ctrlKey &&
					!event.altKey &&
					applyBackspace()
				) {
					event.preventDefault()
					return true
				}
				if (
					event.ctrlKey &&
					!event.metaKey &&
					!event.altKey &&
					!event.shiftKey &&
					event.key.toLowerCase() === 'm'
				) {
					event.preventDefault()
					toggleTabMoves()
					return true
				}
				// Tab out: the mode is on, or Shift+Tab with nothing to outdent. The browser moves focus.
				if (event.key === 'Tab' && !event.metaKey && !event.ctrlKey && !event.altKey) {
					if (tabMoves || (event.shiftKey && nothingToOutdent())) return false
				}
				if (onKeyDown?.(event)) return true
				if (event.key === 'Enter' && event.shiftKey) {
					event.preventDefault()
					applyNewline()
					return true
				}
				if (event.key === 'Tab') {
					event.preventDefault()
					applyIndent(event.shiftKey ? -1 : 1)
					return true
				}
				return false
			},
			handleTextInput(_editor, _from, _to, text) {
				if (applyTyped(text)) return true
				return false
			},
			// Chrome still inserts a paragraph after keydown handles Enter.
			// That was the extra line after the inserted token. Shift-Enter
			// already adds its own line in the key handler.
			handleDOMEvents: {
				mousedown(editor, event) {
					if (event.button !== 0) return false
					const coords = editor.posAtCoords({
						left: event.clientX,
						top: event.clientY,
					})
					textDrag = {
						x: event.clientX,
						y: event.clientY,
						anchor: coords?.pos ?? editor.state.selection.anchor,
					}
					return false
				},
				mousemove(editor, event) {
					if (!textDrag || event.buttons !== 1) return false
					if (
						Math.abs(event.clientX - textDrag.x) < 4 &&
						Math.abs(event.clientY - textDrag.y) < 4
					) {
						return false
					}
					const anchor = textDrag.anchor
					const head = headAcrossChips(editor, event, anchor)
					if (head == null) return false
					const from = Math.min(anchor, head)
					const to = Math.max(anchor, head)
					const sel = editor.state.selection
					if (sel.from === from && sel.to === to) return false
					// The browser applies its own selection after this event,
					// and a backward drag drops the chip. Correct it next frame.
					if (textDragFrame) cancelAnimationFrame(textDragFrame)
					textDragFrame = requestAnimationFrame(() => {
						textDragFrame = 0
						if (!textDrag || editor.isDestroyed) return
						selectBetween(editor, anchor, head)
					})
					return false
				},
				mouseup(editor, event) {
					const drag = textDrag
					textDrag = null
					if (textDragFrame) {
						cancelAnimationFrame(textDragFrame)
						textDragFrame = 0
					}
					if (!drag || editor.isDestroyed) return false
					if (Math.abs(event.clientX - drag.x) < 4 && Math.abs(event.clientY - drag.y) < 4) {
						return false
					}
					const head = headAcrossChips(editor, event, drag.anchor)
					if (head != null) selectBetween(editor, drag.anchor, head)
					return false
				},
				beforeinput(_editor, event) {
					const inputType = (event as InputEvent).inputType
					if (
						inputType !== 'insertParagraph' &&
						inputType !== 'insertLineBreak'
					) {
						return false
					}
					event.preventDefault()
					return true
				},
				copy(_editor, event) {
					return writeClipboard(event)
				},
				cut(_editor, event) {
					const range = sourceRange()
					if (!range || !writeClipboard(event)) return false
					dispatchEdit({
						start: range.from,
						end: range.to,
						text: '',
						cursor: range.from,
						cursorEnd: range.from,
					})
					return true
				},
				paste(_editor, event) {
					return applyPaste(event)
				},
			},
		})
		emit()
		view.focus()
		const pm = host.querySelector('.ProseMirror')
		boxObserver = new ResizeObserver(() => reportBox())
		if (pm) boxObserver.observe(pm)
		reportBox()
	})

	onDestroy(() => {
		boxObserver?.disconnect()
		boxObserver = null
		view?.destroy()
		view = null
	})
</script>

<div
	class="formula-input"
	style:max-height="calc(var(--formula-input-min, 9em) + {extraHeight}px)"
	bind:this={host}></div>

<style>
	.formula-input {
		/* The sheet sets --formula-input-min; embedded (the launcher) keeps 9em. */
		min-height: var(--formula-input-min, 9em);
		overflow: auto;
		overscroll-behavior: none;
		flex-shrink: 0;
		/* A text field (design rule 8): no fill, the neutral --input line, a darker one on hover,
		   and on focus a neutral border with the soft --input-ring halo, never the accent. */
		border: 1px solid var(--input);
		border-radius: var(--formula-radius-6);
		background: transparent;
		box-sizing: border-box;
		padding: 6px 8px;
		font-family: 'Space Mono', ui-monospace, monospace;
		font-size: var(--formula-type-body);
		line-height: 1.45;
		tab-size: 2;
	}

	@media (hover: hover) {
		.formula-input:hover {
			border-color: var(--input-hover);
		}
	}

	/* The field look (design rule 8), as the kit's .parasol-field-focus draws it, on a click and a Tab
	   alike: the focus is on the ProseMirror inside, so the wrapper draws it. Not the keyboard ring.
	   The halo is inset: the sheet clips the field's sides, so an outer one showed only above and below. */
	.formula-input:has(:global(.ProseMirror:focus)) {
		border-color: var(--input-focus);
		box-shadow: inset 0 0 0 var(--parasol-focus-ring-field-width) var(--parasol-focus-field-ring);
	}

	.formula-input :global(.ProseMirror) {
		outline: none; /* focus-ok: .formula-input:focus-within draws the border and halo around the field */
		min-height: calc(var(--formula-input-min, 9em) - 1.5em);
		white-space: pre-wrap;
		word-break: break-word;
		tab-size: 2;
		font-size: var(--parasol-type-body);
		font-weight: 400;
		line-height: 1.45;
	}

	/* Main.svelte sets the UI font on every element with :global(*). That beats
	   inheritance, so the font has to be set on the formula text itself. */
	.formula-input :global(.ProseMirror),
	.formula-input :global(.ProseMirror *) {
		font-family: 'Space Mono', ui-monospace, monospace;
		font-variant-ligatures: none;
		font-variant-numeric: normal;
		font-feature-settings: normal;
	}

	.formula-input :global(.ProseMirror p) {
		margin: 0;
	}

	/* The break after a chip is only a cursor target. As a real line break
	   it draws a blank line under the token Enter just inserted. */
	.formula-input :global(.ProseMirror-trailingBreak) {
		display: inline;
	}

	.formula-input :global(.ProseMirror-separator) {
		display: inline;
		width: 0;
		height: 0;
		overflow: hidden;
		padding: 0;
		margin: 0;
		border: 0;
		vertical-align: baseline;
		line-height: 0;
	}

	.formula-input :global(.ProseMirror .data-inline-mention) {
		display: inline-block;
		background: var(--formula-token-bg, var(--formula-chip));
		color: var(--formula-chip-text);
		border-radius: var(--formula-radius-4);
		padding: 0 6px;
		margin: 0 1px;
		font-size: var(--parasol-type-caption);
		font-weight: 500;
		line-height: 18px;
		vertical-align: baseline;
		text-decoration: none;
		white-space: nowrap;
		cursor: text;
	}

	/* "Tweet · " before a chip's name: the site the value comes from. Same colour, lighter weight. */
	.formula-input :global(.data-inline-mention .option-chip-source) {
		font-weight: 400;
	}

	.formula-input :global(.data-inline-mention .option-chip-icon) {
		display: inline-block;
		width: 1.1em;
		height: 1.1em;
		margin-right: 4px;
		font-size: var(--formula-type-label);
		line-height: 1;
		vertical-align: -0.15em;
		object-fit: cover;
		border-radius: var(--formula-radius-2);
	}

	.formula-input :global(.data-inline-mention.is-selected) {
		box-shadow: inset 0 0 0 999px var(--formula-chip-selected);
	}

	.formula-input :global(.data-inline-mention.is-missing) {
		/* orange-2 is the same lightness as the formula field, so the chip
		   disappears into it. The highlight orange sits a step darker. */
		background: var(--formula-chip-missing);
		color: var(--formula-chip-missing-text);
	}

	/* A page the formula points at that can't be reached: red, like the editor's other errors. */
	.formula-input :global(.data-inline-mention.is-unreachable) {
		background: var(--formula-chip-unreachable);
		color: var(--formula-chip-unreachable-text);
		text-decoration: line-through;
		text-decoration-thickness: 1px;
	}

	.formula-input :global(.data-inline-mention.is-checking) {
		opacity: 0.6;
	}

	.formula-input :global(.formula-tok-comment) {
		color: var(--formula-comment);
	}

	.formula-input :global(.formula-tok-string) {
		color: var(--formula-string);
	}

	.formula-input :global(.formula-tok-number) {
		color: var(--formula-number);
	}

	.formula-input :global(.formula-tok-fn) {
		color: var(--formula-function);
	}

	.formula-input :global(.formula-tok-kw) {
		color: var(--formula-keyword);
	}

	.formula-input :global(.formula-tok-op) {
		color: var(--formula-operator);
	}

	.formula-input :global(.formula-tok-match) {
		background: var(--formula-match);
		border-radius: var(--formula-radius-2);
	}

	.formula-input :global(.formula-tok-error) {
		text-decoration: underline wavy var(--formula-error);
		text-decoration-thickness: 1px;
		text-underline-offset: 2px;
	}

</style>
