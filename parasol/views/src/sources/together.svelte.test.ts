import { describe, expect, it } from 'vitest'
import { MemorySource } from './memory.svelte'
import { followWrites, transactAll } from './together'
import { ViewModel } from '../view-model.svelte'
import { makeView } from '../core/view'
import type { Field, SourceChange } from '../core/model'

// One action writes two sources (a favorite and its Journal entry), and ⌘Z undoes both.
const ART: Field[] = [
	{ id: 'name', name: 'Name', type: 'text', primary: true },
	{ id: 'favorite', name: 'Favorite', type: 'checkbox' },
]
const LOG: Field[] = [{ id: 'entry', name: 'Entry', type: 'text', primary: true }]

function setup() {
	const art = new MemorySource(structuredClone(ART), [
		{ id: 'p1', values: { name: 'The Starry Night' } },
		{ id: 'p25', values: { name: 'Water Lilies' } },
	])
	const log = new MemorySource(structuredClone(LOG), [])
	const favorite = (row: string) => art.cell(row, 'favorite').value === true
	const markFavorite = (row: string) =>
		transactAll([art, log], `Mark ${row} favorite`, () => {
			art.write([{ row, field: 'favorite', value: true }])
			const id = log.addRow()
			log.write([{ row: id, field: 'entry', value: `Favorite ${row}` }])
		})
	return { art, log, favorite, markFavorite }
}

describe('transactAll', () => {
	it('makes one step in each source', () => {
		const { art, log, markFavorite } = setup()
		markFavorite('p25')
		expect(art.past).toHaveLength(1)
		expect(log.past).toHaveLength(1)
		expect(art.past[0].label).toBe('Mark p25 favorite')
		expect(log.rows).toHaveLength(1)
	})

	it('undoes and redoes both from either source', () => {
		const { art, log, favorite, markFavorite } = setup()
		markFavorite('p25')
		art.undo()
		expect(favorite('p25')).toBe(false)
		expect(log.rows).toEqual([])
		expect(art.canUndo || log.canUndo).toBe(false)
		log.redo()
		expect(favorite('p25')).toBe(true)
		expect(log.rows).toHaveLength(1)
		log.undo()
		expect(favorite('p25')).toBe(false)
		expect(log.rows).toEqual([])
		art.redo()
		expect(log.rows).toHaveLength(1)
	})

	it('steps back one favorite at a time', () => {
		const { art, log, favorite, markFavorite } = setup()
		markFavorite('p1')
		markFavorite('p25')
		art.undo()
		expect(favorite('p25')).toBe(false)
		expect(favorite('p1')).toBe(true)
		expect(log.rows).toHaveLength(1)
		art.undo()
		expect(log.rows).toHaveLength(0)
	})

	it('leaves a source that took a newer step alone', () => {
		const { art, log, favorite, markFavorite } = setup()
		markFavorite('p25')
		const entry = log.rows[0]
		log.write([{ row: entry, field: 'entry', value: 'Saw Water Lilies in the rain' }])
		art.undo()
		expect(favorite('p25')).toBe(false)
		// The Journal's newer edit stays, and so does the entry under it.
		expect(log.cell(entry, 'entry').value).toBe('Saw Water Lilies in the rain')
		expect(log.past).toHaveLength(2)
	})

	it('keeps no step in a source the change left alone', () => {
		const { art, log } = setup()
		transactAll([art, log], 'Unmark Water Lilies', () => art.write([{ row: 'p25', field: 'favorite', value: false }]))
		expect(art.past).toHaveLength(1)
		expect(log.past).toHaveLength(0)
		art.undo()
		expect(art.canUndo).toBe(false)
	})

	it('tells listeners a linked undo is an undo, one change per source', () => {
		const { art, log, markFavorite } = setup()
		const heard: SourceChange[] = []
		log.subscribe((c) => heard.push(c))
		markFavorite('p25')
		art.undo()
		expect(heard.map((c) => c.step)).toEqual([undefined, 'undo'])
	})

	it("undoes both from a view's ⌘Z, and the other view's history follows", () => {
		const { art, log, favorite, markFavorite } = setup()
		const artView = new ViewModel(art, makeView(art.fields))
		const logView = new ViewModel(log, makeView(log.fields))
		markFavorite('p25')
		expect(artView.canUndo && logView.canUndo).toBe(true)
		logView.undo()
		expect(favorite('p25')).toBe(false)
		expect(artView.canUndo || logView.canUndo).toBe(false)
		artView.redo()
		expect(favorite('p25')).toBe(true)
		expect(log.rows).toHaveLength(1)
		expect(logView.canRedo).toBe(false)
	})
})

describe('followWrites', () => {
	function follow() {
		const { art, log, favorite } = setup()
		const stop = followWrites(
			art,
			(written) => {
				for (const { row } of written)
					if (favorite(row)) {
						const id = log.addRow()
						log.write([{ row: id, field: 'entry', value: `Favorite ${row}` }])
					}
			},
			{ fields: ['favorite'], also: [log] },
		)
		return { art, log, favorite, stop }
	}

	it('runs the follow-on write in the edit’s undo step, from the view’s own write', () => {
		const { art, log, favorite } = follow()
		// What a ticked checkbox in the table does.
		art.write([{ row: 'p25', field: 'favorite', value: true }], 'Edit Favorite')
		expect(log.rows).toHaveLength(1)
		expect(art.past).toHaveLength(1)
		expect(log.past).toHaveLength(1)
		art.undo()
		expect(favorite('p25')).toBe(false)
		expect(log.rows).toEqual([])
		log.redo()
		expect(favorite('p25')).toBe(true)
		expect(log.rows).toHaveLength(1)
	})

	it('follows text edits (a paste) too', () => {
		const { art, log } = follow()
		art.writeText([{ row: 'p1', field: 'favorite', text: 'true' }], 'Paste')
		expect(art.cell('p1', 'favorite').value).toBe(true)
		expect(log.rows).toHaveLength(1)
	})

	it('leaves other fields alone, so typing still merges', () => {
		const { art, log } = follow()
		art.write([{ row: 'p1', field: 'name', value: 'B' }], 'Edit Name', 'k')
		art.write([{ row: 'p1', field: 'name', value: 'Bu' }], 'Edit Name', 'k')
		expect(art.past).toHaveLength(1)
		expect(log.past).toHaveLength(0)
	})

	it('leaves no Journal step when the follow-on wrote nothing (unticking)', () => {
		const { art, log } = follow()
		art.write([{ row: 'p25', field: 'favorite', value: true }])
		art.write([{ row: 'p25', field: 'favorite', value: false }])
		expect(art.past).toHaveLength(2)
		expect(log.past).toHaveLength(1)
	})

	it('stops following', () => {
		const { art, log, stop } = follow()
		stop()
		art.write([{ row: 'p25', field: 'favorite', value: true }])
		expect(log.rows).toEqual([])
	})
})
