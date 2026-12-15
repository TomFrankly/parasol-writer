// The plugin core: requests only to declared hosts, no cookies, keys added by the core and never
// leaked in errors, plain-language failures, and every result cleaned.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { defineSource, hostAllowed, HostError, KeyError, listSource, setSourceHost, REPLY_MAX } from './plugin'
import { memoryKeyStore } from './keys'
import { setSources, sourcesThatGive, allSources } from './registry'
import { textQuery } from './model'

const reply = (body: unknown, init: ResponseInit = {}) => new Response(typeof body === 'string' ? body : JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' }, ...init })

function source(over: Partial<Parameters<typeof defineSource>[0]> = {}) {
	return defineSource({
		id: 'films',
		name: 'Films',
		icon: 'lucide:film',
		gives: ['pictures', 'items'],
		hosts: ['api.films.test'],
		search: async (q, _p, ctx) => ctx.json(`https://api.films.test/search?q=${encodeURIComponent(q.text)}`),
		...over,
	})
}

afterEach(() => {
	vi.unstubAllGlobals()
	setSourceHost({ keys: memoryKeyStore(), relay: undefined, notify: undefined })
})

describe('hosts', () => {
	it('matches exact hosts and *. subdomains only', () => {
		expect(hostAllowed('api.films.test', ['api.films.test'])).toBe(true)
		expect(hostAllowed('evil.test', ['api.films.test'])).toBe(false)
		expect(hostAllowed('a.cdn.test', ['*.cdn.test'])).toBe(true)
		expect(hostAllowed('cdn.test', ['*.cdn.test'])).toBe(false)
		expect(hostAllowed('evilcdn.test', ['*.cdn.test'])).toBe(false)
	})
	it('refuses a host the plugin didn’t declare, and plain http', async () => {
		const f = vi.fn()
		vi.stubGlobal('fetch', f)
		await expect(source({ search: async (_q, _p, ctx) => ctx.json('https://elsewhere.test/x') }).search(textQuery(''), 0)).rejects.toBeInstanceOf(HostError)
		await expect(source({ search: async (_q, _p, ctx) => ctx.json('http://api.films.test/x') }).search(textQuery(''), 0)).rejects.toBeInstanceOf(HostError)
		expect(f).not.toHaveBeenCalled()
	})
})

describe('requests', () => {
	it('send no cookies and no referrer, and clean every result', async () => {
		const f = vi.fn(async () => reply({ items: [{ key: 1, title: '<b>Alien</b>', image: 'javascript:x', thumb: 'https://img.films.test/a.jpg' }, { key: 2 }], more: true }))
		vi.stubGlobal('fetch', f)
		const page = await source().search(textQuery('alien'), 0)
		expect(page).toEqual({ items: [{ key: '1', title: 'Alien', thumb: 'https://img.films.test/a.jpg' }], more: true })
		const init = (f.mock.calls[0] as unknown as [URL, RequestInit])[1]
		expect(init.credentials).toBe('omit')
		expect(init.referrerPolicy).toBe('no-referrer')
	})
	it('refuses a reply that isn’t JSON or is too big', async () => {
		vi.stubGlobal('fetch', async () => reply('<html>nope</html>', { headers: { 'content-type': 'text/html' } }))
		await expect(source().search(textQuery(''), 0)).rejects.toThrow('wasn’t data')
		vi.stubGlobal('fetch', async () => reply('{}', { headers: { 'content-length': String(REPLY_MAX + 1) } }))
		await expect(source().search(textQuery(''), 0)).rejects.toThrow('too big')
	})
	it('says a 429 plainly and tells the app once', async () => {
		const notify = vi.fn()
		setSourceHost({ notify })
		vi.stubGlobal('fetch', async () => reply({}, { status: 429, headers: { 'retry-after': '240' } }))
		await expect(source().search(textQuery(''), 0)).rejects.toThrow('Films is limiting requests. Try again in about 4 minutes.')
		expect(notify).toHaveBeenCalledWith('Films', expect.stringContaining('limiting'))
	})
	it('sends a proxy source through the app’s relay, or says it can’t', async () => {
		const s = source({ proxy: true })
		await expect(s.search(textQuery(''), 0)).rejects.toThrow('server')
		const relay = vi.fn(async () => reply({ items: [], more: false }))
		setSourceHost({ relay })
		await s.search(textQuery('x'), 0)
		expect(relay).toHaveBeenCalledWith(expect.objectContaining({ url: 'https://api.films.test/search?q=x', method: 'GET' }))
	})
})

describe('keys', () => {
	const auth = { send: { query: 'api_key' }, keys: { url: 'https://films.test/keys', label: 'Keys' }, steps: [] as { text: string }[], check: 'https://api.films.test/ok' }
	it('asks for a key when there is none', async () => {
		await expect(source({ auth }).search(textQuery(''), 0)).rejects.toBeInstanceOf(KeyError)
	})
	it('adds the key, and keeps it out of errors', async () => {
		setSourceHost({ keys: memoryKeyStore({ films: 'SECRET' }) })
		const f = vi.fn(async (u: URL) => {
			throw new Error(`failed: ${u.href}`)
		})
		vi.stubGlobal('fetch', f)
		const err = await source({ auth }).search(textQuery('x'), 0).catch((e: Error) => e)
		expect((f.mock.calls[0] as unknown as [URL])[0].searchParams.get('api_key')).toBe('SECRET')
		expect(String(err)).not.toContain('SECRET')
	})
	it('says a refused key', async () => {
		setSourceHost({ keys: memoryKeyStore({ films: 'BAD' }) })
		vi.stubGlobal('fetch', async () => reply({}, { status: 401 }))
		await expect(source({ auth }).search(textQuery(''), 0)).rejects.toMatchObject({ reason: 'refused' })
	})
})

describe('listSource and the app’s list', () => {
	const samples = listSource({ id: 's', name: 'Samples', icon: 'lucide:image', items: [{ key: 'a', title: 'Dunes', image: 'data:image/svg+xml,%3Csvg%3E' }, { key: 'b', title: 'Harbor', credit: { text: 'Ann' } }] })
	it('searches titles and credits as you type, keeping its own data: pictures', async () => {
		expect(samples.local).toBe(true)
		expect((await samples.search(textQuery(''), 0)).items.length).toBe(2)
		expect((await samples.search(textQuery('dun'), 0)).items[0].image).toMatch(/^data:image/)
		expect((await samples.search(textQuery('ann'), 0)).items.map((i) => i.key)).toEqual(['b'])
	})
	it('gives each part of the UI the sources that fit it', () => {
		const films = source({ gives: ['items'] })
		setSources([samples, films])
		expect(allSources().length).toBe(2)
		expect(sourcesThatGive('pictures').map((s) => s.id)).toEqual(['s'])
		setSources([])
	})
})
