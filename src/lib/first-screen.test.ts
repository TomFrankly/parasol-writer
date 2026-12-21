// The first screen's copy: what a start draws before the database has opened.
import { describe, expect, it } from 'vitest'
import { FIRST_SCREEN_CAP, noteHash, packNote, readFirstScreen, sameNote, writeFirstScreen, type FirstNote } from './first-screen'

const store = () => {
	const kept = new Map<string, string>()
	return { kept, getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string): void => void kept.set(k, v), removeItem: (k: string): void => void kept.delete(k) }
}
const para = (text: string) => ({ type: 'paragraph', content: [{ type: 'text', text }] })
const note = (body: unknown, values: Record<string, unknown> = { name: 'Plan' }): Omit<FirstNote, 'hash' | 'cut'> => ({
	key: 'db/row',
	row: 'row',
	fields: [{ id: 'name', primary: true }],
	values,
	body,
	top: 120,
	back: 'Notes',
	bookmarked: false,
})

describe('the first screen’s copy', () => {
	it('comes back as it was kept', () => {
		const s = store()
		const packed = packNote(note({ type: 'doc', content: [para('One'), para('Two')] }))
		expect(writeFirstScreen(s, 'k', { screen: 'note', note: packed })).toBe(true)
		expect(readFirstScreen(s, 'k')).toEqual({ screen: 'note', note: packed })
	})

	it('is a copy: changing what was drawn from it changes neither the note it was made from nor what is kept', () => {
		const s = store()
		const body = { type: 'doc', content: [para('One')] }
		const values = { name: 'Plan' }
		writeFirstScreen(s, 'k', { screen: 'note', note: packNote(note(body, values)) })
		const drawn = readFirstScreen(s, 'k')!.note
		;(drawn.body as typeof body).content.push(para('Typed into the copy'))
		drawn.values.name = 'Changed'
		expect(body.content).toHaveLength(1)
		expect(values.name).toBe('Plan')
		expect((readFirstScreen(s, 'k')!.note.body as typeof body).content).toHaveLength(1)
	})

	it('cuts a long note to its first blocks, and still knows the whole note by its fingerprint', () => {
		const blocks = Array.from({ length: 400 }, (_, i) => para(`${i} ${'word '.repeat(400)}`))
		const body = { type: 'doc', content: blocks }
		const packed = packNote(note(body))
		expect(packed.cut).toBe(true)
		expect(JSON.stringify(packed).length).toBeLessThanOrEqual(FIRST_SCREEN_CAP)
		const kept = (packed.body as typeof body).content
		expect(kept.length).toBeGreaterThan(10)
		expect(kept).toEqual(blocks.slice(0, kept.length))
		expect(sameNote(packed, { name: 'Plan' }, body)).toBe(true)
	})

	it('keeps a picture’s block but not a picture kept inline', () => {
		const picture = { type: 'image', attrs: { src: `data:image/png;base64,${'A'.repeat(500_000)}`, width: 640, height: 480 } }
		const packed = packNote(note({ type: 'doc', content: [para('Before'), picture, para('After')] }, { name: 'Plan', cover: 'data:image/png;base64,AAAA' }))
		expect(packed.cut).toBeUndefined()
		expect((packed.body as { content: unknown[] }).content[1]).toEqual({ type: 'image', attrs: { src: '', width: 640, height: 480 } })
		expect(packed.values.cover).toBe('')
	})

	it('keeps each picture’s size, and reads a size that makes no sense as unknown', () => {
		const s = store()
		const packed = { ...packNote(note({ type: 'doc', content: [para('One')] })), pictures: [[4032, 3024], null] as ([number, number] | null)[] }
		writeFirstScreen(s, 'k', { screen: 'note', note: packed })
		expect(readFirstScreen(s, 'k')?.note.pictures).toEqual([[4032, 3024], null])
		s.kept.set('k', s.kept.get('k')!.replace('[4032,3024]', '[0,"x"]'))
		expect(readFirstScreen(s, 'k')?.note.pictures).toEqual([null, null])
	})

	it('tells a note changed since from the same note', () => {
		const body = { type: 'doc', content: [para('One')] }
		const packed = packNote(note(body))
		expect(sameNote(packed, { name: 'Plan' }, body)).toBe(true)
		expect(sameNote(packed, { name: 'Plan' }, { type: 'doc', content: [para('One, edited elsewhere')] })).toBe(false)
		expect(sameNote(packed, { name: 'Renamed' }, body)).toBe(false)
		expect(noteHash({ name: 'Plan' }, null)).not.toBe(packed.hash)
	})

	it('reads nothing from a broken copy, another version’s, or none', () => {
		const s = store()
		expect(readFirstScreen(s, 'k')).toBeNull()
		expect(readFirstScreen(null, 'k')).toBeNull()
		s.setItem('k', '{not json')
		expect(readFirstScreen(s, 'k')).toBeNull()
		s.setItem('k', JSON.stringify({ v: 0, screen: 'note', note: packNote(note(null)) }))
		expect(readFirstScreen(s, 'k')).toBeNull()
		s.setItem('k', JSON.stringify({ v: 1, screen: 'note', note: { key: 'db/row' } }))
		expect(readFirstScreen(s, 'k')).toBeNull()
		s.setItem('k', JSON.stringify({ v: 1, screen: 'home', home: {} }))
		expect(readFirstScreen(s, 'k')).toBeNull()
	})

	it('forgets the copy when storage is full, rather than leave an old note’s', () => {
		const s = store()
		writeFirstScreen(s, 'k', { screen: 'note', note: packNote(note(null)) })
		const full = { ...s, setItem: (): void => { throw new Error('QuotaExceededError') } }
		expect(writeFirstScreen(full, 'k', { screen: 'note', note: packNote(note({ type: 'doc', content: [para('New')] })) })).toBe(false)
		expect(readFirstScreen(s, 'k')).toBeNull()
		expect(writeFirstScreen(s, 'k', null)).toBe(true)
	})
})
