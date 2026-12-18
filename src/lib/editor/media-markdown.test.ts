import { describe, expect, test } from 'vitest'
import { fromMarkdown, toMarkdown } from '@parasolui/editor/markdown'
import { noteSchema } from '../markdown/schema'
import { snippetOf } from '../workspace/tags'

// What the picture and video bars write (the kit's media Markdown): a picture's link, a video's caption.

const round = (md: string) => toMarkdown(fromMarkdown(md, noteSchema)).trim()
const first = (md: string) => fromMarkdown(md, noteSchema).firstChild!

describe("a picture's link", () => {
	test('a picture alone inside a link is that picture with its link, written back as it was', () => {
		const md = '[![A chart](attachments/a.png)](https://example.com/a)'
		const n = first(md)
		expect(n.type.name).toBe('image')
		expect(n.attrs).toMatchObject({ src: 'attachments/a.png', alt: 'A chart', link: 'https://example.com/a' })
		expect(round(md)).toBe(md)
		expect(round('[![](a.png "Caption")](https://example.com)')).toBe('[![](a.png "Caption")](https://example.com)')
	})
	test('a script link is not kept', () => {
		expect(first('[![](a.png)](javascript:alert(1))').attrs?.link ?? null).toBeNull()
	})
	test('a picture without a link is written as before', () => {
		expect(round('![A chart](a.png)')).toBe('![A chart](a.png)')
	})
	test("the notes list shows a linked picture's alt text", () => {
		expect(snippetOf('[![A chart](a.png)](https://example.com)\n')).toBe('A chart')
	})
})

describe("a video's caption", () => {
	test('is its title, written back as it was', () => {
		const md = '![video](https://www.youtube.com/watch?v=dQw4w9WgXcQ "A song")'
		expect(first(md).type.name).toBe('embed')
		expect(first(md).attrs.title).toBe('A song')
		expect(round(md)).toBe(md)
	})
})
