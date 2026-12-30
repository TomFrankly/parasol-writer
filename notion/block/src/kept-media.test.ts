import { expect, it } from 'vitest'
import { videoOf } from './kept-video'
import { readNotion, writeNotion } from './notion-text'

const LINK = 'https://www.youtube.com/watch?v=aqz-KE-bpKQ'
const read = (piece: string) => readNotion(piece).doc.content![0]

it('finds a YouTube video, with its caption', () => {
	expect(videoOf(read(`<video source="${LINK}" color="blue">\nBig Buck Bunny\n</video>`))).toEqual({ video: { id: 'aqz-KE-bpKQ', start: 0 }, caption: 'Big Buck Bunny' })
	expect(videoOf(read(`<video source="${LINK}&amp;t=90s"></video>`))).toEqual({ video: { id: 'aqz-KE-bpKQ', start: 90 }, caption: '' })
})
it('leaves every other block as it was', () => {
	for (const piece of ['<video source="https://vimeo.com/76979871"></video>', '<video source="https://files.example/a.mp4"></video>', `<bookmark url="${LINK}"></bookmark>`, 'A paragraph']) expect(videoOf(read(piece))).toBeNull()
})
it('goes back to Notion as it was read, caption and color too', () => {
	const piece = `<video source="${LINK}" color="blue">\nBig **Buck** Bunny\n</video>`
	const { doc } = readNotion(`Before.\n\n${piece}\n\nAfter.`)
	doc.content![0] = { type: 'paragraph', content: [{ type: 'text', text: 'Changed.' }] }
	expect(writeNotion(doc).map((p) => p.text)).toEqual(['Changed.', piece, 'After.'])
})
