import { describe, expect, it } from 'vitest'
import { MemoryFS } from '../fs/memory-fs'
import { Workspace, idOf, splitId, trashStamp } from './workspace.svelte'
import { CREATED_FILE, frontCreated, parseDate } from './created'

async function make(files: Record<string, string>, { batch = true }: { batch?: boolean } = {}) {
	const fs = new MemoryFS(files, { batch })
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
	it('fills in every note in one go, so what reads the notes runs once and not once a note', async () => {
		const files: Record<string, string> = {}
		for (let i = 0; i < 200; i++) files[`n${i}.md`] = `#t${i % 5} body ${i}`
		const fs = new MemoryFS(files)
		const ws = new Workspace()
		ws.addRoot({ id: 'r', name: 'Notes', kind: 'private', fs })
		// Looks at the notes between every two steps of the load, as an effect would: a look that
		// finds some notes filled in and some not is a re-run of everything that reads them.
		let partial = 0
		let looks = 0
		const look = () => {
			const filled = ws.notes.filter((n) => n.snippet).length
			if (filled > 0 && filled < ws.notes.length) partial++
			// Stops once every note is filled in (and after a bound, so a failure can't hang the run).
			if ((!ws.notes.length || filled < ws.notes.length) && ++looks < 20000) void Promise.resolve().then(look)
		}
		look()
		await ws.refresh()
		await new Promise((r) => setTimeout(r, 30))
		expect(ws.notes.filter((n) => n.snippet).length).toBe(200)
		expect(partial).toBe(0)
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
	it('updates links to a renamed note in other notes, and undoes and redoes them', async () => {
		const { fs, ws } = await make({ 'Plan.md': '# Plan', 'Daily/Today.md': 'See [[Plan#Goals|the plan]] and `[[Plan]]`.', 'Other.md': 'Nothing here.' })
		const seen: string[][] = []
		ws.onrelinked = (ids) => seen.push(ids)
		const r = await ws.renameNote('r:Plan.md', 'Roadmap')
		expect(fs.files.get('Daily/Today.md')?.text).toBe('See [[Roadmap#Goals|the plan]] and `[[Plan]]`.')
		expect(fs.files.get('Other.md')?.text).toBe('Nothing here.')
		expect(r!.step.kind === 'move' && r!.step.links?.map((l) => l.path)).toEqual(['Daily/Today.md'])
		expect(seen).toEqual([['r:Daily/Today.md']])
		await ws.undoStep(r!.step)
		expect(fs.files.has('Plan.md')).toBe(true)
		expect(fs.files.get('Daily/Today.md')?.text).toBe('See [[Plan#Goals|the plan]] and `[[Plan]]`.')
		await ws.redoStep(r!.step)
		expect(fs.files.get('Daily/Today.md')?.text).toBe('See [[Roadmap#Goals|the plan]] and `[[Plan]]`.')
	})
	it('keeps a note typed in since a rename when the rename is undone', async () => {
		const { fs, ws } = await make({ 'Plan.md': '', 'Today.md': '[[Plan]]' })
		const r = await ws.renameNote('r:Plan.md', 'Roadmap')
		await fs.write('Today.md', '[[Roadmap]] and more')
		await ws.undoStep(r!.step)
		expect(fs.files.get('Today.md')?.text).toBe('[[Roadmap]] and more')
	})
	it('keeps a moved note’s pictures and links to a moved folder working', async () => {
		const { fs, ws } = await make({ 'A/n.md': '![](attachments/p.png) [[m]]', 'A/attachments/p.png': '', 'B/m.md': '[n](../A/n.md)' })
		await ws.moveInto('r:A/n.md', 'r:B', 'note')
		expect(fs.files.get('B/n.md')?.text).toBe('![](../A/attachments/p.png) [[m]]')
		expect(fs.files.get('B/m.md')?.text).toBe('[n](n.md)')
		await ws.renameFolder('r:A', 'Pictures')
		expect(fs.files.get('B/n.md')?.text).toBe('![](../Pictures/attachments/p.png) [[m]]')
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

describe.each([
	['a backend with batch calls (snapshot, readMany)', true],
	['a disk (list folder by folder, read one by one)', false],
])('Reading the disk: %s', (_, batch) => {
	const settle = () => new Promise((r) => setTimeout(r, 20))
	const make2 = (files: Record<string, string>) => make(files, { batch })
	/** The storage calls a file action and a return to the window make, with `count` notes in 10 folders. */
	async function calls(count: number) {
		const files: Record<string, string> = {}
		for (let i = 0; i < count; i++) files[`F${i % 10}/n${i}.md`] = `note ${i}`
		const { fs, ws } = await make2(files)
		await settle()
		const n = { list: 0, stat: 0, read: 0, snapshot: 0, readMany: 0 }
		const spy = <K extends keyof typeof n>(k: K) => {
			const f = fs[k] as ((...a: unknown[]) => Promise<unknown>) | undefined
			if (f) (fs as unknown as Record<K, unknown>)[k] = (...a: unknown[]) => (n[k]++, f.apply(fs, a))
		}
		for (const k of Object.keys(n) as (keyof typeof n)[]) spy(k)
		await ws.newNote(idOf('r', 'F1'))
		await settle()
		const action = { ...n }
		for (const k of Object.keys(n) as (keyof typeof n)[]) n[k] = 0
		fs.files.set('F3/n3.md', { text: 'changed elsewhere', modified: 10_000 })
		await ws.refresh(undefined, { outside: true })
		await settle()
		expect(ws.notes.find((x) => x.id === 'r:F3/n3.md')?.snippet).toBe('changed elsewhere')
		return { action, back: { ...n } }
	}
	it('reads only what changed after a file action or a return to the window, however many notes there are', async () => {
		const few = await calls(20)
		const many = await calls(400)
		expect(many.action.stat + many.action.read + many.action.readMany).toBe(few.action.stat + few.action.read + few.action.readMany)
		expect(many.action.read + many.action.readMany).toBe(1)
		expect(many.back.read + many.back.readMany).toBe(1)
		if (batch) {
			// One call lists the whole root, and nothing is stat'ed note by note (the one list is
			// New Note looking for a free name in its folder).
			expect(many.action).toEqual(few.action)
			expect(many.action).toMatchObject({ snapshot: 1, list: 1, stat: 0 })
			expect(many.back).toEqual({ list: 0, stat: 0, read: 0, snapshot: 1, readMany: 1 })
		}
	})
	it('finds every folder and note', async () => {
		const { ws } = await make2({ 'a.md': '#x', 'Work/b.md': '', 'Work/Deep/Deeper/c.markdown': '', '.parasol/trash/x.md': '', 'img.png': '', 'Empty/': '' })
		expect(ws.folders.map((f) => f.path)).toEqual(['', 'Empty', 'Work', 'Work/Deep', 'Work/Deep/Deeper'])
		expect(ws.notes.map((n) => n.path).sort()).toEqual(['Work/Deep/Deeper/c.markdown', 'Work/b.md', 'a.md'])
	})
	it('picks up a change from another app when the window comes back', async () => {
		const { fs, ws } = await make2({ 'a.md': 'first' })
		await settle()
		expect(ws.notes[0].snippet).toBe('first')
		fs.files.set('a.md', { text: 'changed elsewhere', modified: 999 })
		await ws.refresh(undefined, { outside: true })
		await settle()
		expect(ws.notes[0].snippet).toBe('changed elsewhere')
	})
	it('reads a note put back at its path again (Undo after Delete)', async () => {
		const { fs, ws } = await make2({ 'a.md': 'old', 'b.md': '' })
		await settle()
		await ws.trash('r:a.md', 'note')
		await fs.write('a.md', 'new text')
		await ws.refresh('r')
		await settle()
		expect(ws.notes.find((n) => n.id === 'r:a.md')?.snippet).toBe('new text')
	})
})
