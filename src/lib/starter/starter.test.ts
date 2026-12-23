import { afterEach, describe, expect, it, vi } from 'vitest'
import { readNote, writeNote } from '../markdown/note-file'
import { noteSchema } from '../markdown/schema'
import { MemoryFS } from '../fs/memory-fs'
import EXAMPLES from './examples.md?raw'
import { welcome, writeStarter, type Kept } from './index'

afterEach(() => vi.unstubAllGlobals())

/** Blocks with no Markdown of their own, or that only a Block Tree has. */
const ELSEWHERE = ['page', 'database', 'database_tab', 'html_comment', 'pdf', 'video', 'inline_image', 'mention', 'hard_break', 'unsupported_block', 'unsupported_inline']

describe('Block Examples', () => {
	it('has every block and every style of text, and none it can’t read', () => {
		const file = readNote(EXAMPLES, noteSchema)
		const nodes = new Set<string>()
		const marks = new Set<string>()
		file.doc.descendants((n) => {
			nodes.add(n.type.name)
			n.marks.forEach((m) => marks.add(m.type.name))
		})
		expect(Object.keys(noteSchema.nodes).filter((n) => n !== 'doc' && !nodes.has(n)).sort()).toEqual([...ELSEWHERE].sort())
		expect(Object.keys(noteSchema.marks).filter((m) => !marks.has(m))).toEqual([])
		// Opening and saving it changes nothing.
		expect(writeNote(file, file.doc)).toBe(EXAMPLES)
	})
})

describe('Welcome', () => {
	it('warns wherever the notes are the browser’s only copy, and not for a folder of your own', () => {
		for (const kept of ['private', 'session', 'notes', 'blocks'] as Kept[]) expect(welcome(kept, null), kept).toContain('[!WARNING]')
		for (const kept of ['private', 'notes', 'blocks'] as Kept[]) expect(welcome(kept, null), kept).toContain('This is a demo')
		expect(welcome('folder', null)).not.toContain('WARNING')
	})
	it('says it’s only on the phone, in the phone app', () => {
		vi.stubGlobal('Capacitor', { isNativePlatform: () => true })
		vi.stubGlobal('navigator', { userAgent: 'iPhone', maxTouchPoints: 5 })
		expect(welcome('notes', null)).toContain('only on this iPhone, and deleting the app deletes them')
		expect(welcome('notes', null)).not.toContain('demo')
	})
})

describe('a Markdown workspace’s first notes', () => {
	it('come with their files, and without the lines for files that couldn’t be fetched', async () => {
		vi.stubGlobal('localStorage', { getItem: (): null => null })
		vi.stubGlobal('fetch', async (url: string) => (url.endsWith('.webp') ? new Response(new Uint8Array([1, 2, 3]), { headers: { 'content-type': 'image/webp' } }) : new Response('<html>', { headers: { 'content-type': 'text/html' } })))
		const fs = new MemoryFS({})
		await writeStarter(fs, 'folder')
		expect((await fs.list('')).map((e) => e.name).sort()).toEqual(['Block Examples.md', 'Welcome.md', 'attachments'])
		expect((await fs.list('attachments')).map((e) => e.name)).toEqual(['parasol-writer.webp'])
		const { text } = await fs.read('Block Examples.md')
		expect(text).toContain('](attachments/parasol-writer.webp')
		expect(text).not.toContain('timer-bell')
		expect((await fs.read('Welcome.md')).text).toContain('[[Block Examples]]')
	})
})
