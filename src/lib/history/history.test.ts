import { describe, expect, it } from 'vitest'
import { MemoryFS } from '../fs/memory-fs'
import { Workspace, idOf } from '../workspace/workspace.svelte'
import type { NoteSession } from '../editor/note-session.svelte'
import { diffCounts, diffLines } from './diff'
import { REVISION_LIMIT, listRevisions, pruneRevisions, readRevision, RevisionClock, REVISION_EVERY, saveRevision } from './revisions'
import { AppHistory, type AppHistoryHost } from './app-history.svelte'

async function make(files: Record<string, string>) {
	const fs = new MemoryFS(files)
	const ws = new Workspace()
	ws.addRoot({ id: 'r', name: 'Notes', kind: 'private', fs })
	await ws.refresh()
	const errors: string[] = []
	const history = new AppHistory({ ws, session: null, editor: null, error: (m) => errors.push(m) })
	return { fs, ws, history, errors }
}
const note = (id: string) => ({ id }) as NoteSession

describe('diffLines', () => {
	it('keeps shared lines and marks the rest', () => {
		const d = diffLines('a\nb\nc\nd', 'a\nB\nc\nd\ne')
		expect(d.map((l) => `${l.kind[0]}${l.text}`)).toEqual(['sa', 'rb', 'aB', 'sc', 'sd', 'ae'])
		expect(diffCounts(d)).toEqual({ added: 2, removed: 1 })
	})
	it('says nothing changed for the same text', () => {
		expect(diffCounts(diffLines('x\ny', 'x\ny'))).toEqual({ added: 0, removed: 0 })
	})
})

describe('revisions', () => {
	it('saves, lists newest first, and reads back', async () => {
		const fs = new MemoryFS({ 'a.md': 'now' })
		await saveRevision(fs, 'a.md', 'one', Date.UTC(2026, 0, 1))
		await saveRevision(fs, 'a.md', 'two', Date.UTC(2026, 0, 2))
		const list = await listRevisions(fs, 'a.md')
		expect(list.map((r) => r.at)).toEqual([Date.UTC(2026, 0, 2), Date.UTC(2026, 0, 1)])
		expect(await readRevision(fs, 'a.md', list[1]!.name)).toBe('one')
	})
	it('drops ones past 60 days and past the limit', async () => {
		const fs = new MemoryFS({})
		const now = Date.UTC(2026, 5, 1)
		await saveRevision(fs, 'a.md', 'old', now - 61 * 86_400_000)
		for (let i = 0; i < REVISION_LIMIT + 2; i++) await saveRevision(fs, 'a.md', `v${i}`, now - i * 1000)
		await pruneRevisions(fs, 'a.md', now)
		const list = await listRevisions(fs, 'a.md')
		expect(list).toHaveLength(REVISION_LIMIT)
		expect(list.at(-1)!.at).toBe(now - (REVISION_LIMIT - 1) * 1000)
	})
	it('move with the note, and back on undo', async () => {
		const { fs, ws } = await make({ 'a.md': 'x', 'Work/keep.md': '' })
		await saveRevision(fs, 'a.md', 'old')
		const r = await ws.renameNote(idOf('r', 'a.md'), 'b')
		expect((await listRevisions(fs, 'b.md')).length).toBe(1)
		expect((await listRevisions(fs, 'a.md')).length).toBe(0)
		await ws.undoStep(r!.step)
		expect((await listRevisions(fs, 'a.md')).length).toBe(1)
		const m = await ws.moveInto(idOf('r', 'a.md'), idOf('r', 'Work'), 'note')
		expect((await listRevisions(fs, 'Work/a.md')).length).toBe(1)
		await ws.undoStep(m!.step)
		expect((await listRevisions(fs, 'a.md')).length).toBe(1)
	})
	it('are taken at most every 10 minutes while typing', () => {
		let t = 0
		const clock = new RevisionClock(() => t)
		expect(clock.due('a', undefined)).toBe(false)
		t = REVISION_EVERY
		expect(clock.due('a', undefined)).toBe(true)
		clock.took('a')
		t += 60_000
		expect(clock.due('a')).toBe(false)
	})
})

describe('AppHistory', () => {
	it('undoes and redoes file actions in order', async () => {
		const { fs, ws, history } = await make({ 'a.md': 'x', 'Work/k.md': '' })
		const n = await ws.newNote(idOf('r', ''))
		history.file('New Note', n.step)
		const m = await ws.moveInto(idOf('r', 'a.md'), idOf('r', 'Work'), 'note')
		history.file('Moved', m!.step)
		history.undo()
		history.undo()
		await history.settled()
		expect(fs.files.has('a.md')).toBe(true)
		expect(fs.files.has('Untitled.md')).toBe(false)
		history.redo()
		await history.settled()
		expect(fs.files.has('Untitled.md')).toBe(true)
		expect(history.stack.future.map((d) => d.label)).toEqual(['Moved'])
	})
	it('keeps one entry per stretch of typing, and undoes it on disk', async () => {
		const { fs, history } = await make({ 'a.md': 'one' })
		const s = note('r:a.md')
		await fs.write('a.md', 'one two')
		history.written(s, 'one', 'one two', 'edit')
		await fs.write('a.md', 'one two three')
		history.written(s, 'one two', 'one two three', 'edit')
		expect(history.stack.past.map((d) => d.label)).toEqual(['Edited a'])
		history.undo()
		await history.settled()
		expect(fs.files.get('a.md')?.text).toBe('one')
		history.redo()
		await history.settled()
		expect(fs.files.get('a.md')?.text).toBe('one two three')
	})
	it('drops a stretch that ends where it began', async () => {
		const { history } = await make({ 'a.md': 'one' })
		const s = note('r:a.md')
		history.written(s, 'one', 'one!', 'edit')
		history.written(s, 'one!', 'one', 'edit')
		expect(history.stack.past).toHaveLength(0)
	})
	it('starts a new entry after another note is opened', async () => {
		const { history } = await make({ 'a.md': 'one' })
		const s = note('r:a.md')
		history.written(s, 'one', 'one!', 'edit')
		history.close()
		history.written(s, 'one!', 'one!!', 'edit')
		expect(history.stack.past).toHaveLength(2)
	})
	it('undoes typing that isn’t saved yet before the rename under it', async () => {
		const { fs, ws, history } = await make({ 'a.md': 'one' })
		const r = await ws.renameNote(idOf('r', 'a.md'), 'b')
		const undone: string[] = []
		const session = { id: 'r:b.md', ahead: true, hold: (work: () => Promise<void>) => work() }
		const editor = { flush: () => {}, history: { depth: 2, steps: [1, 2], undo: () => undone.push('typing') } }
		const h = new AppHistory({ ws, session: session as unknown as NoteSession, editor: editor as unknown as AppHistoryHost['editor'], error: () => {} })
		h.file('Renamed to b', r!.step)
		h.undo()
		await h.settled()
		expect(undone).toEqual(['typing'])
		expect(fs.files.has('b.md')).toBe(true)
		// The typing is undone: the rename is next.
		session.ahead = false
		h.undo()
		await h.settled()
		expect(fs.files.has('a.md')).toBe(true)
		history.dispose()
		h.dispose()
	})
	it('won’t undo over a change made since', async () => {
		const { fs, history, errors } = await make({ 'a.md': 'one' })
		history.written(note('r:a.md'), 'one', 'one two', 'edit')
		await fs.write('a.md', 'changed elsewhere')
		history.undo()
		await history.settled()
		expect(fs.files.get('a.md')?.text).toBe('changed elsewhere')
		expect(errors[0]).toMatch(/changed since/)
	})
	it('follows a note that’s renamed', async () => {
		const { fs, ws, history } = await make({ 'a.md': 'one' })
		await fs.write('a.md', 'one two')
		history.written(note('r:a.md'), 'one', 'one two', 'edit')
		ws.onrekey = (move) => history.moved(move)
		await ws.renameNote('r:a.md', 'b')
		history.undo()
		await history.settled()
		expect(fs.files.get('b.md')?.text).toBe('one')
	})
})

describe('foldSame', () => {
	it('folds long unchanged runs around changes', async () => {
		const { foldSame } = await import('./diff')
		const a = Array.from({ length: 20 }, (_, i) => `l${i}`)
		const b = [...a]
		b[10] = 'changed'
		const shown = foldSame(diffLines(a.join('\n'), b.join('\n')))
		expect(shown.map((l) => (l.kind === 'folded' ? `…${l.count}` : l.kind[0]))).toEqual(['…7', 's', 's', 's', 'r', 'a', 's', 's', 's', '…6'])
	})
})

describe('sideBySide', () => {
	it('pairs a changed line with the one that replaced it, its changed words marked', async () => {
		const { diffLines, sideBySide } = await import('./diff')
		const rows = sideBySide(diffLines('a\nThe cat sat\nb', 'a\nThe dog sat\nb\nc'))
		expect(rows[1]).toEqual({ kind: 'change', left: [{ text: 'The ', changed: false }, { text: 'cat', changed: true }, { text: ' sat', changed: false }], right: [{ text: 'The ', changed: false }, { text: 'dog', changed: true }, { text: ' sat', changed: false }] })
		expect(rows[3]).toEqual({ kind: 'change', left: null, right: [{ text: 'c', changed: true }] })
	})
	it('folds a long unchanged run, keeping three lines by each change', async () => {
		const { diffLines, sideBySide } = await import('./diff')
		const same = Array.from({ length: 20 }, (_, i) => `line ${i}`).join('\n')
		const rows = sideBySide(diffLines(`x\n${same}\ny`, `X\n${same}\nY`))
		expect(rows.map((r) => r.kind)).toEqual(['change', 'same', 'same', 'same', 'folded', 'same', 'same', 'same', 'change'])
		expect(rows.find((r) => r.kind === 'folded')).toMatchObject({ count: 14 })
	})
})
