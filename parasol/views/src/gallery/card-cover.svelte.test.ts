// The app's own card cover (ViewHost's `cardCover`): it takes the picture's place on gallery and
// board cards while the view shows a picture preview, gets the card's own picture to draw for the
// rest (lazy, with its width and height), and isn't drawn when the preview is off. Without it the
// card's picture is still lazy and holds its shape when the value says its size, and its cover is
// the picture's main color until it loads.
import '@testing-library/jest-dom/vitest'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/svelte'
import ViewHost from '../ViewHost.svelte'
import CardCoverFixture from './CardCoverFixture.test.svelte'
import { MemorySource } from '../sources/memory.svelte'
import { makeView, type ViewKind } from '../core'
import type { Field } from '../core/model'
import { loadAll } from '../load-all'

beforeAll(loadAll)
afterEach(cleanup)

const FIELDS: Field[] = [
	{ id: 'name', name: 'Name', type: 'text', primary: true },
	{ id: 'pic', name: 'Picture', type: 'image' },
]
const PNG = 'data:image/png;base64,iVBORw0KGgo='

function setup(kind: ViewKind = 'gallery', masonry = false) {
	const source = new MemorySource(structuredClone(FIELDS), [
		{ id: 'a', values: { name: 'A', pic: { src: PNG, width: 640, height: 480 } } },
		{ id: 'b', values: { name: 'B', pic: null } },
	])
	const view = $state(makeView(source.fields, { kind }))
	view.gallery.cover = 'pic'
	view.gallery.masonry = masonry
	return { source, view }
}
const card = (id: string) => document.querySelector<HTMLElement>(`[data-testid="card"][data-row-id="${id}"]`)!

describe('card cover', () => {
	it('draws a lazy picture with its size without an app cover', () => {
		render(ViewHost, setup())
		const img = card('a').querySelector('img')!
		expect(img).toHaveAttribute('loading', 'lazy')
		expect(img).toHaveAttribute('width', '640')
		expect(img).toHaveAttribute('height', '480')
	})

	it('draws the picture’s small copy (Picture.thumb) when it has one', () => {
		const s = setup()
		s.source.write([{ row: 'a', field: 'pic', value: { src: PNG, thumb: `${PNG}#thumb`, width: 640, height: 480 } }])
		render(ViewHost, s)
		expect(card('a').querySelector('img')).toHaveAttribute('src', `${PNG}#thumb`)
	})

	it('fills a card’s cover with its picture’s color until the picture loads, on a gallery and a board', async () => {
		for (const kind of ['gallery', 'board'] as const) {
			const s = setup(kind)
			s.source.write([{ row: 'a', field: 'pic', value: { src: PNG, width: 640, height: 480, color: '#8a7560' } }])
			render(ViewHost, s)
			const cover = card('a').querySelector<HTMLElement>('.parasol-record-card-cover')!
			expect(cover.style.backgroundColor).toBe('rgb(138, 117, 96)')
			await fireEvent.load(cover.querySelector('img')!)
			await vi.waitFor(() => expect(cover.style.backgroundColor).toBe(''))
			cleanup()
		}
	})

	it('leaves the color off a card whose app cover draws something else', () => {
		const s = setup()
		s.source.write([{ row: 'b', field: 'pic', value: { src: PNG, color: '#8a7560' } }])
		render(CardCoverFixture, { ...s, players: ['b'] })
		const cover = card('b').querySelector<HTMLElement>('.parasol-record-card-cover')!
		expect(cover.style.backgroundColor).toBe('')
		expect(cover.hasAttribute('data-placeholder')).toBe(false)
	})

	it('puts the app’s player in place of the picture, and the picture on the other cards', () => {
		render(CardCoverFixture, { ...setup(), players: ['b'] })
		expect(card('b').querySelector('[data-testid="player"]')).not.toBeNull()
		expect(card('a').querySelector('[data-testid="player"]')).toBeNull()
		const img = card('a').querySelector('.parasol-record-card-cover img')!
		expect(img).toHaveAttribute('width', '640')
	})

	it('draws it on a board’s cards and says the card keeps its own height in masonry', () => {
		render(CardCoverFixture, { ...setup('board'), players: ['a'] })
		expect(card('a').querySelector('[data-testid="player"]')).not.toBeNull()
		cleanup()
		render(CardCoverFixture, { ...setup('gallery', true), players: ['b'] })
		expect(screen.getByTestId('player')).toHaveAttribute('data-own', 'true')
	})

	it('keeps an empty cover box on a gallery card with no picture, so the grid lines up, and draws none on a board or Masonry card', () => {
		render(ViewHost, setup())
		expect(card('b').querySelector('.parasol-record-card-cover')).not.toBeNull()
		cleanup()
		render(ViewHost, setup('board'))
		expect(card('a').querySelector('.parasol-record-card-cover')).not.toBeNull()
		expect(card('b').querySelector('.parasol-record-card-cover')).toBeNull()
		cleanup()
		render(ViewHost, setup('gallery', true))
		expect(card('a').querySelector('.parasol-record-card-cover')).not.toBeNull()
		expect(card('b').querySelector('.parasol-record-card-cover')).toBeNull()
	})

	it('draws no cover when the view’s card preview is off', () => {
		const s = setup()
		s.view.gallery.cover = null
		render(CardCoverFixture, { ...s, players: ['a', 'b'] })
		expect(screen.queryAllByTestId('player')).toHaveLength(0)
	})
})
