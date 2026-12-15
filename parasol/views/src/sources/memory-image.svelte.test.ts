import { expect, it } from 'vitest'
import { MemorySource } from './memory.svelte'
import type { Field } from '../core/model'
import type { PictureValue } from '../core/picture'
import type { Picture } from '@parasolui/ui/picture'

// Any kit Picture is an image value, and back.
const _to: PictureValue = {} as Picture
const _from: Picture = {} as PictureValue
void _to
void _from

// An image field changes through putImage (it stays readOnly: nothing types a picture).
const fields: Field[] = [
	{ id: 'name', name: 'Name', type: 'text', primary: true },
	{ id: 'shot', name: 'Screenshot', type: 'image', readOnly: true },
]

it('keeps a picture as a data URL, takes it away with null, and each is one undo step', async () => {
	const s = new MemorySource(structuredClone(fields), [{ id: 'a', values: { name: 'A' } }])
	await s.putImage('a', 'shot', new Blob(['<svg xmlns="http://www.w3.org/2000/svg"/>'], { type: 'image/svg+xml' }))
	const url = s.cell('a', 'shot').value
	expect(String(url)).toMatch(/^data:image\/svg\+xml;base64,/)
	expect(s.lastLabel).toBe('Change Screenshot')

	await s.putImage('a', 'shot', null)
	expect(s.cell('a', 'shot').value ?? null).toBeNull()
	s.undo()
	expect(s.cell('a', 'shot').value).toBe(url)
	s.undo()
	expect(s.cell('a', 'shot').value ?? null).toBeNull()
})

it('keeps a Picture whole (its framing and credit), a bare one as its URL, and names a reframe Reposition', async () => {
	const s = new MemorySource(structuredClone(fields), [{ id: 'a', values: { name: 'A' } }])
	await s.putImage('a', 'shot', { src: 'https://x/a.jpg' })
	expect(s.cell('a', 'shot').value).toBe('https://x/a.jpg')
	await s.putImage('a', 'shot', { src: 'https://x/a.jpg', focus: [0.2, 0.3], zoom: 1.5 })
	expect(s.lastLabel).toBe('Reposition Screenshot')
	expect(s.cell('a', 'shot').value).toEqual({ src: 'https://x/a.jpg', focus: [0.2, 0.3], zoom: 1.5 })
	await s.putImage('a', 'shot', { src: 'https://x/b.jpg', credit: { text: 'Jane', license: 'CC BY 4.0' } })
	expect(s.lastLabel).toBe('Change Screenshot')
	s.undo()
	expect(s.cell('a', 'shot').value).toEqual({ src: 'https://x/a.jpg', focus: [0.2, 0.3], zoom: 1.5 })
})
