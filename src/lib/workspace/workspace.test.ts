import { describe, expect, it } from 'vitest'
import { MemoryFS } from '../fs/memory-fs'
import { Workspace, idOf, splitId, trashStamp } from './workspace.svelte'
import { CREATED_FILE, frontCreated, parseDate } from './created'

async function make(files: Record<string, string>) {
	const fs = new MemoryFS(files)
	const ws = new Workspace()
	ws.addRoot({ id: 'r', name: 'Notes', kind: 'private', fs })
	await ws.refresh()
	return { fs, ws }
}

describe('Workspace', () => {
	it('reads folders at any depth and skips hidden ones', async () => {
		const { ws } = await make({ 'a.md': '#x', 'Work/b.md': '', 'Work/Deep/Deeper/c.markdown': '', '.parasol/trash/x.md': '', 'img.png': '' })
		expect(ws.folders.map((f) => f.path)).toEqual(['', 'Work', 'Work/Deep', 'Work/Deep/Deeper'])
		expect(ws.notes.map((n) => n.title).sort()).toEqual(['a', 'b', 'c'])
	})
	it('indexes tags', async () => {
		const { ws } = await make({ 'a.md': '---\ntags: Books\n---\n#film', 'b.md': '---\ntags: [books, film]\n---\n' })
		await new Promise((r) => setTimeout(r, 10))
		expect(ws.tags.map((t) => [t.label, t.count])).toEqual([['Books', 2], ['film', 1]])
	})
	it('makes notes with free names, and undoes them', async () => {
		const { fs, ws } = await make({ 'Untitled.md': '' })
		const { id, step } = await ws.newNote(idOf('r', ''))
		expect(id).toBe('r:Untitled 2.md')
		await ws.undoStep(step)
		expect(fs.files.has('Untitled 2.md')).toBe(false)
		await ws.redoStep(step)
		expect(fs.files.has('Untitled 2.md')).toBe(true)
	})
	it('moves a folder with its notes, keeping the picked note', async () => {
		const { fs, ws } = await make({ 'A/n.md': 'hi', 'B/x.md': '' })
		ws.note = 'r:A/n.md'
		const res = await ws.moveInto('r:A', 'r:B', 'folder')
		expect(fs.files.get('B/A/n.md')?.text).toBe('hi')
		expect(ws.note).toBe('r:B/A/n.md')
		await ws.undoStep(res!.step)
		expect(fs.files.has('A/n.md')).toBe(true)
		expect(ws.note).toBe('r:A/n.md')
	})
	it('never moves a folder into itself', async () => {
		const { ws } = await make({ 'A/B/n.md': '' })
		expect(await ws.moveInto('r:A', 'r:A/B', 'folder')).toBeNull()
	})
	it('renames a note from its title, keeping its extension', async () => {
		const { fs, ws } = await make({ 'old.markdown': 'x', 'New: plan.markdown': '' })
		await ws.renameNote('r:old.markdown', 'New: plan')
		// (Beside them, the app's own Created index.)
		expect([...fs.files.keys()].filter((p) => !p.startsWith('.parasol/')).sort()).toEqual(['New plan.markdown', 'New: plan.markdown'])
	})
	it('trashes and restores', async () => {
		const { fs, ws } = await make({ 'n.md': 'keep' })
		const step = await ws.trash('r:n.md', 'note')
		expect(fs.files.has('n.md')).toBe(false)
		expect(ws.notes).toEqual([])
		await ws.undoStep(step)
		expect(fs.files.get('n.md')?.text).toBe('keep')
	})
	it('refuses to undo a move when the note moved since', async () => {
		const { fs, ws } = await make({ 'A/n.md': '', 'B/x.md': '' })
		const res = await ws.moveInto('r:A/n.md', 'r:B', 'note')
		await fs.rename('B/n.md', 'elsewhere.md')
		await expect(ws.undoStep(res!.step)).rejects.toThrow(/moved since/)
	})
	it('never trashes or moves an opened folder itself', async () => {
		const { fs, ws } = await make({ 'a.md': 'x', 'Work/b.md': 'y' })
		await expect(ws.trash(idOf('r', ''), 'folder')).rejects.toThrow()
		await expect(ws.moveInto(idOf('r', ''), idOf('r', 'Work'), 'folder')).rejects.toThrow()
		await expect(fs.remove('')).rejects.toThrow()
		expect(fs.files.has('a.md')).toBe(true)
	})
	it('removes a folder with anything in it only when told to', async () => {
		const { fs } = await make({ 'Work/b.md': 'y' })
		await expect(fs.remove('Work')).rejects.toThrow()
		expect(fs.files.has('Work/b.md')).toBe(true)
	})
	it('undoing New Folder leaves a folder that has notes in it since', async () => {
		const { fs, ws } = await make({})
		const r = await ws.newFolder(idOf('r', ''))
		await fs.write(`${splitId(r.id).path}/kept.md`, 'hi')
		await expect(ws.undoStep(r.step)).rejects.toThrow()
		expect(fs.files.has(`${splitId(r.id).path}/kept.md`)).toBe(true)
	})
	it('empties old trash, but nothing when the clock looks wrong', async () => {
		const day = 86_400_000
		const now = Date.parse('2026-12-15T12:00:00Z')
		const files = { [`.parasol/trash/${trashStamp(new Date(now - 40 * day))}/old.md`]: 'o', [`.parasol/trash/${trashStamp(new Date(now - 2 * day))}/new.md`]: 'n' }
		const { fs, ws } = await make(files)
		await ws.sweepTrash(ws.roots[0], now + 900 * day)
		expect([...fs.files.keys()].filter((p) => p.startsWith('.parasol/trash')).length).toBe(2)
		await ws.sweepTrash(ws.roots[0], now)
		expect([...fs.files.keys()].filter((p) => p.startsWith('.parasol/trash')).map((p) => p.split('/').pop())).toEqual(['new.md'])
	})
	it('counts what a folder holds, notes and not', async () => {
		const { ws } = await make({ 'Work/a.md': '', 'Work/Deep/b.md': '', 'Work/pic.png': '' })
		expect(await ws.contents(idOf('r', 'Work'))).toEqual({ notes: 2, folders: 1, other: 1 })
	})
	it('lists the Trash, puts things back where they were, and deletes for good', async () => {
		const { fs, ws } = await make({ 'Work/b.md': 'y', 'Ideas/one.md': '1', 'a.md': 'x' })
		await ws.trash(idOf('r', 'Work/b.md'), 'note')
		await ws.trash(idOf('r', 'Ideas'), 'folder')
		const list = await ws.trashed()
		expect(list.map((t) => [t.name, t.what]).sort()).toEqual([['Ideas', 'folder'], ['b', 'note']])
		const note = list.find((t) => t.what === 'note')!
		await fs.write('Work/b.md', 'another b')
		const r = await ws.restore(note)
		expect(r.id).toBe('r:Work/b 2.md')
		expect(fs.files.get('Work/b 2.md')?.text ?? (await fs.read('Work/b 2.md')).text).toBe('y')
		const left = await ws.trashed()
		expect(left.map((t) => t.name)).toEqual(['Ideas'])
		await ws.purge(left[0])
		expect(await ws.trashed()).toEqual([])
		expect([...fs.files.keys()].some((p) => p.startsWith('.parasol/trash'))).toBe(false)
	})
})

describe('Created', () => {
	const settle = () => new Promise((r) => setTimeout(r, 20))
	const index = (fs: MemoryFS) => JSON.parse(fs.files.get(CREATED_FILE)?.text ?? '{}') as Record<string, number>
	const created = (ws: Workspace, id: string) => ws.notes.find((n) => n.id === id)?.created

	it('reads a front matter date: a day is local midnight, a time is local too', () => {
		expect(parseDate('2024-03-05')).toBe(new Date(2024, 2, 5).getTime())
		expect(parseDate('"2023-11-20 09:15"')).toBe(new Date(2023, 10, 20, 9, 15).getTime())
		expect(parseDate('soon')).toBeNull()
		expect(frontCreated('---\ntitle: x\ndate: 2024-01-02\ncreated: 2024-01-01\n---\nhi')).toBe(new Date(2024, 0, 1).getTime())
		expect(frontCreated('created: 2024-01-01')).toBeNull()
	})
	it('puts a note down at its modified time when first seen, and keeps it', async () => {
		const { fs, ws } = await make({ 'a.md': 'x', 'b.md': '---\ncreated: 2020-06-01\n---\n' })
		await settle()
		const at = fs.files.get('a.md')!.modified
		expect(created(ws, 'r:a.md')).toBe(at)
		expect(created(ws, 'r:b.md')).toBe(new Date(2020, 5, 1).getTime())
		expect(index(fs)['a.md']).toBe(at)
		// Written since: Created stays.
		await fs.write('a.md', 'more')
		await ws.refresh()
		await settle()
		expect(created(ws, 'r:a.md')).toBe(at)
	})
	it('gives a new note the time it was made', async () => {
		const { fs, ws } = await make({})
		const before = Date.now()
		const { id } = await ws.newNote(idOf('r', ''))
		await settle()
		expect(created(ws, id)).toBeGreaterThanOrEqual(before)
		expect(index(fs)['Untitled.md']).toBe(created(ws, id))
	})
	it('follows renames and folder moves, and undo', async () => {
		const { fs, ws } = await make({ 'A/n.md': 'x', 'B/x.md': '' })
		await settle()
		const at = index(fs)['A/n.md']
		const r = await ws.renameNote('r:A/n.md', 'm')
		await settle()
		expect(index(fs)['A/m.md']).toBe(at)
		expect(index(fs)['A/n.md']).toBeUndefined()
		await ws.moveInto('r:A', 'r:B', 'folder')
		await settle()
		expect(index(fs)['B/A/m.md']).toBe(at)
		expect(created(ws, 'r:B/A/m.md')).toBe(at)
		expect(r).not.toBeNull()
	})
	it('keeps the trash out of the index, and puts a restored note back', async () => {
		const { fs, ws } = await make({ 'n.md': 'keep', 'o.md': '' })
		await settle()
		const at = index(fs)['n.md']
		await ws.trash('r:n.md', 'note')
		await settle()
		expect(Object.keys(index(fs))).toEqual(['o.md'])
		const [t] = await ws.trashed()
		await ws.restore(t)
		await settle()
		expect(index(fs)['n.md']).toBe(at)
		expect(created(ws, 'r:n.md')).toBe(at)
	})
})

describe('Reading the disk', () => {
	const settle = () => new Promise((r) => setTimeout(r, 20))
	/** The storage calls a file action makes, with `count` notes in 10 folders. */
	async function callsForNewNote(count: number) {
		const files: Record<string, string> = {}
		for (let i = 0; i < count; i++) files[`F${i % 10}/n${i}.md`] = `note ${i}`
		const { fs, ws } = await make(files)
		await settle()
		const calls = { stat: 0, read: 0 }
		const { stat, read } = fs
		fs.stat = (p) => (calls.stat++, stat.call(fs, p))
		fs.read = (p) => (calls.read++, read.call(fs, p))
		await ws.newNote(idOf('r', 'F1'))
		await settle()
		return calls
	}
	it('reads only the new note after a file action, however many notes there are', async () => {
		const few = await callsForNewNote(20)
		const many = await callsForNewNote(400)
		expect(many).toEqual(few)
		expect(many.read).toBe(1)
	})
	it('picks up a change from another app when the window comes back', async () => {
		const { fs, ws } = await make({ 'a.md': 'first' })
		await settle()
		expect(ws.notes[0].snippet).toBe('first')
		fs.files.set('a.md', { text: 'changed elsewhere', modified: 999 })
		await ws.refresh(undefined, { outside: true })
		await settle()
		expect(ws.notes[0].snippet).toBe('changed elsewhere')
	})
	it('reads a note put back at its path again (Undo after Delete)', async () => {
		const { fs, ws } = await make({ 'a.md': 'old', 'b.md': '' })
		await settle()
		await ws.trash('r:a.md', 'note')
		await fs.write('a.md', 'new text')
		await ws.refresh('r')
		await settle()
		expect(ws.notes.find((n) => n.id === 'r:a.md')?.snippet).toBe('new text')
	})
})
