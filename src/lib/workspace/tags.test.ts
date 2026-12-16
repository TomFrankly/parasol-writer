import { describe, expect, it } from 'vitest'
import { snippetOf, tagsOf, withTags } from './tags'

describe('tagsOf', () => {
	it('reads a YAML list', () => expect(tagsOf('---\ntags:\n  - books\n  - to-read\n---\nHi')).toEqual(['books', 'to-read']))
	it('reads a flow list', () => expect(tagsOf('---\ntags: [a, "b c"]\n---\n')).toEqual(['a', 'b c']))
	it('reads nested tags', () => expect(tagsOf('---\ntags: [travel/2026]\n---\n')).toEqual(['travel/2026']))
	it('merges case', () => expect(tagsOf('---\ntags: [Books, books]\n---\n')).toEqual(['Books']))
	it('reads only the front matter: a #word in the text is text', () => expect(tagsOf('---\ntags: a\n---\n#b and #c')).toEqual(['a']))
})

describe('snippetOf', () => {
	it('skips front matter and marks', () => expect(snippetOf('---\na: 1\n---\n# Title\n- [ ] *Thing* and [[Link|x]]')).toBe('Title Thing and Link'))
})

describe('withTags', () => {
	it('adds front matter to a note with none', () => {
		expect(withTags('Hello\n', ['a', 'b'])).toBe('---\ntags: [a, b]\n---\nHello\n')
	})
	it('rewrites a block list and keeps the other keys', () => {
		expect(withTags('---\ntitle: X\ntags:\n  - a\n  - b\nauthor: Me\n---\nBody', ['c'])).toBe('---\ntitle: X\ntags: [c]\nauthor: Me\n---\nBody')
	})
	it('drops front matter that only held tags', () => {
		expect(withTags('---\ntags: [a]\n---\nBody', [])).toBe('Body')
	})
	it('leaves a #word in the text alone', () => {
		expect(withTags('Some #idea here', ['more'])).toBe('---\ntags: [more]\n---\nSome #idea here')
		expect(tagsOf(withTags('Some #idea here', ['more']))).toEqual(['more'])
	})
	it('keeps CRLF and a BOM', () => {
		expect(withTags('﻿---\r\na: 1\r\n---\r\nBody', ['x'])).toBe('﻿---\r\na: 1\r\ntags: [x]\r\n---\r\nBody')
	})
})
