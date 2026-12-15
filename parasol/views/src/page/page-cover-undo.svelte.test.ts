// A row's page cover and icon go into the view's undo history, as its properties do: ⌘Z on the
// page (outside its text and fields) puts back exactly what was there (the picture, its framing,
// the cover's height) and ⇧⌘Z puts the change back, for every operation: a picture picked or
// uploaded, Reposition, Remove, a height preset, a resize, and an icon added, changed or removed.
// The app needs no undo router for it (the landing page and the bench have none). A change made
// with the cover's controls keeps focus in the page, so ⌘Z reaches it without a click back in.
import '@testing-library/jest-dom/vitest'
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/svelte'
import { flushSync, tick } from 'svelte'
import ViewHost from '../ViewHost.svelte'
import { MemorySource } from '../sources/memory.svelte'
import { makeView, rowIconUpload, setRowIcon, type Field } from '../core'
import { loadAll } from '../load-all'

beforeAll(loadAll)
afterEach(cleanup)

const OLD = { src: 'https://example.com/old.png', focus: [0.5, 0.2] as [number, number] }
const FIELDS: Field[] = [
	{ id: 'name', name: 'Name', type: 'text', primary: true },
	{ id: 'cover', name: 'Cover', type: 'image', pageCover: true, coverHeight: { size: 240 } },
	{ id: 'icon', name: 'Icon', type: 'text', pageIcon: true },
]

function host() {
	const s = new MemorySource(structuredClone(FIELDS), [
		{ id: 'a', values: { name: 'A', cover: structuredClone(OLD), icon: '🌵' } },
		{ id: 'b', values: { name: 'B' } },
	])
	const view = $state(makeView(s.fields, { kind: 'list' }))
	render(ViewHost, { props: { source: s, view, opened: 'a' } })
	flushSync()
	const page = () => screen.getByTestId('item-page')
	return {
		s,
		page,
		cover: () => s.cell('a', 'cover').value,
		height: () => s.fields.find((f) => f.id === 'cover')!.coverHeight,
		icon: () => s.cell('a', 'icon').value,
		/** ⌘Z (⇧⌘Z with `redo`) pressed at `at`, the page itself unless given. */
		key: async (redo = false, at?: Element) => {
			await fireEvent.keyDown(at ?? page(), { key: redo ? 'Z' : 'z', code: 'KeyZ', metaKey: true, shiftKey: redo })
			await tick()
		},
	}
}

/** The change `act` makes, undone with ⌘Z on the page and done again with ⇧⌘Z, for each of `read`. */
async function undoesAndRedoes<T>(h: ReturnType<typeof host>, read: () => T, act: () => unknown, at?: () => Element) {
	const before = structuredClone($state.snapshot(read()))
	await act()
	await tick()
	const after = structuredClone($state.snapshot(read()))
	expect(after).not.toEqual(before)
	await h.key(false, at?.())
	expect($state.snapshot(read())).toEqual(before)
	await h.key(true, at?.())
	expect($state.snapshot(read())).toEqual(after)
	await h.key(false, at?.())
	expect($state.snapshot(read())).toEqual(before)
}

describe('page cover undo', () => {
	it('a picture picked (a gallery or a link) is undone and redone', async () => {
		const h = host()
		await undoesAndRedoes(h, h.cover, () => h.s.putImage('a', 'cover', { src: 'https://example.com/new.png', title: 'New' }))
	})

	it('an uploaded file is undone and redone', async () => {
		const h = host()
		await undoesAndRedoes(h, h.cover, () => h.s.putImage('a', 'cover', new Blob(['x'], { type: 'image/png' })))
	})

	it('a cover added to a page without one is undone and redone', async () => {
		const h = host()
		h.s.write([{ row: 'a', field: 'cover', revert: true }])
		await tick()
		expect(screen.getByTestId('page-add-cover')).toBeInTheDocument()
		await undoesAndRedoes(h, h.cover, () => h.s.putImage('a', 'cover', { src: 'https://example.com/new.png' }))
	})

	it('Reposition is one step: its framing goes back, the picture stays', async () => {
		const h = host()
		await fireEvent.click(screen.getByRole('button', { name: 'Reposition' }))
		const editor = await screen.findByTestId('page-hero-editor')
		await undoesAndRedoes(h, h.cover, async () => {
			// Several moves, one Save: one step.
			for (let i = 0; i < 3; i++) await fireEvent.keyDown(editor, { key: 'ArrowRight' })
			await fireEvent.click(screen.getByTestId('page-hero-save'))
		})
		expect((h.cover() as { src: string }).src).toBe(OLD.src)
	})

	it('Save on a reposition keeps focus in the page, where ⌘Z undoes it', async () => {
		const h = host()
		await fireEvent.click(screen.getByRole('button', { name: 'Reposition' }))
		const editor = await screen.findByTestId('page-hero-editor')
		editor.focus()
		await fireEvent.keyDown(editor, { key: 'ArrowRight' })
		await fireEvent.keyDown(editor, { key: 'Enter' })
		await waitFor(() => expect(screen.queryByTestId('page-hero-editor')).toBeNull())
		// The editor that had focus has gone.
		await waitFor(() => expect(document.activeElement).toBe(h.page()))
		expect($state.snapshot(h.cover())).not.toEqual(OLD)
		await h.key(false, document.activeElement!)
		expect($state.snapshot(h.cover())).toEqual(OLD)
	})

	it('Remove is undone and redone', async () => {
		const h = host()
		await undoesAndRedoes(h, h.cover, () => h.s.putImage('a', 'cover', null))
	})

	it('Remove in the cover’s menu keeps focus in the page, where ⌘Z undoes it', async () => {
		const h = host()
		const more = screen.getByTestId('page-hero-bar-more')
		more.focus()
		await fireEvent.pointerDown(more, { button: 0, pointerType: 'mouse' })
		await fireEvent.click(more)
		await fireEvent.click(await screen.findByRole('menuitem', { name: 'Remove' }))
		await waitFor(() => expect(h.cover()).toBeNull())
		// The bar it was in has gone with the cover.
		await waitFor(() => expect(document.activeElement).toBe(h.page()))
		await h.key(false, document.activeElement!)
		expect($state.snapshot(h.cover())).toEqual(OLD)
		await h.key(true, document.activeElement!)
		expect(h.cover()).toBeNull()
	})

	it('a height preset (Collapse) is undone and redone, with focus on its button', async () => {
		const h = host()
		const collapse = screen.getByRole('button', { name: 'Collapse cover' })
		await undoesAndRedoes(h, h.height, () => fireEvent.click(collapse), () => collapse)
		expect(h.height()).toEqual({ size: 240 })
	})

	it('a resize of the cover is undone and redone', async () => {
		const h = host()
		const edge = screen.getByRole('separator', { name: 'Cover height' })
		screen.getByTestId('page-hero').getBoundingClientRect = () => ({ height: 240 }) as DOMRect
		await undoesAndRedoes(h, h.height, () => fireEvent.keyDown(edge, { key: 'ArrowDown' }), () => edge)
		// Medium (the edge's double-click) too.
		await undoesAndRedoes(h, h.height, () => fireEvent.dblClick(edge), () => edge)
	})
})

describe('page icon undo', () => {
	it('an icon changed is undone and redone', async () => {
		const h = host()
		await undoesAndRedoes(h, h.icon, () => setRowIcon(h.s, 'a', { type: 'icon', name: 'lucide:star' }))
	})

	it('an icon removed, then added again, is undone and redone', async () => {
		const h = host()
		await undoesAndRedoes(h, h.icon, () => setRowIcon(h.s, 'a', null))
		setRowIcon(h.s, 'a', null)
		await undoesAndRedoes(h, h.icon, () => setRowIcon(h.s, 'a', { type: 'icon', name: 'lucide:star' }))
	})

	it('an uploaded icon is undone and redone', async () => {
		const h = host()
		const s = h.s as MemorySource & { uploadFile?: (f: Blob, name?: string) => Promise<string> }
		s.uploadFile = async (_f, name) => `/files/${name}`
		await undoesAndRedoes(h, h.icon, () => rowIconUpload(s, 'a')!(new File(['x'], 'logo.png', { type: 'image/png' })))
	})
})

describe('the page’s ⌘Z', () => {
	it('leaves the title, a field and the page’s text to their own undo', async () => {
		const h = host()
		await h.s.putImage('a', 'cover', null)
		await h.key(false, screen.getByTestId('page-title'))
		expect(h.cover()).toBeNull()
		const text = h.page().appendChild(document.createElement('div'))
		text.setAttribute('contenteditable', 'true')
		await h.key(false, text)
		expect(h.cover()).toBeNull()
		await h.key()
		expect($state.snapshot(h.cover())).toEqual(OLD)
	})

	it('with nothing to undo, leaves the key alone (an app’s undo router may have a step)', async () => {
		host()
		const e = new KeyboardEvent('keydown', { key: 'z', code: 'KeyZ', metaKey: true, bubbles: true, cancelable: true })
		screen.getByTestId('item-page').dispatchEvent(e)
		expect(e.defaultPrevented).toBe(false)
	})
})
