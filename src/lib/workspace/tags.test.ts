import { describe, expect, it } from 'vitest'
import { snippetOf, tagsOf, withTags, TagsNotEditable } from './tags'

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

describe('front matter Parasol Writer didn’t write', () => {
	it('keeps keywords: as it is and adds tags: beside it, never a second tags:', () => {
		const out = withTags('---\nkeywords: [seo, web]\ntags: [a]\n---\nText\n', ['a', 'b'])
		expect(out).toBe('---\nkeywords: [seo, web]\ntags: [a, b]\n---\nText\n')
		expect(withTags('---\nkeywords: seo\n---\nText\n', ['x'])).toBe('---\nkeywords: seo\ntags: [x]\n---\nText\n')
	})
	it('keeps a tag: key as tag:', () => {
		expect(withTags('---\ntag: a\n---\n', ['a', 'b'])).toBe('---\ntag: [a, b]\n---\n')
	})
	it('reads and rewrites a flow list over several lines whole', () => {
		const text = '---\ntags: [a,\n  b]\ntitle: T\n---\n'
		expect(tagsOf(text)).toEqual(['a', 'b'])
		expect(withTags(text, ['a'])).toBe('---\ntags: [a]\ntitle: T\n---\n')
	})
	it('reads past comments in a block list, and keeps a comment before the next key', () => {
		const text = '---\ntags:\n  - a\n  # old ones\n  - b\n# about the title\ntitle: T\n---\n'
		expect(tagsOf(text)).toEqual(['a', 'b'])
		expect(withTags(text, ['c'])).toBe('---\ntags: [c]\n# about the title\ntitle: T\n---\n')
	})
	it('writes tags into Hugo’s TOML front matter', () => {
		const text = '+++\ntitle = "T"\ntags = ["a"]\n+++\nText\n'
		expect(tagsOf(text)).toEqual(['a'])
		expect(withTags(text, ['a', 'b'])).toBe('+++\ntitle = "T"\ntags = ["a", "b"]\n+++\nText\n')
		expect(withTags('+++\ntitle = "T"\n+++\nText\n', ['x'])).toBe('+++\ntitle = "T"\ntags = ["x"]\n+++\nText\n')
	})
	it('quotes tags YAML would read otherwise', () => {
		expect(withTags('', ['Q3: plans', 'a, b', 'ok'])).toBe('---\ntags: ["Q3: plans", "a, b", ok]\n---\n')
		expect(tagsOf(withTags('', ['Q3: plans', 'ok']))).toEqual(['Q3: plans', 'ok'])
	})
	it('refuses tags it can’t rewrite safely, changing nothing', () => {
		expect(() => withTags('---\ntags: [a, b\n---\n', ['c'])).toThrow(TagsNotEditable)
		expect(() => withTags('---\ntags: >\n  a b\n---\n', ['c'])).toThrow(TagsNotEditable)
	})
})
