import { describe, expect, test } from 'vitest'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Node } from 'prosemirror-model'
import { readNote, writeNote } from './note-file'
import { noteSchema } from './schema'

const FIXTURES = join(import.meta.dirname, 'fixtures')
const files = readdirSync(FIXTURES).filter((f) => f.endsWith('.md'))

/** The doc as the editor hands it back: a fresh copy, through JSON, as after a round trip through the page. */
const viaJson = (doc: Node) => noteSchema.nodeFromJSON(doc.toJSON())

describe('open and save with no edit gives the same bytes', () => {
	for (const f of files) {
		test(f, () => {
			const raw = readFileSync(join(FIXTURES, f), 'utf8')
			const file = readNote(raw, noteSchema)
			expect(writeNote(file, file.doc)).toBe(raw)
			expect(writeNote(file, viaJson(file.doc))).toBe(raw)
		})
	}
	for (const [name, raw] of [
		['CRLF', '# Title\r\n\r\n* one\r\n* two\r\n'],
		['BOM', '﻿# Title\n\nText\n'],
		['no final new line', 'Just text'],
		['several blank lines', 'One\n\n\n\nTwo\n\n\n'],
		['empty', ''],
		['front matter only', '---\ntitle: x\n---\n'],
	] as const) {
		test(name, () => {
			const file = readNote(raw, noteSchema)
			expect(writeNote(file, viaJson(file.doc))).toBe(raw)
		})
	}
})

/** The doc with the text of block `i` changed. */
function editBlock(doc: Node, i: number, text: string): Node {
	const blocks: Node[] = []
	doc.forEach((n, _, at) => blocks.push(at === i ? n.type.create(n.attrs, noteSchema.text(text)) : n))
	return doc.type.create(null, blocks)
}
function blockIndex(doc: Node, has: string): number {
	let found = -1
	doc.forEach((n, _, i) => {
		if (found < 0 && n.textContent.includes(has)) found = i
	})
	return found
}

describe('an edit rewrites only the edited block', () => {
	const raw = [
		'---',
		'title: Styles',
		'tags: [a, b]',
		'---',
		'',
		'Heading',
		'=======',
		'',
		'Some __bold__ and _em_ text.',
		'',
		'* star bullet',
		'* another',
		'',
		'+ plus bullet',
		'',
		'Change me.',
		'',
		'~~~',
		'tilde fence',
		'~~~',
		'',
	].join('\r\n')
	const file = readNote(raw, noteSchema)

	test('the front matter, styles and line endings around it stay', () => {
		const i = blockIndex(file.doc, 'Change me')
		const out = writeNote(file, editBlock(file.doc, i, 'Changed.'))
		expect(out).toBe(raw.replace('Change me.', 'Changed.'))
	})

	test('a block deleted leaves the rest as they were', () => {
		const blocks: Node[] = []
		file.doc.forEach((n) => {
			if (!n.textContent.includes('plus bullet')) blocks.push(n)
		})
		const out = writeNote(file, file.doc.type.create(null, blocks))
		expect(out).toBe(raw.replace('+ plus bullet\r\n\r\n', ''))
	})

	test('a block added keeps its neighbors', () => {
		const blocks: Node[] = []
		file.doc.forEach((n) => {
			blocks.push(n)
			if (n.textContent.includes('Change me')) blocks.push(noteSchema.nodes.paragraph.create(null, noteSchema.text('New one.')))
		})
		const out = writeNote(file, file.doc.type.create(null, blocks))
		expect(out).toBe(raw.replace('Change me.\r\n', 'Change me.\r\n\r\nNew one.\r\n'))
	})

	test('the front matter is never read into the page', () => {
		expect(file.doc.textContent).not.toContain('title: Styles')
	})
})
