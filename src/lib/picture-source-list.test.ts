import { afterEach, describe, expect, it, vi } from 'vitest'
import { memoryKeyStore, setSourceHost, textQuery } from '@parasolui/sources'
import { pictureSourcesFor } from './picture-source-list'

const photo = {
	id: 'abc',
	urls: { raw: 'https://images.unsplash.com/photo-1?ixid=x' },
	links: { html: 'https://unsplash.com/photos/abc', download_location: 'https://api.unsplash.com/photos/abc/download?ixid=x' },
	user: { name: 'Ada Lens', links: { html: 'https://unsplash.com/@ada' } },
}

describe('pictureSourcesFor', () => {
	afterEach(() => vi.unstubAllGlobals())

	it('lists only Commons without an Unsplash key', () => {
		expect(pictureSourcesFor({}).sources.map((s) => s.id)).toEqual(['commons'])
		expect(pictureSourcesFor({ VITE_UNSPLASH_ACCESS_KEY: '  ' }).sources.map((s) => s.id)).toEqual(['commons'])
	})

	it('adds Unsplash after Commons with a key, crediting on the cards', () => {
		const { sources, unsplashKey } = pictureSourcesFor({ VITE_UNSPLASH_ACCESS_KEY: ' k3y ' })
		expect(sources.map((s) => s.id)).toEqual(['commons', 'unsplash'])
		expect(unsplashKey).toBe('k3y')
		const unsplash = sources[1]
		expect(unsplash.credits).toBe('cards')
		expect(unsplash.home).toBe('https://unsplash.com/?utm_source=parasol_writer&utm_medium=referral')
		expect(pictureSourcesFor({ VITE_UNSPLASH_ACCESS_KEY: 'k', VITE_UNSPLASH_APP_NAME: 'my_app' }).sources[1].home).toContain('utm_source=my_app')
	})

	it('sends the app key and credits the photographer with referral links', async () => {
		const fetch = vi.fn(async () => new Response(JSON.stringify([photo]), { headers: { 'content-type': 'application/json' } }))
		vi.stubGlobal('fetch', fetch)
		setSourceHost({ keys: memoryKeyStore({ unsplash: 'k3y' }) })
		const unsplash = pictureSourcesFor({ VITE_UNSPLASH_ACCESS_KEY: 'k3y' }).sources[1]
		const page = await unsplash.search(textQuery(''), 0)
		const [, init] = fetch.mock.calls[0] as unknown as [URL, RequestInit]
		expect((init.headers as Record<string, string>).Authorization).toBe('Client-ID k3y')
		expect(page.items[0].image).toMatch(/^https:\/\/images\.unsplash\.com\//)
		expect(page.items[0].credit).toMatchObject({ text: 'Ada Lens', url: 'https://unsplash.com/@ada?utm_source=parasol_writer&utm_medium=referral' })
	})
})
