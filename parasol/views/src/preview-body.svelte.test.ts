// A preview of a row's page (a gallery card's or a list row's Page content) reads the source's
// `previewBody`, never `body`: a source's `body` may fetch what only an open page needs (the
// bench's books fetch their whole text), and a screen of previews must fetch none of it. A source
// without `previewBody` still previews from `body` (previewBodyOf).
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import { cleanup, render } from '@testing-library/svelte'
import { flushSync } from 'svelte'
import ViewHost from './ViewHost.svelte'
import { MemorySource } from './sources/memory.svelte'
import { makeView, previewBodyOf, type ViewKind } from './core'
import type { Field } from './core/model'
import { loadAll } from './load-all'

beforeAll(loadAll)
afterEach(cleanup)

const FIELDS: Field[] = [{ id: 'name', name: 'Name', type: 'text', primary: true }]
const doc = (text: string) => ({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] })

/** A source whose open page holds more than its preview, and which notes each read. */
class TwoBodies extends MemorySource {
	opened: string[] = []
	body(row: string) {
		this.opened.push(row)
		return doc('The whole book')
	}
	previewBody(_row: string) {
		return doc('Just the summary')
	}
}

function show(kind: ViewKind) {
	const source = new TwoBodies(structuredClone(FIELDS), [
		{ id: 'a', values: { name: 'A' } },
		{ id: 'b', values: { name: 'B' } },
	])
	const view = $state(makeView(source.fields, { kind }))
	if (kind === 'gallery') view.gallery.preview = 'content'
	else view.list = { ...view.list, lines: 3, preview: 'content' }
	render(ViewHost, { source, view })
	flushSync()
	return source
}

describe('a preview of a row’s page', () => {
	it('gallery cards preview previewBody and never read body', () => {
		const source = show('gallery')
		expect(document.body.textContent).toContain('Just the summary')
		expect(document.body.textContent).not.toContain('The whole book')
		expect(source.opened).toEqual([])
	})
	it('list rows preview previewBody and never read body', () => {
		const source = show('list')
		expect(document.body.textContent).toContain('Just the summary')
		expect(source.opened).toEqual([])
	})
	it('a source without previewBody previews its body', () => {
		const s = new MemorySource(structuredClone(FIELDS), [{ id: 'a', values: { name: 'A' } }])
		s.setBody('a', doc('Notes'))
		expect(previewBodyOf(s, 'a')).toEqual(doc('Notes'))
		expect(previewBodyOf({}, 'a')).toBeNull()
	})
})
