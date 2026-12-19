import { describe, expect, it } from 'vitest'
import { fileEntries, setEntries, setLink, usable, type SetEntry } from './custom-set'
import { NO_SOURCES, validSources } from './settings.svelte'

const BASE = 'https://example.com/sets/list.json'

describe('a custom set', () => {
	it('reads addresses and objects, an array or { items }', () => {
		const list = ['https://example.com/a/red-leaf.png', { label: 'Mountain', src: 'mountain.png', group: 'Nature', tags: ['peak', 3] }, { name: 'Harbor', url: 'https://example.com/h.jpg', thumb: '/small/h.jpg' }]
		const want: SetEntry[] = [
			{ label: 'Red leaf', src: 'https://example.com/a/red-leaf.png', thumb: undefined, group: undefined, tags: [] },
			{ label: 'Mountain', src: 'https://example.com/sets/mountain.png', thumb: undefined, group: 'Nature', tags: ['peak'] },
			{ label: 'Harbor', src: 'https://example.com/h.jpg', thumb: 'https://example.com/small/h.jpg', group: undefined, tags: [] },
		]
		expect(setEntries(list, BASE)).toEqual(want)
		expect(setEntries({ items: list }, BASE)).toEqual(want)
	})
	it('leaves out what it can’t use', () => {
		expect(setEntries([null, 5, {}, { label: 'No address' }, 'javascript:alert(1)', 'http://example.com/plain.png', 'data:image/png;base64,AAAA'], BASE)).toEqual([])
		expect(setEntries('nope', BASE)).toEqual([])
		expect(setEntries({ items: 'nope' }, BASE)).toEqual([])
	})
	it('takes an https link, or http on this computer', () => {
		expect(setLink(' https://example.com/list.json ')?.href).toBe('https://example.com/list.json')
		expect(setLink('http://localhost:8080/list.json')).not.toBeNull()
		expect(setLink('http://example.com/list.json')).toBeNull()
		expect(setLink('list.json')).toBeNull()
		expect(setLink('javascript:alert(1)')).toBeNull()
	})
	it('checks saved settings', () => {
		expect(validSources(NO_SOURCES)).toBe(true)
		expect(validSources({ icons: { tabler: true, iconify: false, sets: [{ id: 'a', name: 'A', url: 'https://example.com/a.json' }] }, pictures: { cleveland: false, sets: [] } })).toBe(true)
		expect(validSources({ icons: { tabler: true } })).toBe(false)
		expect(validSources(null)).toBe(false)
	})
	it('reads a file’s entries only when their addresses are whole', () => {
		expect(fileEntries(['https://example.com/a.png', 'b.png', { label: 'C', src: 'https://example.com/c.png', thumb: 'small.png' }])).toEqual([
			{ label: 'A', src: 'https://example.com/a.png', thumb: undefined, group: undefined, tags: [] },
			{ label: 'C', src: 'https://example.com/c.png', thumb: undefined, group: undefined, tags: [] },
		])
		expect(usable({ id: 'a', name: 'A', url: '', entries: [] })).toBe(true)
		expect(usable({ id: 'a', name: 'A', url: '' })).toBe(false)
		expect(usable({ id: 'a', name: 'A', url: 'https://example.com/a.json' })).toBe(true)
	})
})
