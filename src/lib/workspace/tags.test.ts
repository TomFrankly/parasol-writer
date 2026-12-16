import { describe, expect, it } from 'vitest'
import { headerTags, snippetOf, tagSpans, tagsOf, withTags } from './tags'

describe('tagsOf', () => {
	it('reads a YAML list', () => expect(tagsOf('---\ntags:\n  - books\n  - to-read\n---\nHi')).toEqual(['books', 'to-read']))
	it('reads a flow list', () => expect(tagsOf('---\ntags: [a, "b c"]\n---\n')).toEqual(['a', 'b c']))
	it('reads inline tags, nested ones too', () => expect(tagsOf('# Title\nSome #travel/2026 and #portugal.')).toEqual(['travel/2026', 'portugal']))
	it('skips headings, code and links', () => expect(tagsOf('# Heading\n`#not` [x](#anchor)\n```\n#nope\n```\n#yes')).toEqual(['yes']))
	it('skips numbers like issue refs', () => expect(tagsOf('Fixes #123')).toEqual([]))
	it('merges case', () => expect(tagsOf('#Books #books')).toEqual(['Books']))
	it('joins front matter and body', () => expect(tagsOf('---\ntags: a\n---\n#b')).toEqual(['a', 'b']))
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
	it('leaves body tags in the body', () => {
		expect(withTags('Some #idea here', ['idea', 'more'])).toBe('---\ntags: [more]\n---\nSome #idea here')
		expect(tagsOf(withTags('Some #idea here', ['idea', 'more']))).toEqual(['more', 'idea'])
	})
	it('takes a body tag that comes off the list out of the body, with its space', () => {
		expect(withTags('Delete this note. #welcome', [])).toBe('Delete this note.')
		expect(withTags('#a and #b here', ['b'])).toBe('and #b here')
		expect(withTags('---\ntags: [x]\n---\nHi #a', ['x'])).toBe('---\ntags: [x]\n---\nHi')
	})
	it('leaves a # in code alone when removing', () => {
		expect(withTags('Use `#a` and #a', [])).toBe('Use `#a` and')
		expect(withTags('```\n#a\n```\n#a', [])).toBe('```\n#a\n```\n')
	})
	it('keeps CRLF and a BOM', () => {
		expect(withTags('﻿---\r\na: 1\r\n---\r\nBody', ['x'])).toBe('﻿---\r\na: 1\r\ntags: [x]\r\n---\r\nBody')
	})
})

describe('tagSpans and headerTags', () => {
	it('finds each #tag', () => expect(tagSpans('x #a (#b/c) #1')).toEqual([{ from: 2, to: 4, tag: 'a' }, { from: 6, to: 10, tag: 'b/c' }]))
	it('reads only the front matter', () => expect(headerTags('---\ntags: [x, y]\n---\nHi #z')).toEqual(['x', 'y']))
})
