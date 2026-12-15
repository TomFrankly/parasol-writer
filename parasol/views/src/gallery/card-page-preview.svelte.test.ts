// A card's "Page content" preview loads its code (the editor's PagePreview, with the page schema)
// only when a card shows page content, starting with the layout's own code while the rows are on
// their way. Where the preview sets a card's height (masonry, whole pages) the view holds its
// skeleton until the code is in, on a first load and on a switch; a failed load says so in each box
// with Try again, announced once, and a retry keeps the cards and the focus; once in, it draws what
// previewFragment draws, an app's own blocks too. A card layout's options fetch it as they open,
// so picking it draws at once. Each test gets the code anew, not yet fetched.
import '@testing-library/jest-dom/vitest'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/svelte'
import { flushSync } from 'svelte'
import { previewFragment, setPreviewExtensions } from '@parasolui/editor/preview'
import ViewHost from '../ViewHost.svelte'
import { MemorySource, type MemoryRow } from '../sources/memory.svelte'
import { makeView } from '../core'
import type { PreviewLength } from '../core/view'
import type { Field } from '../core/model'
import { loadLayouts } from '../layouts'
import LayoutOptions from '../toolbar/LayoutOptions.svelte'
import { ViewModel } from '../view-model.svelte'
import type { Lazy } from '../parts/lazy.svelte'

/** The preview's code arrives when a test opens the gate, or fails when it fails it. `fresh` starts each test with it not fetched. */
const gate = vi.hoisted(() => ({ calls: 0, open: () => {}, fail: (_: Error) => {}, code: null as unknown, fresh: () => {} }))
vi.mock('./page-preview', async (real) => {
	const mod = await real<typeof import('./page-preview')>()
	const { lazy } = await import('../parts/lazy.svelte')
	const fetch = async () => {
		gate.calls++
		await new Promise<void>((resolve, reject) => ((gate.open = resolve), (gate.fail = reject)))
		return import('@parasolui/editor/page-preview')
	}
	gate.fresh = () => {
		gate.calls = 0
		gate.code = lazy(fetch, mod.pagePreview.name, { pick: (m) => m.default })
	}
	gate.fresh()
	// Every importer (the cards, the layouts, ViewHost) reads through to this test's copy.
	const pagePreview = new Proxy({}, { get: (_, key) => Reflect.get(gate.code as Lazy<unknown>, key) }) as typeof mod.pagePreview
	return { ...mod, pagePreview }
})

/** An app's own block kind: a caption cue. */
const cue: Parameters<typeof setPreviewExtensions>[0][number] = { name: 'cue', requires: ['paragraph'], nodes: { cue: { group: 'block', content: 'inline*', toDOM: () => ['p', { class: 'cue' }, 0] } } }
const FIELDS: Field[] = [{ id: 'name', name: 'Name', type: 'text', primary: true }]
const ROWS: MemoryRow[] = [
	{ id: 'a', values: { name: 'A' } },
	{ id: 'b', values: { name: 'B' } },
]
const PAGE = {
	type: 'doc',
	content: [
		{ type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'Notes' }] },
		{ type: 'flat_list_item', attrs: { kind: 'ordered' }, content: [{ type: 'text', text: 'One' }] },
		{ type: 'blockquote', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Quoted' }] }] },
		{ type: 'cue', content: [{ type: 'text', text: 'A cue' }] },
		{ type: 'image', attrs: { src: 'https://pictures.test/a.png' } },
	],
}

function setup(preview: 'content' | 'image', { masonry = false, length, rows = ROWS }: { masonry?: boolean; length?: PreviewLength; rows?: MemoryRow[] } = {}) {
	const source = new MemorySource(structuredClone(FIELDS), structuredClone(rows))
	for (const r of ROWS) source.setBody(r.id, PAGE)
	const view = $state(makeView(source.fields, { kind: 'gallery' }))
	view.gallery.preview = preview
	view.gallery.masonry = masonry
	if (length) view.gallery.length = length
	return { source, view }
}
const card = (id: string) => document.querySelector<HTMLElement>(`[data-testid="card"][data-row-id="${id}"]`)
const coverOf = (id: string) => card(id)!.querySelector<HTMLElement>('.parasol-record-card-cover')!
/** What sizes a cover box: its attributes, its inline style, and what sits in it. */
const boxOf = (id: string) => {
	const cover = coverOf(id)
	return { height: cover.dataset.height, style: cover.getAttribute('style'), content: cover.querySelector('.dv-content')?.className }
}
const html = (frag: DocumentFragment) => {
	const box = document.createElement('div')
	box.append(frag)
	return box.innerHTML
}
/** What the preview's code is called in messages. */
const NAME = "The page's preview"
/** The view holds its skeleton: no layout, no card. */
const held = () => {
	expect(screen.getByTestId('view-skeleton').dataset.kind).toBe('gallery')
	expect(screen.queryByTestId('gallery')).toBeNull()
	expect(card('a')).toBeNull()
}

beforeAll(async () => {
	await loadLayouts()
	setPreviewExtensions([cue])
})
beforeEach(() => gate.fresh())
afterAll(() => setPreviewExtensions([]))
afterEach(cleanup)

describe('a card’s page preview', () => {
	it('a card whose preview is the page’s first picture draws it without fetching the preview’s code', async () => {
		render(ViewHost, { ...setup('image'), preload: 'use' })
		await vi.waitFor(() => expect(card('a')).not.toBeNull())
		expect(coverOf('a').querySelector('img')).toHaveAttribute('src', 'https://pictures.test/a.png')
		await new Promise((r) => setTimeout(r, 400))
		expect(gate.calls).toBe(0)
	})

	it('a card layout’s options fetch the code as they open, before Page content is picked', () => {
		const { source, view } = setup('image')
		render(LayoutOptions, { vm: new ViewModel(source, view) })
		expect(screen.getByTestId('cards-cover')).toHaveTextContent('First image in page')
		expect(gate.calls).toBe(1)
	})

	it('fetches the code beside the layout’s while the rows are on their way, and holds the skeleton until it is in', async () => {
		const { source, view } = setup('content', { masonry: true, length: 'all', rows: [] })
		const { rerender } = render(ViewHost, { source, view, loading: true })
		// Asked for at once, with the rows still to come.
		expect(gate.calls).toBe(1)
		held()
		source.load(structuredClone(ROWS))
		await rerender({ loading: false })
		flushSync()
		held()
		gate.open()
		await vi.waitFor(() => expect(card('a')?.querySelector('[data-testid="page-preview"]')).toBeTruthy())
		expect(card('b')!.querySelector('.pm-doc')!.innerHTML).toBe(html(previewFragment(PAGE)))
		expect(gate.calls).toBe(1)
	})

	it('a switch to cards whose height the preview sets holds the skeleton, rather than drawing them empty', async () => {
		const { source, view } = setup('image')
		render(ViewHost, { source, view, preload: 'use' })
		// Drawn with no page preview, so none of its code fetched yet.
		await vi.waitFor(() => expect(card('a')).not.toBeNull())
		expect(gate.calls).toBe(0)
		view.gallery.preview = 'content'
		view.gallery.masonry = true
		view.gallery.length = 'all'
		flushSync()
		expect(gate.calls).toBe(1)
		held()
		gate.open()
		await vi.waitFor(() => expect(card('a')?.querySelector('[data-testid="page-preview"]')).toBeTruthy())
		expect(screen.queryByTestId('view-skeleton')).toBeNull()
	})

	it('a failed load says so in each card, announced once; Try again doesn’t select the card, and the box keeps its size', async () => {
		render(ViewHost, { ...setup('content', { length: 'b3' }), preload: 'use' })
		expect(gate.calls).toBe(1)
		// The cards wait for the code on their first draw; a failure draws them, each box saying so.
		gate.fail(new Error('offline'))
		await vi.waitFor(() => expect(card('a')?.querySelector('[data-testid="load-failed"]')).toHaveTextContent(`${NAME} didn't load.`))
		expect(card('b')!.querySelector('[data-testid="load-retry"]')).not.toBeNull()
		const failed = boxOf('a')
		// One announcement for the view, not an alert in every card.
		expect(screen.getByTestId('view-host').querySelectorAll('[role="alert"]')).toHaveLength(0)
		const said = document.querySelector('[data-parasol-announcer="assertive"]')
		await vi.waitFor(() => expect(said).toHaveTextContent(`${NAME} didn't load`))
		// A card drawn after the failure doesn't fetch it again on its own.
		expect(gate.calls).toBe(1)
		// Try again: pressed as a pointer presses it, so the card's own press handler sees it too.
		const retry = card('a')!.querySelector<HTMLElement>('[data-testid="load-retry"]')!
		await fireEvent.pointerDown(retry, { button: 0, pointerId: 1, isPrimary: true })
		await fireEvent.pointerUp(retry, { button: 0, pointerId: 1, isPrimary: true })
		await fireEvent.click(retry)
		expect(card('a')).not.toHaveAttribute('data-selected')
		expect(card('a')).not.toHaveAttribute('data-current')
		await vi.waitFor(() => expect(gate.calls).toBe(2))
		flushSync()
		// While it fetches, each box keeps saying so, its Try again busy rather than gone.
		expect(card('a')!.querySelector('[data-testid="load-retry"]')).toHaveAttribute('aria-disabled', 'true')
		expect(boxOf('a')).toEqual(failed)
		gate.open()
		await vi.waitFor(() => expect(card('a')!.querySelector('[data-testid="page-preview"]')).not.toBeNull())
		expect(boxOf('a').height).toBe(failed.height)
		expect(boxOf('a').style).toBe(failed.style)
		expect(card('a')!.querySelector('.pm-doc')!.innerHTML).toBe(html(previewFragment(PAGE, 3)))
	})

	it('Try again on whole-page masonry cards keeps the cards and the focus: on the button if it fails again, on its card once it draws', async () => {
		render(ViewHost, { ...setup('content', { masonry: true, length: 'all' }), preload: 'use' })
		gate.fail(new Error('offline'))
		await vi.waitFor(() => expect(card('a')?.querySelector('[data-testid="load-retry"]')).toBeTruthy())
		const retry = () => card('a')!.querySelector<HTMLElement>('[data-testid="load-retry"]')!
		const press = async () => {
			retry().focus()
			await fireEvent.click(retry())
			flushSync()
		}
		// Fails again: no skeleton in between, and the focus never leaves Try again.
		await press()
		expect(screen.queryByTestId('view-skeleton')).toBeNull()
		expect(document.activeElement).toBe(retry())
		gate.fail(new Error('still offline'))
		await vi.waitFor(() => expect(retry()).not.toHaveAttribute('aria-disabled'))
		expect(document.activeElement).toBe(retry())
		// Draws: the box takes the page, and the focus goes to its card.
		await press()
		expect(screen.queryByTestId('view-skeleton')).toBeNull()
		gate.open()
		await vi.waitFor(() => expect(card('a')!.querySelector('[data-testid="page-preview"]')).not.toBeNull())
		await vi.waitFor(() => expect(document.activeElement).toBe(card('a')))
	})

	it('draws an app’s own block kind, as previewFragment does', async () => {
		render(ViewHost, setup('content', { length: 'all' }))
		gate.open()
		await vi.waitFor(() => expect(card('a')!.querySelector('.pm-doc p.cue')).toHaveTextContent('A cue'))
		expect(card('a')!.querySelector('.pm-doc')!.innerHTML).toBe(html(previewFragment(PAGE)))
	})
})
