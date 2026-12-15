// What the views fetch only when it's wanted. A card's "Page content" preview (the editor's
// PagePreview, with the page schema and ProseMirror) loads only for a view whose cards show a page,
// never for a picture preview, none, or a list's text preview; and those cards draw once it's in,
// so none changes size as it arrives. The page's editor isn't fetched on idle on a phone (it
// loads as a page opens there), and still is on a larger screen.
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { cleanup, render } from '@testing-library/svelte'
import { flushSync } from 'svelte'
import ViewHost from './ViewHost.svelte'
import { MemorySource } from './sources/memory.svelte'
import { makeView, type ViewKind } from './core'
import type { Field } from './core/model'
import { loadLayouts } from './layouts'
import { pagePreview } from './gallery/page-preview'
import { pageEditor } from './page/page-editor'

const screen = vi.hoisted(() => ({ phone: false, compact: false, size: 'wide' }))
vi.mock('@parasolui/ui/viewport', async (original) => ({ ...(await original<object>()), viewport: screen }))

beforeAll(loadLayouts)
afterEach(cleanup)

const FIELDS: Field[] = [
	{ id: 'name', name: 'Name', type: 'text', primary: true },
	{ id: 'pic', name: 'Picture', type: 'image' },
]
const doc = (text: string) => ({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] })
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms))

function show(kind: ViewKind, preview: 'none' | 'field' | 'image' | 'content') {
	const source = new MemorySource(structuredClone(FIELDS), [{ id: 'a', values: { name: 'A' } }])
	source.setBody('a', doc('The page'))
	const view = $state(makeView(source.fields, { kind }))
	if (preview === 'field') view.gallery.cover = 'pic'
	else if (preview !== 'none') view.gallery.preview = preview
	if (kind === 'list') view.list = { ...view.list, lines: 3, preview: preview === 'content' ? 'content' : undefined }
	render(ViewHost, { source, view })
	flushSync()
}

// In order: each code is one module for the whole file, so what mustn't load it comes first.
describe('the page’s editor on idle', () => {
	it('isn’t fetched on a phone', async () => {
		screen.phone = true
		show('table', 'none')
		await pause(400)
		expect(pageEditor.loading || pageEditor.current).toBeFalsy()
		screen.phone = false
	})

	it('is fetched on a larger screen', async () => {
		show('table', 'none')
		await vi.waitFor(() => expect(pageEditor.loading || pageEditor.current).toBeTruthy(), { timeout: 2000 })
	})
})

describe('a card’s page preview', () => {
	it('isn’t loaded for cards with a picture or no preview, nor for a list’s text preview', async () => {
		show('gallery', 'none')
		cleanup()
		show('gallery', 'field')
		cleanup()
		show('board', 'image')
		cleanup()
		show('list', 'content')
		expect(document.body.textContent).toContain('The page')
		await pause(400)
		expect(pagePreview.loading || pagePreview.current).toBeFalsy()
	})

	it('is loaded for cards that show a page, which draw once it’s in', async () => {
		show('gallery', 'content')
		expect(pagePreview.loading).toBe(true)
		expect(document.querySelector('[data-testid="card"]')).toBeNull()
		await pagePreview.load()
		flushSync()
		expect(document.querySelector('[data-testid="card"] [data-testid="page-preview"]')?.textContent).toContain('The page')
	})
})
