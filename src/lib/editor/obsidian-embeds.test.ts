import { describe, expect, test } from 'vitest'
import { fromMarkdown, toMarkdown } from '@parasolui/editor/markdown'
import { noteSchema } from '../markdown/schema'
import { pickFile } from './find-file'
import { readEmbed } from './obsidian-embeds'

const round = (md: string) => toMarkdown(fromMarkdown(md, noteSchema)).trim()
const first = (md: string) => fromMarkdown(md, noteSchema).firstChild!

describe("Obsidian's picture embeds", () => {
	test('a line that is only an embed is its picture, and is written back as it was', () => {
		const n = first('![[Pasted image 20240203081755.png]]')
		expect(n.type.name).toBe('image')
		expect(n.attrs.src).toBe('wiki:Pasted image 20240203081755.png')
		for (const md of ['![[Pasted image 20240203081755.png]]', '![[_resources/How to Easily Stay Organized/3dd0_MD5.webp]]', '![[a.png|300]]', '![[a.png|300x200]]', '![[a.png|A chart]]'])
			expect(round(md)).toBe(md)
	})
	test('a size is the picture width in pixels; other text is its alt text', () => {
		expect(first('![[a.png|300]]').attrs.attributes).toBe('{width=300}')
		expect(first('![[a.png|A chart]]').attrs.alt).toBe('A chart')
		expect(readEmbed('![[a.png|300x200]]')).toMatchObject({ target: 'a.png', width: '300', height: '200' })
	})
	test('an embed inside a line is an inline picture', () => {
		const p = first('See ![[a.png]] here')
		expect(p.child(1).type.name).toBe('inline_image')
		expect(round('See ![[a.png]] here')).toBe('See ![[a.png]] here')
	})
	test('an embed of a note or a PDF stays text', () => {
		expect(first('![[Some Note]]').type.name).toBe('paragraph')
		expect(round('![[Some Note]]')).toBe('![[Some Note]]')
	})
	test('ordinary pictures are written as before', () => {
		expect(round('![A chart](attachments/a.png)')).toBe('![A chart](attachments/a.png)')
	})
})

describe('video pages written as pictures', () => {
	test("`![](a YouTube page)` plays, and is written back as it was", () => {
		const md = '![](https://www.youtube.com/embed/Ey-cAHDme2s?feature=oembed)'
		expect(first(md).type.name).toBe('embed')
		expect(round(md)).toBe(md)
		expect(round('![video](https://youtu.be/Ey-cAHDme2s)')).toBe('![video](https://youtu.be/Ey-cAHDme2s)')
	})
	test('a picture file stays a picture', () => {
		expect(first('![](https://i.ytimg.com/vi/x/hq.jpg)').type.name).toBe('image')
	})
})

describe('finding the file an embed names', () => {
	const files = ['Dailies/2024-02-03.md', 'Images/Pasted image 1.png', 'Archive/Images/Pasted image 1.png', '_resources/Post/x.webp', 'Dailies/attachments/b.png']
	test('by name anywhere, the nearest to the note first', () => {
		expect(pickFile('Pasted image 1.png', files, 'Dailies/2024-02-03.md')).toBe('Images/Pasted image 1.png')
		expect(pickFile('Pasted image 1.png', files, 'Archive/Note.md')).toBe('Archive/Images/Pasted image 1.png')
	})
	test('a path from the top, then from the note, then the end of a path', () => {
		expect(pickFile('_resources/Post/x.webp', files, 'Archive/Note.md')).toBe('_resources/Post/x.webp')
		expect(pickFile('attachments/b.png', files, 'Dailies/2024-02-03.md')).toBe('Dailies/attachments/b.png')
		expect(pickFile('Post/x.webp', files, 'Dailies/2024-02-03.md')).toBe('_resources/Post/x.webp')
		expect(pickFile('pasted IMAGE 1.png', files, 'Dailies/a.md')).toBe('Images/Pasted image 1.png')
		expect(pickFile('nope.png', files, 'Dailies/a.md')).toBeNull()
	})
})
