import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { MemoryFS } from '../fs/memory-fs'
import { noteSchema } from '../markdown/schema'
import { NoteSession, RETRY_AFTER } from './note-session.svelte'
import { NoteViews } from './note-views.svelte'

/** A folder whose writes can be made to fail. */
class FullFS extends MemoryFS {
	full = false
	override write(...args: Parameters<MemoryFS['write']>) {
		return this.full ? Promise.reject(new Error('No room left')) : super.write(...args)
	}
}
function make() {
	const fs = new FullFS({ 'a.md': 'one', 'b.md': 'other' })
	const errors: string[] = []
	const views = new NoteViews({ make: (id) => new NoteSession(id, fs, noteSchema, () => {}), extensions: () => [], opened: () => {}, error: (m) => errors.push(m) })
	const show = async (id: string) => {
		views.sync([['g', id]])
		await vi.advanceTimersByTimeAsync(50)
		return views.get('g')!.session!
	}
	return { fs, errors, views, show }
}
beforeEach(() => void vi.useFakeTimers())
afterEach(() => void vi.useRealTimers())

describe('a save that fails', () => {
	it('is tried again by itself, and leaves nothing behind once it works', async () => {
		const { fs, show } = make()
		const s = await show('r:a.md')
		fs.full = true
		s.typed('one two')
		await vi.advanceTimersByTimeAsync(1000)
		expect(s.state).toBe('error')
		expect(s.markdown).toBe('one two')
		expect(s.dirty).toBe(true)
		fs.full = false
		await vi.advanceTimersByTimeAsync(RETRY_AFTER)
		expect(fs.files.get('a.md')?.text).toBe('one two')
		expect([s.state, s.dirty, s.unsaved()]).toEqual(['saved', false, null])
	})
	it('saves what was typed since, not what failed', async () => {
		const { fs, show } = make()
		const s = await show('r:a.md')
		fs.full = true
		s.typed('one two')
		await vi.advanceTimersByTimeAsync(1000)
		fs.full = false
		s.typed('one two three')
		await vi.advanceTimersByTimeAsync(RETRY_AFTER * 2)
		expect(fs.files.get('a.md')?.text).toBe('one two three')
		expect(s.dirty).toBe(false)
	})
	it('keeps the text when another note opens, and saves it later', async () => {
		const { fs, errors, views, show } = make()
		const s = await show('r:a.md')
		fs.full = true
		s.typed('one two')
		await show('r:b.md')
		await vi.advanceTimersByTimeAsync(RETRY_AFTER * 2)
		// Said once, and the window knows it has something unsaved.
		expect(errors).toHaveLength(1)
		expect(views.sessions.some((x) => x.dirty)).toBe(true)
		// Opened again: the same text, and nothing beside it.
		const back = await show('r:a.md')
		expect(back).toBe(s)
		expect(back.markdown).toBe('one two')
		await show('r:b.md')
		fs.full = false
		await vi.advanceTimersByTimeAsync(RETRY_AFTER * 2)
		expect(fs.files.get('a.md')?.text).toBe('one two')
		expect([...fs.files.keys()].filter((p) => p.includes('unsaved'))).toEqual([])
		expect(views.sessions).toHaveLength(1)
	})
})
