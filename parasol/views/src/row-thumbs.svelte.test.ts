// A row's picture slot before its title: with no picture in any row there is no slot at all,
// and with a picture in some rows, the rows without one keep a blank space (titles line up) rather
// than a grey box that reads as a broken image. Table title cells and a list's leading picture.
import '@testing-library/jest-dom/vitest'
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import { cleanup, render, screen } from '@testing-library/svelte'
import ViewHost from './ViewHost.svelte'
import { MemorySource } from './sources/memory.svelte'
import { makeView, setHidden, type ViewKind } from './core'
import type { Field } from './core/model'
import { loadAll } from './load-all'

// The layouts, the page's editor and the rich text field load on first use; these tests draw them at once.
beforeAll(loadAll)

afterEach(cleanup)

const FIELDS: Field[] = [
	{ id: 'name', name: 'Name', type: 'text', primary: true },
	{ id: 'pic', name: 'Picture', type: 'image' },
]
const PNG = 'data:image/png;base64,iVBORw0KGgo='

function show(kind: ViewKind, withPicture: boolean) {
	const source = new MemorySource(structuredClone(FIELDS), [
		{ id: 'a', values: { name: 'A', pic: withPicture ? PNG : null } },
		{ id: 'b', values: { name: 'B', pic: null } },
	])
	const view = $state(makeView(source.fields, { kind }))
	view.gallery.cover = 'pic'
	setHidden(view, 'pic', true)
	if (kind === 'list') view.list = { ...view.list, picture: 'start' }
	render(ViewHost, { source, view })
}

describe('row picture slot', () => {
	it('table: no slot before titles when no row has a picture', () => {
		show('table', false)
		expect(screen.queryAllByTestId('row-thumb')).toHaveLength(0)
	})
	it('table: rows without a picture keep a blank slot, not a gray box', () => {
		show('table', true)
		const thumbs = screen.getAllByTestId('row-thumb')
		expect(thumbs).toHaveLength(2)
		expect(thumbs.filter((t) => t.querySelector('img'))).toHaveLength(1)
		expect(thumbs.filter((t) => t.classList.contains('empty'))).toHaveLength(1)
	})
	it('list: no leading slot when no row has a picture', () => {
		show('list', false)
		expect(document.querySelectorAll('.dv-thumb')).toHaveLength(0)
	})
	it('list: a leading slot on every row once one row has a picture', () => {
		show('list', true)
		const thumbs = [...document.querySelectorAll('.dv-thumb')]
		expect(thumbs).toHaveLength(2)
		expect(thumbs.filter((t) => t.classList.contains('empty'))).toHaveLength(1)
	})
})
