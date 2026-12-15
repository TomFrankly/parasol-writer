// A clip (a video file) as a picture value: cells and cards show its still and its length, and never
// make a <video> (a gallery of clips would otherwise fetch every clip at open). The still names the
// clip for the lightbox, which plays it.
import '@testing-library/jest-dom/vitest'
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import { cleanup, render, screen } from '@testing-library/svelte'
import ViewHost from './ViewHost.svelte'
import { MemorySource } from './sources/memory.svelte'
import { makeView, type ViewKind } from './core'
import type { Field, Value } from './core/model'
import { loadAll } from './load-all'

beforeAll(loadAll)
afterEach(cleanup)

const FIELDS: Field[] = [
	{ id: 'name', name: 'Name', type: 'text', primary: true },
	{ id: 'clip', name: 'Clip', type: 'image' },
]
const CLIP = { src: '/media/a.mp4', type: 'video/mp4', thumb: '/media/a-thumb.jpg', poster: '/media/a.jpg', duration: 75 }

function show(kind: ViewKind, clip: Value = CLIP) {
	const source = new MemorySource(structuredClone(FIELDS), [{ id: 'a', values: { name: 'A', clip } }])
	const view = $state(makeView(source.fields, { kind }))
	view.gallery.cover = 'clip'
	render(ViewHost, { source, view })
}

describe('a clip in a data view', () => {
	it('table: its still and length, no player', () => {
		show('table')
		expect(document.querySelector('video')).toBeNull()
		const img = document.querySelector<HTMLImageElement>('.dv-clip img')!
		expect(img.getAttribute('src')).toBe('/media/a-thumb.jpg')
		expect(img.dataset.lightboxVideo).toBe('/media/a.mp4')
		expect(img.dataset.lightboxSrc).toBe('/media/a.jpg')
		expect(screen.getAllByTestId('clip-length')[0]).toHaveTextContent('1:15')
	})
	it('table: a clip with no still shows an empty slot, never the clip as an image', () => {
		show('table', { src: '/media/b.mp4' })
		expect(document.querySelector('video')).toBeNull()
		expect([...document.querySelectorAll('img')].some((i) => i.getAttribute('src')?.endsWith('.mp4'))).toBe(false)
	})
	it('gallery: the cover is the still, marked as a clip with its length, no player', () => {
		show('gallery')
		expect(document.querySelector('video')).toBeNull()
		const card = document.querySelector<HTMLElement>('[data-testid=card][data-clip]')!
		expect(card.querySelector('.parasol-record-card-cover img')?.getAttribute('src')).toBe('/media/a-thumb.jpg')
		// Drawn by CSS from these, so a card makes no extra elements.
		expect(card.dataset.clipLength).toBe('1:15')
		expect(card.style.getPropertyValue('--dv-clip-length')).toContain('1:15')
	})
})
