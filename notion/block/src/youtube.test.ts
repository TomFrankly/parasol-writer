import { describe, expect, it } from 'vitest'
import { pageOf, playerOf, youtubeOf } from './youtube'

const ID = 'aqz-KE-bpKQ'

describe('YouTube links', () => {
	it.each([`https://www.youtube.com/watch?v=${ID}`, `https://youtube.com/watch?app=desktop&v=${ID}`, `https://m.youtube.com/watch?v=${ID}`, `https://youtu.be/${ID}?si=abc`, `https://www.youtube.com/embed/${ID}`, `https://www.youtube.com/shorts/${ID}`, `https://www.youtube.com/live/${ID}`, `https://www.youtube-nocookie.com/embed/${ID}`])('reads %s', (link) => {
		expect(youtubeOf(link)).toEqual({ id: ID, start: 0 })
	})
	it.each([['t=90', 90], ['t=90s', 90], ['t=1h2m3s', 3723], ['start=12', 12], ['t=soon', 0]])('starts at %s', (at, start) => {
		expect(youtubeOf(`https://youtu.be/${ID}?${at}`)).toEqual({ id: ID, start })
	})
	it.each(['', 'clip.mp4', 'https://vimeo.com/76979871', 'https://www.youtube.com/@channel', 'https://www.youtube.com/watch?v=short', `https://youtube.com.example/watch?v=${ID}`, `https://notyoutube.com/watch?v=${ID}`, `javascript:alert("youtu.be/${ID}")`])('leaves %s', (link) => {
		expect(youtubeOf(link)).toBeNull()
	})
	it('plays and opens at the same place', () => {
		expect(playerOf({ id: ID, start: 90 })).toBe(`https://www.youtube-nocookie.com/embed/${ID}?rel=0&playsinline=1&start=90`)
		expect(pageOf({ id: ID, start: 90 })).toBe(`https://www.youtube.com/watch?v=${ID}&t=90s`)
	})
})
