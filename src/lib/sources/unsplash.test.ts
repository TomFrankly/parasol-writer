import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { KeyError, memoryKeyStore, setSourceHost, textQuery } from '@parasolui/sources'
import { unsplash, unsplashItem, unsplashSource } from './unsplash'

const RAW = 'https://images.unsplash.com/photo-1?ixid=abc'
const photo = (id: string, extra: Record<string, unknown> = {}) => ({
	id,
	width: 6000,
	height: 4000,
	description: null as string | null,
	alt_description: 'a lighthouse on a cliff',
	urls: { raw: RAW },
	links: { html: `https://unsplash.com/photos/${id}`, download_location: `https://api.unsplash.com/photos/${id}/download?ixid=abc` },
	user: { name: 'Ann Lee', username: 'annlee', links: { html: 'https://unsplash.com/@annlee' } },
	...extra,
})

/** Stubs fetch with `answer` for each address, keeping what was asked and with which headers. */
function api(answer: (u: URL) => unknown) {
	const asked: { url: URL; headers: Record<string, string> }[] = []
	vi.stubGlobal(
		'fetch',
		vi.fn(async (url: URL, init: RequestInit) => {
			asked.push({ url: new URL(url), headers: init.headers as Record<string, string> })
			const reply = answer(new URL(url))
			return reply instanceof Response ? reply : new Response(JSON.stringify(reply))
		}),
	)
	return asked
}

beforeEach(() => setSourceHost({ keys: memoryKeyStore({ unsplash: 'k'.repeat(43) }) }))
afterEach(() => vi.unstubAllGlobals())

describe('Unsplash source', () => {
	it('reads a photo with sized pictures and a credit that links back with the app’s name', () => {
		const item = unsplashItem(photo('p1'), 'my_app')!
		expect(item).toMatchObject({ key: 'p1', title: 'A lighthouse on a cliff', subtitle: 'Ann Lee', file: { width: 6000, height: 4000 } })
		expect(new URL(item.image!).searchParams.get('w')).toBe('2400')
		expect(new URL(item.thumb!).searchParams.get('ixid')).toBe('abc')
		expect(item.page).toBe('https://unsplash.com/photos/p1?utm_source=my_app&utm_medium=referral')
		expect(item.credit).toEqual({ text: 'Ann Lee', url: 'https://unsplash.com/@annlee?utm_source=my_app&utm_medium=referral', license: 'Unsplash License', licenseUrl: 'https://unsplash.com/license' })
		expect(unsplashItem(photo('p2', { alt_description: null }))!.title).toBe('Photo by Ann Lee')
		expect(unsplashItem(photo('p3', { urls: {} }))).toBeNull()
	})

	it('browses the editorial feed and searches with the key in its header', async () => {
		const asked = api((u) => (u.pathname === '/photos' ? Array.from({ length: 24 }, (_, i) => photo(`f${i}`)) : { total: 30, total_pages: 2, results: [photo('s1')] }))
		const feed = await unsplash.search(textQuery(''), 0)
		expect(feed).toMatchObject({ more: true })
		expect(feed.items).toHaveLength(24)
		expect(asked[0].headers.Authorization).toBe(`Client-ID ${'k'.repeat(43)}`)
		expect(asked[0].url.searchParams.get('client_id')).toBeNull()
		const found = await unsplash.search(textQuery(' lighthouse '), 1)
		expect(Object.fromEntries(asked[1].url.searchParams)).toMatchObject({ query: 'lighthouse', page: '2', content_filter: 'high' })
		expect(found).toMatchObject({ more: false, total: 30 })
	})

	it('reports a used photo to its download address', async () => {
		const asked = api(() => ({ url: 'https://images.unsplash.com/x' }))
		const item = unsplashItem(photo('p1'))!
		expect(await unsplash.use!(item)).toMatchObject({ key: 'p1', image: item.image })
		expect(asked[0].url.pathname).toBe('/photos/p1/download')
	})

	it('asks for a key when there is none, and says a refused key or a used-up hour plainly', async () => {
		setSourceHost({ keys: memoryKeyStore(), keysAt: undefined })
		await expect(unsplashSource().search(textQuery(''), 0)).rejects.toBeInstanceOf(KeyError)
		setSourceHost({ keys: memoryKeyStore({ unsplash: 'bad'.repeat(12) }) })
		api(() => new Response('{"errors":["OAuth error: The access token is invalid"]}', { status: 401 }))
		await expect(unsplash.search(textQuery('x'), 0)).rejects.toMatchObject({ name: 'KeyError', reason: 'refused' })
		api(() => new Response('Rate Limit Exceeded', { status: 403 }))
		await expect(unsplash.search(textQuery('x'), 0)).rejects.toThrow(/hourly limit/)
	})
})
