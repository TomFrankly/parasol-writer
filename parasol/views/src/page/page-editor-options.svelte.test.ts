// An app gives a row page's text editor its options through ViewHost's `writing.editor` (for each
// row): its placeholder, onready, Find and the rest reach the page's PageEditor. Left out, the
// editor has none of them, as before.
import '@testing-library/jest-dom/vitest'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/svelte'
import ViewHost from '../ViewHost.svelte'
import { MemorySource } from '../sources/memory.svelte'
import { makeView, type Field } from '../core'
import { loadAll } from '../load-all'
import { pageEditor } from './page-editor'
import type { PageWriting } from './writing'

beforeAll(async () => {
	await loadAll()
	await pageEditor.preload()
})
afterEach(cleanup)

const FIELDS: Field[] = [{ id: 'name', name: 'Name', type: 'text', primary: true }]

function show(writing?: PageWriting) {
	const source = new MemorySource(structuredClone(FIELDS), [{ id: 'a', values: { name: 'Alpha' } }])
	render(ViewHost, { source, view: makeView(source.fields, { kind: 'list' }), opened: 'a', writing })
}
const text = () => screen.getByTestId('item-page').querySelector<HTMLElement>('.ProseMirror')

describe('a row page’s editor tools', () => {
	it('reach the page’s editor for the row open', async () => {
		const ready = vi.fn()
		const rows: string[] = []
		show({
			editor: (id) => {
				rows.push(id)
				return { placeholder: 'Notes on this row', onready: ready }
			},
		})
		await vi.waitFor(() => expect(text()).not.toBeNull(), { timeout: 4000 })
		await vi.waitFor(() => expect(ready).toHaveBeenCalledOnce())
		expect(rows).toContain('a')
		expect(text()!.innerHTML).toContain('Notes on this row')
	})

	it('are off without them', async () => {
		show()
		await vi.waitFor(() => expect(text()).not.toBeNull(), { timeout: 4000 })
		expect(text()!.innerHTML).toContain('Write, or type / for blocks')
	})
})
