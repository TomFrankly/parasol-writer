import { describe, expect, it } from 'vitest'
import type { Field } from './model'
import { formatValue, isEmpty, TYPES } from './types'
import { fromEditorText, isRich, plainText, richText, richValue } from './rich'
import { toDelimited } from './clipboard'

const notes: Field = { id: 'notes', name: 'Notes', type: 'text' }
const phone: Field = { id: 'phone', name: 'Phone', type: 'text', plain: true }

describe('rich text in a text field', () => {
	it('keeps marks as a rich value and text with none as a plain string', () => {
		const v = richValue([[{ text: 'Ships ' }, { text: 'Friday', bold: true }]])
		expect(isRich(v)).toBe(true)
		expect(plainText(v)).toBe('Ships Friday')
		expect(richValue([[{ text: 'Just text' }], [{ text: 'Two' }]])).toBe('Just text\nTwo')
		expect(richValue([])).toBe('')
	})

	it('reads as its plain text: format, sort, filter, groups, empty', () => {
		const v = richValue([[{ text: 'beta', italic: true }]])
		expect(formatValue(v, notes)).toBe('beta')
		expect(TYPES.text.compare(v, 'alpha', notes)).toBeGreaterThan(0)
		expect(TYPES.text.ops.find((o) => o.id === 'contains')!.test(v, 'ET', notes)).toBe(true)
		expect(TYPES.text.groups(v, notes)).toEqual([{ key: 'beta', label: 'beta' }])
		expect(isEmpty({ rich: [[]] })).toBe(true)
	})

	it('round-trips through the editor’s text, and plain typing stays plain', () => {
		const paras = [[{ text: 'a', bold: true }, { text: 'b', underline: true, strike: true }], [{ text: 'c' }]]
		const back = TYPES.text.parse(richText(paras), notes).value
		expect(back).toEqual({ rich: paras })
		expect(TYPES.text.parse('typed', notes).value).toBe('typed')
		expect(fromEditorText(richText([[{ text: 'no marks' }]]))).toBe('no marks')
		// A plain-only field never reads the rich editor's text.
		expect(typeof TYPES.text.parse(richText(paras), phone).value).toBe('string')
	})

	it('guards links on the way in (rule 75)', () => {
		const v = richValue([[{ text: 'bad', link: 'javascript:alert(1)' }, { text: ' good', link: 'https://example.com/x' }]])
		expect(v).toEqual({ rich: [[{ text: 'bad' }, { text: ' good', link: 'https://example.com/x' }]] })
		expect(fromEditorText('\u0001rich:[[{"text":"x","link":"data:text/html,hi","bold":true}]]')).toEqual({ rich: [[{ text: 'x', bold: true }]] })
		expect(fromEditorText('\u0001rich:not json')).toBe('')
	})

	it('copies as plain text', () => {
		const v = richValue([[{ text: 'Bold', bold: true }]])
		expect(toDelimited([[formatValue(v, notes)]], ',')).toBe('Bold')
	})
})

describe('the core’s copies of the kit’s guard and clean-up', () => {
	it('answer as webHref and cleanRich do', async () => {
		const ui = await import('@parasolui/ui/value')
		const { webHref } = await import('@parasolui/ui/value')
		const { guardLink, cleanRich } = await import('./rich')
		for (const url of ['https://a.b/c', 'HTTP://X.y', 'mailto:a@b.c', 'javascript:alert(1)', 'java\tscript:x', 'data:text/html,x', '/path', '#hash', 'example.com', '', ' https://ok.io '])
			expect(guardLink(url), url).toBe(webHref(url))
		const data: unknown[] = [[{ text: 'a', bold: true }, { text: 'b', bold: true }, { text: 'c', link: 'javascript:x' }, { text: 'd', link: 'https://d.e' }, { text: '' }, null], 'x', [[]]]
		expect(cleanRich(data)).toEqual(ui.cleanRich(data))
	})
})

describe('formula results keep marks', () => {
	it('joinRich joins strings and rich values, trimmed, plain when unmarked', async () => {
		const { joinRich } = await import('./rich')
		expect(joinRich(['  a', ' · ', 'b  '])).toBe('a · b')
		expect(joinRich(['Area · ', { rich: [[{ text: 'Bold', bold: true }, { text: ' note' }], [{ text: 'two' }]] }, ' '])).toEqual({
			rich: [[{ text: 'Area · ' }, { text: 'Bold', bold: true }, { text: ' note' }], [{ text: 'two' }]],
		})
		expect(joinRich([' ', { rich: [[{ text: '  x ', italic: true }]] }])).toEqual({ rich: [[{ text: 'x', italic: true }]] })
	})

	it('a text formula reading rich text keeps its marks; other types read its plain text', async () => {
		const { MemorySource } = await import('../sources/memory.svelte')
		const fields: Field[] = [
			{ id: 'name', name: 'Name', type: 'text', primary: true },
			notes,
			{ id: 'label', name: 'Label', type: 'text', formula: '{Name}: {Notes}' },
			{ id: 'plainLabel', name: 'Plain label', type: 'text', plain: true, formula: '{Notes}!' },
			{ id: 'again', name: 'Again', type: 'text', formula: '[{Label}]' },
		]
		const src = new MemorySource(fields, [
			{ id: 'r1', values: { name: 'One', notes: richValue([[{ text: 'Ships ' }, { text: 'Friday', bold: true }, { text: ' see ' }, { text: 'spec', link: 'https://example.com/s' }]]) } },
			{ id: 'r2', values: { name: 'Two', notes: 'plain' } },
		])
		expect(src.cell('r1', 'label').value).toEqual({ rich: [[{ text: 'One: Ships ' }, { text: 'Friday', bold: true }, { text: ' see ' }, { text: 'spec', link: 'https://example.com/s' }]] })
		expect(src.cell('r1', 'label').origin).toBe('formula')
		expect(src.cell('r1', 'plainLabel').value).toBe('Ships Friday see spec!')
		expect(src.cell('r1', 'again').value).toEqual({ rich: [[{ text: '[One: Ships ' }, { text: 'Friday', bold: true }, { text: ' see ' }, { text: 'spec', link: 'https://example.com/s' }, { text: ']' }]] })
		expect(src.cell('r2', 'label').value).toBe('Two: plain')
	})
})
