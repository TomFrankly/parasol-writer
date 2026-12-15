import { describe, expect, it } from 'vitest'
import { makeView, orderedFields, syncFields } from './view'
import type { Field } from './model'

const fields: Field[] = [
	{ id: 'name', name: 'Name', type: 'text', primary: true },
	{ id: 'pageCover', name: 'Page cover', type: 'image', readOnly: true, pageCover: true },
	{ id: 'shot', name: 'Shot', type: 'image', readOnly: true },
]

describe('the page cover field', () => {
	it('is hidden in a new view, and cards show another picture first', () => {
		const v = makeView(fields)
		expect(orderedFields(v, fields).find((x) => x.field.id === 'pageCover')?.hidden).toBe(true)
		expect(v.gallery.cover).toBe('shot')
		expect(makeView(fields.slice(0, 2)).gallery.cover).toBe('pageCover')
	})
	it('joins an older view hidden', () => {
		const v = makeView([fields[0], fields[2]])
		expect(orderedFields(v, fields).find((x) => x.field.id === 'pageCover')?.hidden).toBe(true)
		syncFields(v, fields)
		expect(v.fields.find((p) => p.id === 'pageCover')?.hidden).toBe(true)
	})
})
