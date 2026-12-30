/** A YouTube link, as Notion keeps it in a video block. */
export type YouTube = { id: string; start: number }

/** `90`, `90s` or `1h2m3s`, in seconds. */
const seconds = (t: string | null): number => {
	const m = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s?)?$/.exec(t ?? '')
	return m ? Number(m[1] ?? 0) * 3600 + Number(m[2] ?? 0) * 60 + Number(m[3] ?? 0) : 0
}

export function youtubeOf(link: string): YouTube | null {
	if (!URL.canParse(link)) return null
	const url = new URL(link)
	if (!/^https?:$/.test(url.protocol)) return null
	const host = url.hostname.replace(/^(www|m|music)\./, '')
	const path = url.pathname.split('/').filter(Boolean)
	const id = host === 'youtu.be' ? path[0] : host === 'youtube.com' || host === 'youtube-nocookie.com' ? (path[0] === 'watch' ? url.searchParams.get('v') : ['embed', 'shorts', 'live', 'v'].includes(path[0]) ? path[1] : null) : null
	return id && /^[\w-]{11}$/.test(id) ? { id, start: seconds(url.searchParams.get('t') ?? url.searchParams.get('start')) } : null
}

/** Where the player and the still come from. Notion lets the block have both by these addresses (notion/src/index.ts). */
export const PLAYER = 'https://www.youtube-nocookie.com'
export const STILLS = 'https://i.ytimg.com'

export const playerOf = ({ id, start }: YouTube): string => `${PLAYER}/embed/${id}?rel=0&playsinline=1${start ? `&start=${start}` : ''}`
export const stillOf = ({ id }: YouTube): string => `${STILLS}/vi/${id}/hqdefault.jpg`
export const pageOf = ({ id, start }: YouTube): string => `https://www.youtube.com/watch?v=${id}${start ? `&t=${start}s` : ''}`
