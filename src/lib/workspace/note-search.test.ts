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
	it('puts the words side by side, as typed, first', () => {
		const ns = [
			{ id: 'apart', title: 'One', tags: [] as string[], modified: 9 },
			{ id: 'together', title: 'Two', tags: [] as string[], modified: 1 },
		]
		const tx: Record<string, string[]> = { apart: ['The official app.', 'An MCP server.'], together: ['Use the official MCP server.'] }
		expect(searchNotes(ns, (id) => tx[id] ?? [], 'official MCP').map((f) => f.note.id)).toEqual(['together', 'apart'])
	})
	it('gives the line with the words as typed, starting near them', () => {
		const long = `${'Some words before it, '.repeat(6)}then the official MCP server, and more after it.`
		const tx: Record<string, string[]> = { a: ['An MCP line first.', long] }
		const ex = searchNotes([{ id: 'a', title: 'A', tags: [], modified: 1 }], (id) => tx[id] ?? [], 'official MCP')[0]!.excerpt
		expect(ex.startsWith('…')).toBe(true)
		expect(ex.indexOf('official MCP')).toBeLessThan(30)
	})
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
	it('starts a few words before the match', () => {
		const line = 'alpha '.repeat(20) + 'needle and the rest'
		const s = around(line, line.indexOf('needle'))
		expect(s.indexOf('needle')).toBeLessThanOrEqual(26)
	})
})
