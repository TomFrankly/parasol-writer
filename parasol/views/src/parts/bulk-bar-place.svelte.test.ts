// The selection bar starts after the view tabs, not after whatever comes first in the
// toolbar (a phone's sidebar button, an app's lead), follows the toolbar when it moves without
// resizing (a sidebar sliding shut), and has the toolbar keep room for its smallest form.
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/svelte'
import { createRawSnippet, flushSync, tick } from 'svelte'
import ViewHost from '../ViewHost.svelte'
import { MemorySource } from '../sources/memory.svelte'
import { makeView } from '../core/view'
import type { Field } from '../core/model'
import { loadAll } from '../load-all'

// The layouts, the page's editor and the rich text field load on first use; these tests draw them at once.
beforeAll(loadAll)

afterEach(() => {
	cleanup()
	vi.restoreAllMocks()
})

const FIELDS: Field[] = [
	{ id: 'name', name: 'Name', type: 'text', primary: true },
	{ id: 'kind', name: 'Kind', type: 'text' },
]
const frame = () => new Promise((r) => requestAnimationFrame(() => r(null)))

describe('the selection bar over the toolbar', () => {
	it('starts after the view tabs, follows the toolbar, and keeps its room', async () => {
		document.elementFromPoint ??= () => null
		let shift = 0
		vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
			const el = this as HTMLElement
			if (el.dataset?.testid === 'toolbar') return new DOMRect(shift, 0, 800, 40)
			if (el.classList?.contains('dv-lead')) return new DOMRect(shift + 12, 6, 28, 28)
			if (el.hasAttribute?.('data-bulk-after')) return new DOMRect(shift + 48, 6, 300, 28)
			if (el.classList?.contains('dv-bulk-room')) return new DOMRect(parseFloat(el.style.left) || 0, parseFloat(el.style.top) || 0, parseFloat(el.style.width) || 0, 36)
			return new DOMRect(0, 0, 40, 28)
		})
		const source = new MemorySource(structuredClone(FIELDS), ['a', 'b'].map((id) => ({ id, values: { name: id, kind: 'x' } })))
		const lead = createRawSnippet(() => ({ render: () => '<button type="button">Menu</button>' }))
		render(ViewHost, { source, view: makeView(source.fields, { kind: 'table' }), lead })
		// The bar is for several rows (and only in a table): tick two.
		for (const el of document.querySelectorAll('[data-testid="row-pick"]')) el.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, button: 0 }))
		flushSync()
		await tick()
		await frame()
		const room = screen.getByTestId('bulk-bar').parentElement!
		// After the tabs (48 + 300) and a gap, not after the lead button.
		expect(room.style.left).toBe('356px')
		expect(room.style.width).toBe(`${800 - 8 - 356}px`)
		// The toolbar keeps room for the bar's smallest form.
		expect(parseFloat(screen.getByTestId('toolbar').style.getPropertyValue('--dv-bulk-least'))).toBeGreaterThan(0)
		// The toolbar slides 160px left (a sidebar shutting) without changing size: the bar goes with it.
		shift = -160
		await frame()
		await frame()
		expect(room.style.left).toBe('196px')
	})
})
