import { previewText } from '@parasolui/editor/preview-json'
import { expect, it } from 'vitest'
import { blocksOf } from '../../../src/lib/blocks/page-store'
import { opens, pdfOf, videoOf } from './kept'
import type { Cache } from './cache'
import { changeFor } from './change'
import { NoteTexts } from './note-texts'
import type { Bodies } from './types'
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

const FILE = 'https://prod-files-secure.s3.us-west-2.amazonaws.com/space/file/Report%20Q3.pdf'
const SIGNED = `${FILE}?X-Amz-Date=20261229T120000Z&amp;X-Amz-Expires=3600&amp;X-Amz-Signature=abc`
const at = (time: string) => Date.parse(`2026-12-29T${time}Z`)

it('finds a PDF, with its caption', () => {
	expect(pdfOf(read(`<pdf source="${SIGNED}">\nThe report\n</pdf>`))).toEqual({ source: SIGNED.replaceAll('&amp;', '&'), caption: 'The report' })
	expect(pdfOf(read(`<pdf source="${FILE}"></pdf>`))).toEqual({ source: FILE, caption: '' })
	expect(pdfOf(read(`<file source="${FILE}"></file>`))).toBeNull()
})
it('reads a PDF by its name, not its address, in previews and search', async () => {
	const markdown = `Before.\n\n<pdf source="${SIGNED}"></pdf>\n\n<video src="https://vimeo.com/76979871"></video>\n\nAfter.`
	expect(previewText(readNotion(markdown).doc)).toBe('Before. Report Q3.pdf After.')
	expect(blocksOf(readNotion(markdown).doc).map((b) => b.text).join('|')).not.toContain('https')
	const bodies = { read: async () => ({ markdown, truncated: false, warnings: [] as string[] }) } as unknown as Bodies
	const texts = new NoteTexts(bodies, { keepText: () => {} } as unknown as Cache, () => {}, () => null, () => {})
	await texts.read('ab-cd')
	expect(texts.heads.get('ab-cd')?.words).toBe('Before.\nReport Q3.pdf\nAfter.')
})
it('knows when a file’s address has run out', () => {
	const source = SIGNED.replaceAll('&amp;', '&')
	expect(opens(source, at('12:30:00'))).toBe(true)
	expect(opens(source, at('12:59:30'))).toBe(false)
	expect(opens(`${FILE}?X-Amz-Signature=abc`)).toBe(false)
	expect(opens(FILE)).toBe(true)
	expect(opens('javascript:alert(1)')).toBe(false)
})
it('sends a PDF as it was read: edited round, and moved', () => {
	const pdf = `<pdf source="${SIGNED}" color="blue">\nThe **report**\n</pdf>`
	const { doc, pieces } = readNotion(`Before.\n\n${pdf}\n\nAfter.`)
	const [before, file, after] = doc.content!
	const text = (content: typeof doc.content) => writeNotion({ type: 'doc', content }, pieces).map((p) => p.text)
	const changed = { type: 'paragraph', content: [{ type: 'text', text: 'Changed.' }] }
	expect(text([changed, file, after])).toEqual(['Changed.', pdf, 'After.'])
	expect(text([before, file, changed])).toEqual(['Before.', pdf, 'Changed.'])
	expect(text([before, after, file])).toEqual(['Before.', 'After.', pdf])
	expect(text([file, before, after])).toEqual([pdf, 'Before.', 'After.'])
	expect(JSON.stringify(changeFor(['Before.', pdf, 'After.'], ['Changed.', pdf, 'After.']))).not.toContain('<pdf')
})

it('asks Notion for a new address when a PDF’s has run out, wherever in the note it is', async () => {
	let now = `<toggle>\nMore\n\n<pdf source="${SIGNED}"></pdf>\n</toggle>`
	const bodies = { read: async () => ({ markdown: now, truncated: false, warnings: [] as string[] }) } as unknown as Bodies
	const texts = new NoteTexts(bodies, { keepText: () => {} } as unknown as Cache, () => {}, () => null, () => {})
	await texts.read('ab-cd')
	now = now.replace('Signature=abc', 'Signature=new')
	expect(await texts.fresh(SIGNED.replaceAll('&amp;', '&'))).toContain('Signature=new')
	expect(await texts.fresh(`${FILE}x`)).toBeNull()
	now = 'The PDF is gone.'
	expect(await texts.fresh(FILE)).toBeNull()
	expect(texts.holding(FILE)).toBe('ab-cd')
})
