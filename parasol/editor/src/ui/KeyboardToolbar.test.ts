// The keyboard toolbar (KeyboardToolbar.svelte): PageEditor draws it on a touch screen while the
// page has focus, its tools run the page's own commands, and a press keeps focus in the text.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render } from '@testing-library/svelte'
import { flushSync } from 'svelte'
import { TextSelection } from 'prosemirror-state'
import type { EditorView } from 'prosemirror-view'
import PageEditor from './PageEditor.svelte'
import type { PageEditorHandle } from './editor-handle'
import { caretKind, markActive, typeTrigger } from './keyboard-toolbar'

const page = (...texts: string[]) => ({ type: 'doc', content: texts.map((text) => ({ type: 'paragraph', content: text ? [{ type: 'text', text }] : [] })) })

/** A finger as the main pointer, or a mouse. */
function pointer(coarse: boolean) {
	vi.stubGlobal('matchMedia', (query: string) => ({ matches: coarse && query.includes('coarse'), media: query, addEventListener() {}, removeEventListener() {} }))
}

function open(props: Record<string, unknown> = {}, doc = page('Hello world', 'Second')) {
	let handle: PageEditorHandle | undefined
	render(PageEditor, { props: { doc, onchange: () => {}, onready: (h: PageEditorHandle) => (handle = h), ...props } })
	flushSync()
	if (!handle) throw new Error('no handle')
	const view = handle.view
	const focus = () => {
		view.dom.dispatchEvent(new FocusEvent('focus'))
		flushSync()
	}
	const caret = (pos: number) => (view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, pos))), flushSync())
	return { view, focus, caret }
}

const bar = () => document.querySelector<HTMLElement>('[data-testid="keyboard-toolbar"]')
const tool = (id: string) => document.querySelector<HTMLButtonElement>(`[data-testid="kb-${id}"]`)!
const press = (id: string) => (tool(id).click(), flushSync())
const kinds = (view: EditorView) => {
	const out: string[] = []
	view.state.doc.forEach((n) => out.push(n.type.name === 'heading' ? `h${n.attrs.level}` : n.type.name))
	return out
}

beforeEach(() => pointer(true))
afterEach(() => {
	cleanup()
	vi.unstubAllGlobals()
})

describe('KeyboardToolbar', () => {
	it('shows on a touch screen only while the page has focus', () => {
		const { view, focus } = open()
		expect(bar()).toBeNull()
		focus()
		expect(bar()).not.toBeNull()
		expect(bar()!.getAttribute('role')).toBe('toolbar')
		view.dom.dispatchEvent(new FocusEvent('blur'))
		flushSync()
		expect(bar()).toBeNull()
	})

	it('never shows with a mouse, read-only or when turned off', () => {
		pointer(false)
		open().focus()
		expect(bar()).toBeNull()
		cleanup()
		pointer(true)
		open({ readOnly: true }).focus()
		expect(bar()).toBeNull()
		cleanup()
		open({ keyboardToolbar: false }).focus()
		expect(bar()).toBeNull()
	})

	it('a press keeps focus in the text', () => {
		open().focus()
		const down = new MouseEvent('mousedown', { bubbles: true, cancelable: true })
		tool('strong').dispatchEvent(down)
		expect(down.defaultPrevented).toBe(true)
	})

	it('bolds the selection and shows Bold pressed', () => {
		const { view, focus } = open()
		focus()
		view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, 1, 6)))
		flushSync()
		expect(tool('strong').getAttribute('aria-pressed')).toBe('false')
		press('strong')
		expect(markActive(view.state, 'strong')).toBe(true)
		expect(tool('strong').getAttribute('aria-pressed')).toBe('true')
	})

	it('turns the caret’s block into a heading from the Turn into panel, then goes back', () => {
		const { view, focus, caret } = open()
		focus()
		caret(3)
		press('turn')
		expect(tool('turn-h2').getAttribute('aria-pressed')).toBe('false')
		press('turn-h2')
		expect(kinds(view)[0]).toBe('h2')
		expect(caretKind(view.state)).toBe('h2')
		expect(view.state.selection.head).toBe(3)
		// Back on the main row.
		expect(tool('add')).not.toBeNull()
	})

	it('Undo and Redo run the page’s history, and are off when there is nothing to take back', () => {
		const { view, focus, caret } = open()
		focus()
		caret(3)
		expect(tool('undo').disabled).toBe(true)
		view.dispatch(view.state.tr.insertText('X'))
		flushSync()
		expect(tool('undo').disabled).toBe(false)
		press('undo')
		expect(view.state.doc.textContent).toBe('Hello worldSecond')
		press('redo')
		expect(view.state.doc.textContent).toContain('X')
	})

	it('moves the caret’s block down and up', () => {
		const { view, focus, caret } = open()
		focus()
		caret(3)
		press('down')
		expect(view.state.doc.firstChild!.textContent).toBe('Second')
		press('up')
		expect(view.state.doc.firstChild!.textContent).toBe('Hello world')
	})

	it('Indent nests the caret’s block under the one above, Outdent takes it back', () => {
		const { view, focus } = open()
		focus()
		const second = view.state.doc.firstChild!.nodeSize + 2
		view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, second)))
		flushSync()
		press('indent')
		expect(view.state.doc.child(1).attrs.depth).toBe(1)
		press('outdent')
		expect(view.state.doc.child(1).attrs.depth).toBe(0)
	})

	it('Done closes the keyboard: the text loses focus', () => {
		const { view, focus } = open()
		focus()
		const blur = vi.spyOn(view.dom as HTMLElement, 'blur')
		press('done')
		expect(blur).toHaveBeenCalled()
	})
})

describe('typeTrigger', () => {
	it('types / on an empty line, and on a new line below a line with text', () => {
		const { view, focus, caret } = open({}, page('', 'Text'))
		focus()
		caret(1)
		typeTrigger(view, '/')
		expect(view.state.doc.firstChild!.textContent).toBe('/')
		const text = view.state.doc.firstChild!.nodeSize + 2
		caret(text)
		typeTrigger(view, '/')
		expect(view.state.doc.childCount).toBe(3)
		expect(view.state.doc.child(1).textContent).toBe('Text')
		expect(view.state.doc.child(2).textContent).toBe('/')
	})

	it('types @ after a space mid-line, so the mention menu opens', () => {
		const { view, focus } = open({}, page('Hi'))
		focus()
		view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, 3)))
		typeTrigger(view, '@')
		expect(view.state.doc.textContent).toBe('Hi @')
	})
})
