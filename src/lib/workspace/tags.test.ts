import { describe, expect, it } from 'vitest'
import { snippetOf, tagsOf } from './tags'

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
