import { describe, expect, it } from 'vitest'
import { dataUrl, exportFiles, exportPaths, fileName, relativePath, type PageSource } from './export-pages'

const tree: Record<string, { id: string; title: string; icon?: unknown }[]> = {
	root: [
		{ id: 'w', title: 'Welcome', icon: { type: 'emoji', emoji: '👋' } },
		{ id: 'r', title: 'Read/Me' },
	],
	w: [
		{ id: 'a', title: 'Ideas' },
		{ id: 'b', title: 'ideas' },
	],
	a: [{ id: 'c', title: '' }],
}
const docs: Record<string, unknown> = {
	w: {
		type: 'doc',
		content: [
			{ type: 'paragraph', content: [{ type: 'text', text: 'Hello ' }, { type: 'mention', attrs: { id: 'page:c', label: 'Untitled' } }] },
			{ type: 'page', attrs: { page: 'a', title: 'Ideas' } },
		],
	},
	c: { type: 'doc', content: [{ type: 'page', attrs: { page: 'w', title: 'Welcome' } }, { type: 'page', attrs: { page: 'gone', title: 'Gone' } }] },
}
const src: PageSource = { children: (id) => tree[id ?? 'root'] ?? [], doc: async (id) => docs[id] ?? null }

describe('Block Tree export', () => {
	it('names files for titles, safely', () => {
		expect(fileName('Read/Me')).toBe('Read-Me')
		expect(fileName('  ')).toBe('Untitled')
		expect(fileName('..hidden')).toBe('hidden')
	})

	it('puts the pages inside a page in a folder named for it, and numbers siblings with the same name', () => {
		expect([...exportPaths(src, null).values()]).toEqual(['Welcome.md', 'Welcome/Ideas.md', 'Welcome/Ideas/Untitled.md', 'Welcome/ideas 2.md', 'Read-Me.md'])
		expect([...exportPaths(src, ['a']).values()]).toEqual(['Ideas.md', 'Ideas/Untitled.md'])
	})

	it('keeps the rest of a page that holds a block this version doesn’t know', async () => {
		const page: PageSource = {
			children: (id) => (id ? [] : [{ id: 'n', title: 'Newer' }]),
			doc: async () => ({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Before' }] }, { type: 'from_the_future', content: [{ type: 'text', text: 'New' }] }, { type: 'paragraph', content: [{ type: 'text', text: 'After' }] }] }),
		}
		const text = String((await exportFiles(page, null))[0]!.data)
		expect(text).toContain('Before')
		expect(text).toContain('After')
	})

	it('makes links between files relative', () => {
		expect(relativePath('Welcome.md', 'Welcome/Ideas.md')).toBe('Welcome/Ideas.md')
		expect(relativePath('Welcome/Ideas/Untitled.md', 'Welcome.md')).toBe('../../Welcome.md')
		expect(relativePath('A b/C.md', 'A b/D e.md')).toBe('D%20e.md')
	})

	it('writes each page as Markdown, its page blocks and page mentions as links to the files', async () => {
		const files = await exportFiles(src, null)
		const text = (p: string) => files.find((f) => f.path === p)?.data as string
		expect(text('Welcome.md')).toContain('icon: "👋"')
		expect(text('Welcome.md')).toContain('Hello [Untitled](Welcome/Ideas/Untitled.md)')
		expect(text('Welcome.md')).toContain('[Ideas](Welcome/Ideas.md)')
		expect(text('Welcome/Ideas/Untitled.md')).toContain('[Welcome](../../Welcome.md)')
		// A page not in the export stays as the editor wrote it.
		expect(text('Welcome/Ideas/Untitled.md')).toContain('[Gone](page:gone)')
		expect(text('Read-Me.md')).toBe('\n')
	})

	it('saves pictures, clips and the cover as files in the page’s folder, and links them', async () => {
		const png = 'data:image/png;base64,iVBORw0KGgo='
		const media: PageSource = {
			children: (id) => (id ? [] : [{ id: 'p', title: 'Trip', picture: { src: 'https://example.com/a/sky.jpg?w=1200' } }]),
			doc: async () => ({
				type: 'doc',
				content: [
					{ type: 'image', attrs: { src: png, alt: 'Map' } },
					{ type: 'image', attrs: { src: png, alt: 'Map again' } },
					{ type: 'image', attrs: { src: 'blob:http://x/dead', alt: 'Gone' } },
				],
			}),
		}
		const load = async (src: string) => dataUrl(src) ?? (src.startsWith('https:') ? { data: new Uint8Array([1, 2]), type: 'image/jpeg' } : null)
		const files = await exportFiles(media, null, load)
		expect(files.map((f) => f.path)).toEqual(['Trip/cover.jpg', 'Trip/picture 1.png', 'Trip.md'])
		expect(files[1].data).toEqual(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
		const md = files[2].data as string
		expect(md).toContain('cover: "Trip/cover.jpg"')
		expect(md).toContain('![Cover](Trip/cover.jpg)')
		expect(md).toContain('![Map](Trip/picture%201.png)')
		expect(md).toContain('![Map again](Trip/picture%201.png)')
		// One that can't be fetched keeps its address.
		expect(md).toContain('blob:http://x/dead')
	})
})

describe('Notes export', () => {
	it('gives a folder no file of its own, and a note its tags in its front matter', async () => {
		const notes: PageSource = {
			children: (id) => (id === null ? [{ id: 'f', title: 'Work' }] : id === 'f' ? [{ id: 'f/n', title: 'Plan' }] : []),
			doc: async (id) => (id === 'f/n' ? { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Ship it' }] }] } : null),
			folder: (id) => id === 'f',
			front: (id) => (id === 'f/n' ? ['tags: ["a", "b"]'] : []),
		}
		const files = await exportFiles(notes, null)
		expect(files.map((f) => f.path)).toEqual(['Work/Plan.md'])
		expect(files[0].data).toBe('---\ntags: ["a", "b"]\n---\n\nShip it\n')
	})
})
