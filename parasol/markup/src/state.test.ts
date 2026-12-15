/** Markup mode's settings and what it keeps between visits (MarkupMode sets these up from its props). */
import { afterEach, describe, expect, it } from 'vitest'
import { configureMarkup, markup, markupConfig, saveMarkup, setMarkup, withoutMark, type Mark } from './state.svelte'

afterEach(() => {
	localStorage.clear()
	configureMarkup({ storageKey: 'parasol-markup', app: '', fence: 'markup-marks' })
})

describe('configureMarkup', () => {
	it('keeps each app’s marks under its own key', () => {
		configureMarkup({ storageKey: 'atlas-markup', app: 'Atlas', fence: 'atlas-marks' })
		expect(markupConfig).toMatchObject({ app: 'Atlas', fence: 'atlas-marks' })
		setMarkup(true)
		expect(JSON.parse(localStorage.getItem('atlas-markup') ?? '{}').on).toBe(true)
		configureMarkup({ storageKey: 'other-markup' })
		expect(markup.on).toBe(false)
		configureMarkup({ storageKey: 'atlas-markup' })
		expect(markup.on).toBe(true)
	})

	it('leaves the source search on by default and can turn it off', () => {
		expect(markupConfig.find).toBe('/__markup/find')
		configureMarkup({ find: null })
		expect(markupConfig.find).toBeNull()
		configureMarkup({ find: '/__markup/find' })
	})
})

describe('duplicate marks', () => {
	const base = { usedFrom: [] as string[], created: '2026-01-01T00:00:00Z', element: 'p “One”', at: 'src/App.svelte:3:2' }
	const marks: Mark[] = [
		{ ...base, id: 'a', kind: 'duplicate', from: 'One', to: 'Two' },
		{ ...base, id: 'b', kind: 'duplicate', after: 'a', from: 'Two', to: 'Three' },
		{ ...base, id: 'c', kind: 'duplicate', after: 'b', from: 'Three', to: 'Four' },
		{ ...base, id: 'd', kind: 'note', note: 'Too long' },
	]

	it('removing a copy removes the copies made from it', () => {
		expect(withoutMark(marks, 'a').map((m) => m.id)).toEqual(['d'])
		expect(withoutMark(marks, 'b').map((m) => m.id)).toEqual(['a', 'd'])
		expect(withoutMark(marks, 'd').map((m) => m.id)).toEqual(['a', 'b', 'c'])
	})

	it('are kept with the other marks while markup is off', () => {
		configureMarkup({ storageKey: 'dup-markup' })
		markup.marks = marks
		saveMarkup()
		setMarkup(false)
		markup.marks = []
		configureMarkup({ storageKey: 'dup-markup' })
		expect(markup.marks.map((m) => [m.id, m.kind, m.after, m.to])).toEqual([
			['a', 'duplicate', undefined, 'Two'],
			['b', 'duplicate', 'a', 'Three'],
			['c', 'duplicate', 'b', 'Four'],
			['d', 'note', undefined, undefined],
		])
	})
})
