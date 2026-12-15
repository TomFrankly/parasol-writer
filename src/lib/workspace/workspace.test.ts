import { describe, expect, it } from 'vitest'
import { MemoryFS } from '../fs/memory-fs'
import { Workspace, idOf } from './workspace.svelte'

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
})
