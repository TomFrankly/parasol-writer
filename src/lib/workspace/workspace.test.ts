import { describe, expect, it } from 'vitest'
import { MemoryFS } from '../fs/memory-fs'
import { Workspace, idOf, splitId, trashStamp } from './workspace.svelte'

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
		const { ws } = await make({ 'a.md': '#Books', 'b.md': '---\ntags: [books, film]\n---\n' })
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
		expect([...fs.files.keys()].sort()).toEqual(['New plan.markdown', 'New: plan.markdown'])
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
