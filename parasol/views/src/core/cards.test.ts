// Cards' options (core/view.ts): what sits on top of a card, how much of a page it shows, the
// title hidden on cards only, and how a row's page opens.
import { describe, expect, it } from 'vitest'
import { FIELDS } from '../sample/features'
import { cardPreview, hidesTitle, makeView, openIn, openTip, previewLength, setAllHidden, shownCover, shownFields } from './view'

const fields = structuredClone(FIELDS)

describe('card options', () => {
	it('previews a picture property, the page, or the page’s first picture', () => {
		const v = makeView(fields, { kind: 'gallery' })
		expect(cardPreview(v)).toEqual({ kind: 'field', field: 'picture' })
		expect(shownCover(v)).toBe('picture')
		v.gallery.preview = 'content'
		expect(cardPreview(v)).toEqual({ kind: 'content' })
		// The picture property isn't on top, so it isn't left out of the card's lines.
		expect(shownCover(v)).toBeNull()
		v.gallery.preview = undefined
		v.gallery.cover = null
		expect(cardPreview(v)).toEqual({ kind: 'none' })
	})

	it('cuts a page at a height or after some blocks, Medium unless set', () => {
		const v = makeView(fields, { kind: 'gallery' })
		expect(previewLength(v)).toMatchObject({ value: 'm', px: 200 })
		v.gallery.length = 'b5'
		expect(previewLength(v)).toMatchObject({ blocks: 5 })
		v.gallery.length = 'all'
		expect(previewLength(v).px ?? previewLength(v).blocks).toBeUndefined()
	})

	it('hides the title with everything else on cards, never in a table or a list', () => {
		for (const kind of ['gallery', 'board', 'table', 'list'] as const) {
			const v = makeView(fields, { kind })
			setAllHidden(v, fields, true)
			const shown = shownFields(v, fields).map((f) => f.id)
			expect(shown, kind).toEqual(hidesTitle(v) ? [] : ['feature'])
			// The same settings in a table still show the title.
			v.kind = 'table'
			expect(shownFields(v, fields).map((f) => f.id)).toEqual(['feature'])
		}
	})

	it('opens pages in a side peek unless the view says otherwise', () => {
		const v = makeView(fields)
		expect(openIn(v)).toBe('side')
		expect(openTip(v)).toBe('Open in side peek')
		v.openIn = 'center'
		expect(openTip(v)).toBe('Open in center peek')
		v.openIn = 'page'
		expect(openTip(v)).toBe('Open as full page')
	})
})

describe('opening a row', () => {
	it('opens as the view says, and a step keeps how the open page shows', async () => {
		const { ViewModel } = await import('../view-model.svelte')
		const { MemorySource } = await import('../sources/memory.svelte')
		const { sampleRows } = await import('../sample/features')
		const vm = new ViewModel(new MemorySource(structuredClone(FIELDS), sampleRows()), makeView(structuredClone(FIELDS), { openIn: 'center' }))
		vm.open('f1')
		expect(vm.openAs).toBe('center')
		vm.open('f1', 'page')
		vm.step(1)
		expect([vm.opened, vm.openAs]).toEqual(['f2', 'page'])
		vm.close()
		vm.open('f3')
		expect(vm.openAs).toBe('center')
	})
})
