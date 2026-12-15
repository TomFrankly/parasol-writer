import { afterEach, describe, expect, it, vi } from 'vitest'
import { aicItem, aicSearchUrl, chicago, type AicArtwork } from './chicago'
import { PAGE } from '../core'

/** Answers each fetched address with `answer`, keeping every address asked for (the API sends CORS, so no relay). */
function api(answer: (u: URL) => unknown) {
	const asked: URL[] = []
	vi.stubGlobal(
		'fetch',
		vi.fn(async (input: RequestInfo | URL) => {
			const u = new URL(String(input instanceof Request ? input.url : input))
			asked.push(u)
			return new Response(JSON.stringify(answer(u)), { headers: { 'content-type': 'application/json' } })
		}),
	)
	return asked
}
afterEach(() => vi.unstubAllGlobals())

const art = (id: number, extra: Partial<AicArtwork> = {}): AicArtwork => ({ id, title: `Work ${id}`, image_id: `img-${id}`, artist_title: 'Claude Monet', date_display: '1890', is_public_domain: true, ...extra })
const paramsOf = (u: URL) => JSON.parse(u.searchParams.get('params')!)

describe('Art Institute of Chicago', () => {
	it('makes an item of a public-domain work with a picture, at IIIF sizes, credited CC0', () => {
		const item = aicItem(art(7, { thumbnail: { width: 3000, height: 2000 } }))!
		expect(item).toMatchObject({ key: '7', title: 'Work 7', subtitle: 'Claude Monet · 1890', page: 'https://www.artic.edu/artworks/7', credit: { license: 'CC0' }, file: { width: 3000, height: 2000 } })
		expect(item.thumb).toBe('https://www.artic.edu/iiif/2/img-7/full/400,/0/default.jpg')
		expect(item.image).toBe('https://www.artic.edu/iiif/2/img-7/full/1686,/0/default.jpg')
		expect(item.backup).toBe('https://www.artic.edu/iiif/2/img-7/full/843,/0/default.jpg')
	})
	it('leaves out works with no picture or under copyright', () => {
		expect(aicItem(art(1, { image_id: null }))).toBeNull()
		expect(aicItem(art(2, { is_public_domain: false }))).toBeNull()
	})
	it('shows highlights with nothing typed, and searches every public-domain work by text', () => {
		const empty = paramsOf(new URL(aicSearchUrl({ text: '', filters: {} }, 0)))
		expect(empty.q).toBeUndefined()
		expect(empty.query.bool.filter).toContainEqual({ term: { is_boosted: true } })
		const typed = paramsOf(new URL(aicSearchUrl({ text: ' monet ', filters: { type: ['painting'] } }, 2)))
		expect(typed.q).toBe('monet')
		expect(typed.from).toBe(2 * PAGE)
		expect(typed.query.bool.filter).toContainEqual({ term: { is_public_domain: true } })
		expect(typed.query.bool.filter).toContainEqual({ terms: { 'classification_titles.keyword': ['painting'] } })
		expect(typed.query.bool.filter).not.toContainEqual({ term: { is_boosted: true } })
	})
	it('pages to the API’s 1,000th result and no further', async () => {
		api(() => ({ pagination: { total: 5000 }, data: [art(1), art(2, { image_id: null })] }))
		const first = await chicago.search({ text: 'sea', filters: {} }, 0)
		expect(first.items.map((i) => i.key)).toEqual(['1'])
		expect(first.more).toBe(true)
		const last = await chicago.search({ text: 'sea', filters: {} }, Math.ceil(1000 / PAGE) - 1)
		expect(last.more).toBe(false)
	})
})
