// The editor's right-click menu leaves Shift- and Alt-right-clicks to the browser, so its spelling
// suggestions can be reached.
import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, render } from '@testing-library/svelte'
import EditorMenu from './EditorMenu.svelte'
import { wantsNativeMenu } from './context-target'
import { doc, editorWith, p } from '../testing'

afterEach(cleanup)

function rightClick(target: Element, init: MouseEventInit = {}) {
	const event = new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 5, clientY: 5, ...init })
	target.dispatchEvent(event)
	return event
}

describe('right-click in the page', () => {
	it('Shift or Alt is the browser’s menu; Control (a Mac right-click) and none are the editor’s', () => {
		expect(wantsNativeMenu({ shiftKey: true, altKey: false })).toBe(true)
		expect(wantsNativeMenu({ shiftKey: false, altKey: true })).toBe(true)
		expect(wantsNativeMenu({ shiftKey: false, altKey: false })).toBe(false)
	})

	it('a plain right-click opens the editor’s menu; with Shift or Alt the browser’s menu is left to open', () => {
		const view = editorWith(doc(p('a mispeled word<>')))
		render(EditorMenu, { props: { view, onblocks: () => {}, onlink: () => {}, onerror: () => {} } })
		expect(rightClick(view.dom).defaultPrevented).toBe(true)
		expect(rightClick(view.dom, { shiftKey: true }).defaultPrevented).toBe(false)
		expect(rightClick(view.dom, { altKey: true }).defaultPrevented).toBe(false)
		expect(rightClick(view.dom, { ctrlKey: true }).defaultPrevented).toBe(true)
	})
})
