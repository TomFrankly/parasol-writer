import { describe, expect, it } from 'vitest'
import { apart, detail, details, hueOf, keyLabel, LONG } from './details'

describe('typed details from untyped data', () => {
	it('draws each value as what it is', () => {
		const d = details({
			id: 25,
			types: ['grass', 'poison'],
			stage: 'special-attack',
			url: 'https://example.com/a',
			bad: 'javascript:alert(1)',
			base_experience: 1351,
			legendary: false,
			heldItem: { name: 'x' },
			empty: '',
			none: null,
			list: [],
		})
		expect(d.map((x) => x.key)).toEqual(['types', 'stage', 'url', 'bad', 'base_experience', 'legendary', 'heldItem'])
		expect(d[0]).toMatchObject({ kind: 'tags', label: 'Types', tags: [{ label: 'Grass' }, { label: 'Poison' }] })
		expect(d[1]).toMatchObject({ kind: 'tags', tags: [{ label: 'Special Attack' }] })
		expect(d[2]).toEqual({ key: 'url', label: 'Url', kind: 'link', href: 'https://example.com/a' })
		// Not a web address: text, never a link (rule 75).
		expect(d[3]).toMatchObject({ kind: 'text', text: 'javascript:alert(1)' })
		expect(d[4]).toMatchObject({ kind: 'text', label: 'Base experience', text: (1351).toLocaleString(), num: true })
		expect(d[5]).toMatchObject({ kind: 'text', text: 'No' })
		expect(d[6]).toMatchObject({ kind: 'text', label: 'Held item', text: '{"name":"x"}' })
	})

	it('puts declared properties first with their labels and formats, and hides what it is told to', () => {
		const d = details({ cost: 30, name: 'Leaf', note: 'x y' }, { properties: [{ id: 'cost', label: 'Cost', format: (v) => `Cost ${v}` }], hide: ['name'] })
		expect(d.map((x) => [x.key, x.label])).toEqual([
			['cost', 'Cost'],
			['note', 'Note'],
		])
		expect(d[0]).toMatchObject({ text: '30' })
	})

	it('marks long text, and leaves non-objects alone', () => {
		expect(detail('t', 'T', 'a b '.repeat(LONG))).toMatchObject({ kind: 'text', long: true })
		expect(details(null)).toEqual([])
		expect(details([1, 2])).toEqual([])
		expect(keyLabel('storyPoints')).toBe('Story points')
	})

	it('gives a name the same hue everywhere, and keeps neighboring tags apart on the wheel', () => {
		expect(hueOf('Grass')).toBe(hueOf('grass'))
		const tags = apart(['a', 'b', 'c', 'd', 'e'].map((l) => ({ label: l, hue: hueOf('same') })))
		const hues = tags.map((t) => t.hue)
		expect(new Set(hues).size).toBe(hues.length)
		expect(hues).not.toContain('gray')
	})
})
