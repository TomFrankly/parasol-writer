// A center peek opens as Notion's does: focus on the page itself, not in its body's editor (the
// dialog's own pick, the first text field, would take the body's editor when the title can't be
// typed, scrolling the peek past its cover, title and properties). So the first Esc closes it.
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/svelte'
import { flushSync, tick } from 'svelte'
import ViewHost from './ViewHost.svelte'
import { MemorySource } from './sources/memory.svelte'
import { makeView, type Field } from './core'
import { loadAll } from './load-all'

beforeAll(loadAll)
afterEach(() => {
	cleanup()
	vi.restoreAllMocks()
})

// A read-only title, so the body's editor is the page's first text field.
const FIELDS: Field[] = [{ id: 'name', name: 'Name', type: 'text', primary: true, readOnly: true }]
const ROWS = ['Apple', 'Banana'].map((name, i) => ({ id: `r${i}`, values: { name } }))
const doc = { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Some notes' }] }] }

describe('center peek: initial focus', () => {
	it('focuses the page, not its body’s editor, and one Esc closes it', async () => {
		// jsdom lays nothing out: every element counts as shown, as in a browser.
		vi.spyOn(Element.prototype, 'getClientRects').mockReturnValue([new DOMRect(0, 0, 10, 10)] as unknown as DOMRectList)
		const s = new MemorySource(structuredClone(FIELDS), structuredClone(ROWS))
		s.setBody('r1', doc)
		const view = $state(makeView(s.fields, { kind: 'list' }))
		view.openIn = 'center'
		const props = $state({ source: s, view, opened: null as string | null, strayKeys: false, paneId: '' })
		render(ViewHost, { props })
		flushSync()
		props.opened = 'r1'
		flushSync()
		await tick()
		const peek = screen.getByTestId('center-peek')
		await waitFor(() => expect(peek.querySelector('.pm-doc')).not.toBeNull())
		await waitFor(() => expect(document.activeElement).toBe(peek.querySelector('[data-testid="item-page"]')))
		await new Promise((r) => setTimeout(r, 50))
		expect(document.activeElement?.closest('.pm-doc')).toBeNull()
		await fireEvent.keyDown(document.activeElement!, { key: 'Escape' })
		flushSync()
		await tick()
		expect(props.opened).toBeNull()
		expect(screen.queryByTestId('center-peek')).toBeNull()
	})
})
