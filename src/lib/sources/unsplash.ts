/**
 * Unsplash: free photos, https://unsplash.com/documentation. Writer's own source (the kit ships none). It needs an Access Key (a free
 * Unsplash developer app); the key is sent as `Authorization: Client-ID …`. Unsplash means that
 * key to be used from browsers, and it only reads public photos, so the person's own key can be
 * kept on their device. With no search it shows Unsplash's editorial feed.
 *
 * Unsplash's terms, which this follows:
 * - pictures are shown from Unsplash's own addresses (hotlinked), never copied elsewhere;
 * - using a photo is reported to its `download_location` (`use`);
 * - each photo credits its photographer and Unsplash, linked with the app's name as `utm_source`:
 *   in the picker, under each card (`credits: 'cards'`). A photo set as a background carries no
 *   credit, as Notion's covers don't.
 *
 * A new developer app may make 50 requests an hour; Unsplash answers 403 once those are used.
 */
import { defineSource, PAGE, type SourceItem } from '@parasolui/sources'

const API = 'https://api.unsplash.com'

type UnsplashPhoto = {
	id: string
	width?: number
	height?: number
	description?: string | null
	alt_description?: string | null
	urls: { raw: string; regular?: string; small?: string }
	links?: { html?: string; download_location?: string }
	user?: { name?: string; username?: string; links?: { html?: string } }
}
export type UnsplashSearch = { total: number; total_pages: number; results: UnsplashPhoto[] }

/** `url` with Unsplash's referral parameters, as its terms ask for links back. */
export const withUtm = (url: string, app: string) => {
	const u = new URL(url)
	u.searchParams.set('utm_source', app)
	u.searchParams.set('utm_medium', 'referral')
	return u.href
}

/** A photo's picture at `width`, from its raw address (Unsplash resizes by address). */
export function sized(raw: string, width: number): string {
	const u = new URL(raw)
	u.searchParams.set('w', String(width))
	u.searchParams.set('q', '80')
	u.searchParams.set('fm', 'jpg')
	u.searchParams.set('fit', 'max')
	return u.href
}

/** A photo as an item: a 2400-wide picture, a 600-wide thumbnail, and the photographer's credit. */
export function unsplashItem(p: UnsplashPhoto, app = 'parasol'): SourceItem | null {
	if (!p?.id || !p.urls?.raw) return null
	const page = p.links?.html ? withUtm(p.links.html, app) : undefined
	const who = p.user?.name || p.user?.username
	const title = (p.description || p.alt_description || '').trim()
	return {
		key: p.id,
		title: title ? title[0].toUpperCase() + title.slice(1) : who ? `Photo by ${who}` : 'Photo',
		subtitle: who,
		image: sized(p.urls.raw, 2400),
		thumb: sized(p.urls.raw, 600),
		page,
		credit: {
			text: who ?? 'Unsplash',
			url: p.user?.links?.html ? withUtm(p.user.links.html, app) : withUtm('https://unsplash.com/', app),
			license: 'Unsplash License',
			licenseUrl: 'https://unsplash.com/license',
		},
		file: { width: p.width, height: p.height, type: 'image/jpeg' },
		raw: { download: p.links?.download_location },
	}
}

const items = (list: UnsplashPhoto[], app: string) => list.flatMap((p): SourceItem[] => { const i = unsplashItem(p, app); return i ? [i] : [] })

/** The Unsplash source, crediting `app` (your app's name on Unsplash) in its links back. */
export function unsplashSource(app = 'parasol') {
	return defineSource({
		id: 'unsplash',
		name: 'Unsplash',
		icon: 'lucide:camera',
		group: 'Images',
		desc: 'Free photos from Unsplash’s photographers. Needs a free Unsplash key.',
		gives: ['pictures'],
		hosts: ['api.unsplash.com'],
		headers: { 'Accept-Version': 'v1' },
		noun: 'photo',
		hint: 'Search photos',
		aspect: 1,
		browse: true,
		credits: 'cards',
		home: withUtm('https://unsplash.com/', app),
		auth: {
			send: { header: 'Authorization', prefix: 'Client-ID ' },
			keys: { url: 'https://unsplash.com/oauth/applications', label: 'Unsplash developer apps' },
			steps: [
				{ text: 'Sign in to Unsplash and open your developer apps.', link: { url: 'https://unsplash.com/oauth/applications', label: 'Your apps' } },
				{ text: 'Make a new app and accept the API terms.' },
				{ text: 'Copy its Access Key (not the Secret key) and paste it here.' },
			],
			format: { pattern: /^[A-Za-z0-9_-]{30,}$/, hint: 'An Access Key is a long run of letters, numbers, - and _.' },
			check: `${API}/photos?per_page=1`,
		},
		async search(q, page, { json }) {
			const text = q.text.trim()
			if (!text) {
				const list = await json<UnsplashPhoto[]>(`${API}/photos?page=${page + 1}&per_page=${PAGE}`)
				return { items: items(list, app), more: list.length === PAGE }
			}
			const r = await json<UnsplashSearch>(`${API}/search/photos?query=${encodeURIComponent(text)}&page=${page + 1}&per_page=${PAGE}&content_filter=high`)
			return { items: items(r.results, app), more: page + 1 < r.total_pages, total: r.total }
		},
		async get(key, { json }) {
			const p = await json<UnsplashPhoto | null>(`${API}/photos/${encodeURIComponent(key)}`, { missing: null })
			return p ? unsplashItem(p, app) : null
		},
		async use(item, { json }) {
			const at = (item.raw as { download?: string } | undefined)?.download
			if (at) await json(at)
		},
		// Unsplash says a used-up hourly limit with 403 and plain text; a refused key is 401.
		explain: (status, body) => (status === 403 && body === null ? new Error('Unsplash’s hourly limit for this key is used up. Try again within the hour.') : undefined),
	})
}

export const unsplash = unsplashSource()
