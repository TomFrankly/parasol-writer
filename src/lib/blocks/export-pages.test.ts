import { describe, expect, it } from 'vitest'
import { exportFiles, exportPaths, fileName, relativePath, type PageSource } from './export-pages'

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
})
