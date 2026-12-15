import { describe, expect, it } from 'vitest'
import { around, queryWords, searchNotes } from './note-search'

const notes = [
	{ id: 'a', title: 'Garden plans', tags: ['home'], modified: 1 },
	{ id: 'b', title: 'Meeting notes', tags: ['work'], modified: 3 },
	{ id: 'c', title: 'Recipes', tags: [], modified: 2 },
]
const text: Record<string, string[]> = {
	a: ['Plant tomatoes in May.', 'Water the garden daily.'],
	b: ['Talked about the garden party budget.'],
	c: ['Tomato soup: tomatoes, salt, basil.'],
}
const find = (q: string) => searchNotes(notes, (id) => text[id] ?? [], q).map((f) => f.note.id)

describe('searchNotes', () => {
	it('ranks title matches above text matches', () => expect(find('garden')).toEqual(['a', 'b']))
	it('needs every word', () => expect(find('garden budget')).toEqual(['b']))
	it('finds tags', () => expect(find('work')).toEqual(['b']))
	it('ties go to the latest edit', () => expect(find('tomatoes')).toEqual(['c', 'a']))
	it('gives the line with the match', () => expect(searchNotes(notes, (id) => text[id] ?? [], 'daily')[0]!.excerpt).toBe('Water the garden daily.'))
	it('finds nothing for nothing', () => expect(find('  ')).toEqual([]))
})

describe('queryWords', () => {
	it('keeps quoted phrases', () => expect(queryWords('"garden party" Budget')).toEqual(['garden party', 'budget']))
})

describe('around', () => {
	it('cuts long lines at word edges', () => {
		const s = around('word '.repeat(100), 250, 40)
		expect(s.startsWith('…') && s.endsWith('…')).toBe(true)
		expect(s.length).toBeLessThanOrEqual(42)
	})
})
