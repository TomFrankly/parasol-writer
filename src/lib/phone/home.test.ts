import { describe, expect, test } from 'vitest'
import { BACK_TO_NOTE_MS, ago, blockTexts, captureFolder, captureTitle, dayLine, firstLine, greeting, searchNotes, startsOn } from './home'

const at = (h: number, m = 0) => new Date(2026, 11, 21, h, m)
const p = (text: string) => ({ type: 'paragraph', content: [{ type: 'text', text }] })

describe('what Home says', () => {
	test('the date and the greeting', () => {
		expect(dayLine(at(9))).toBe('Monday, December 21')
		expect([3, 8, 13, 19].map((h) => greeting(at(h)))).toEqual(['Good evening', 'Good morning', 'Good afternoon', 'Good evening'])
	})
	test('a capture is named for what it is and the day', () => {
		expect(captureTitle('note', at(9))).toBe('New Note, Dec 21')
		expect(captureTitle('recording', at(9))).toBe('Recording, Dec 21')
		expect(captureTitle('photo', at(9))).toBe('Photo, Dec 21')
	})
	test('how long ago', () => {
		const now = at(15)
		expect(ago(at(14, 59, ).toISOString(), now)).toBe('1m ago')
		expect(ago(now.toISOString(), now)).toBe('Just now')
		expect(ago(at(13).toISOString(), now)).toBe('2h ago')
		expect(ago(new Date(2026, 11, 20, 23).toISOString(), now)).toBe('Yesterday')
		expect(ago(new Date(2026, 11, 17, 9).toISOString(), now)).toBe('Dec 17')
		expect(ago(new Date(2025, 11, 17, 9).toISOString(), now)).toBe('Dec 17, 2025')
		expect(ago(null, now)).toBe('')
	})
	test('a note’s opening words', () => {
		expect(firstLine({ type: 'doc', content: [{ type: 'paragraph' }, p('  Home   should open on a dashboard '), p('second')] })).toBe('Home should open on a dashboard')
		expect(firstLine({ type: 'doc', content: [{ type: 'audio', attrs: { src: 'a.m4a' } }, p('words')] })).toBe('Recording')
		expect(firstLine(null)).toBe('')
		expect(firstLine({ type: 'doc', content: [p('x'.repeat(300))] }, 20)).toHaveLength(20)
		expect(blockTexts({ type: 'doc', content: [p('a'), p('b')] })).toEqual(['a', 'b'])
	})
})

describe('where captures go', () => {
	const folders = [{ id: 'n', title: 'Notes' }, { id: 'i', title: 'Inbox' }]
	test('the picked folder, while it exists', () => expect(captureFolder('n', folders)).toBe('n'))
	test('Inbox when none is picked or the pick is gone', () => {
		expect(captureFolder(null, folders)).toBe('i')
		expect(captureFolder('gone', folders)).toBe('i')
	})
	test('the first folder without an Inbox, and none without folders', () => {
		expect(captureFolder(null, [{ id: 'n', title: 'Notes' }])).toBe('n')
		expect(captureFolder(null, [])).toBeNull()
	})
})

describe('where a visit starts', () => {
	const now = 1_000_000_000
	test('on the note when the app was left under five minutes ago', () => expect(startsOn(now - BACK_TO_NOTE_MS + 1, true, now)).toBe('note'))
	test('on Home after five minutes, with no note, or when it was never left', () => {
		expect(startsOn(now - BACK_TO_NOTE_MS, true, now)).toBe('home')
		expect(startsOn(now - 1000, false, now)).toBe('home')
		expect(startsOn(null, true, now)).toBe('home')
		expect(startsOn(now + 5000, true, now)).toBe('home')
	})
})

describe('search', () => {
	const notes = [
		{ key: 'a', title: 'Capacitor for the Mobile App', text: ['Wrap today’s build in a shell'], when: '2026-12-20' },
		{ key: 'b', title: 'Sync and Mobile Readiness', text: ['My goals', 'the Capacitor shell and the recorder'], when: '2026-12-21' },
		{ key: 'c', title: 'Backups', text: ['Snapshots thinned over time'], when: '2026-12-19' },
	]
	test('a name’s match first, then the text’s, with the line it was found in', () => {
		const found = searchNotes(notes, 'capacitor')
		expect(found.map((f) => f.key)).toEqual(['a', 'b'])
		expect(found[1]!.line).toBe('the Capacitor shell and the recorder')
	})
	test('every word must be there, in the name or the text', () => {
		expect(searchNotes(notes, 'mobile shell').map((f) => f.key)).toEqual(['b', 'a'])
		expect(searchNotes(notes, 'mobile zebra')).toEqual([])
		expect(searchNotes(notes, '  ')).toEqual([])
	})
})
