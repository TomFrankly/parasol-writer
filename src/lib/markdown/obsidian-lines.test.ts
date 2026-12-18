import { describe, expect, test } from 'vitest'
import type { Node } from 'prosemirror-model'
import { EditorState } from 'prosemirror-state'
import { readNote, writeNote } from './note-file'
import { lineBreaksFor } from './line-breaks'
import { noteSchema } from './schema'
import { MemoryFS } from '../fs/memory-fs'

// A note written in Obsidian with Strict line breaks off: one line break between paragraphs, which
// Obsidian shows as separate lines. Writer reads each line as a paragraph and writes back only what changed.

const SCENE =
	'**Challenge:** This is an alternate version of the scene. First-person, past-tense.\n' +
	'\n\n' +
	'---\n' +
	"It had been three months since I'd been escorted off the premises.\n" +
	"I wouldn't allow for \"desperate\" just yet, though.\n" +
	'I had sucked all the possible marrow from the stale, glossy covers.\n' +
	'"Netrunner, eh?"\n' +
	'- a list row\n' +
	'- another\n' +
	'\n' +
	'| a | b |\n' +
	'| - | - |\n' +
	'| 1 | 2 |\n' +
	'\n' +
	'Last line.\n'

const texts = (doc: Node) => {
	const out: string[] = []
	doc.forEach((n) => out.push(`${n.type.name}:${n.textContent}`))
	return out
}
/** The start of the top-level block `i`'s text. */
const textStart = (doc: Node, i: number) => {
	let pos = 0
	for (let k = 0; k < i; k++) pos += doc.child(k).nodeSize
	return pos + 1
}

describe("an Obsidian note's lines", () => {
	const file = readNote(SCENE, noteSchema, 'paragraph')

	test('each line of text is its own paragraph; lists and tables read as before', () => {
		expect(texts(file.doc)).toEqual([
			'paragraph:Challenge: This is an alternate version of the scene. First-person, past-tense.',
			'horizontal_rule:',
			"paragraph:It had been three months since I'd been escorted off the premises.",
			'paragraph:I wouldn\'t allow for "desperate" just yet, though.',
			'paragraph:I had sucked all the possible marrow from the stale, glossy covers.',
			'paragraph:"Netrunner, eh?"',
			'flat_list_item:a list row',
			'flat_list_item:another',
			expect.stringMatching(/^table:/),
			'paragraph:Last line.',
		])
	})

	test('saved with no edit, the file is byte for byte the same', () => {
		expect(writeNote(file, file.doc)).toBe(SCENE)
		expect(writeNote(file, noteSchema.nodeFromJSON(file.doc.toJSON()))).toBe(SCENE)
	})

	test('an edited line changes that line only', () => {
		let state = EditorState.create({ doc: file.doc })
		state = state.apply(state.tr.insertText('brusquely ', textStart(state.doc, 2) + "It had been three months since I'd been ".length))
		expect(writeNote(file, state.doc)).toBe(SCENE.replace("I'd been escorted", "I'd been brusquely escorted"))
		// The first line, edited, keeps the blank lines under it.
		state = EditorState.create({ doc: file.doc })
		state = state.apply(state.tr.insertText('!', textStart(state.doc, 0) + state.doc.child(0).content.size))
		expect(writeNote(file, state.doc)).toBe(SCENE.replace('past-tense.\n', 'past-tense.!\n'))
	})

	test('a paragraph added between lines is written on its own line, with no blank line', () => {
		let state = EditorState.create({ doc: file.doc })
		const end = textStart(state.doc, 3) + state.doc.child(3).content.size
		state = state.apply(state.tr.split(end).insertText('A new line.', end + 2))
		expect(writeNote(file, state.doc)).toBe(SCENE.replace('just yet, though.\n', 'just yet, though.\nA new line.\n'))
	})

	test('a removed line takes its line break with it', () => {
		let state = EditorState.create({ doc: file.doc })
		const from = textStart(state.doc, 4) - 1
		state = state.apply(state.tr.delete(from, from + state.doc.child(4).nodeSize))
		expect(writeNote(file, state.doc)).toBe(SCENE.replace('I had sucked all the possible marrow from the stale, glossy covers.\n', ''))
	})

	test("a page written whole (a new note's) puts one line break between paragraphs", () => {
		const empty = readNote('', noteSchema, 'paragraph')
		const p = (t: string) => noteSchema.nodes.paragraph.create(null, noteSchema.text(t))
		const doc = noteSchema.topNodeType.create(null, [p('One.'), p('Two.'), noteSchema.nodes.heading.create({ level: 2 }, noteSchema.text('Head')), p('Three.'), p('Four.')])
		expect(writeNote(empty, doc)).toBe('One.\nTwo.\n\n## Head\n\nThree.\nFour.\n')
	})
})

describe('Markdown read as Markdown', () => {
	test('outside an Obsidian vault, lines are one paragraph and new paragraphs get a blank line, as before', () => {
		const file = readNote('One\nTwo\n', noteSchema)
		expect(texts(file.doc)).toEqual(['paragraph:One Two'])
		let state = EditorState.create({ doc: file.doc })
		const end = state.doc.child(0).nodeSize - 1
		state = state.apply(state.tr.split(end).insertText('Three', end + 2))
		expect(writeNote(file, state.doc)).toBe('One\nTwo\n\nThree\n')
	})
})

describe('which notes are Obsidian notes', () => {
	test("a note in a vault reads each line as a paragraph unless the vault's Strict line breaks is on", async () => {
		const fs = new MemoryFS({
			'Vault/.obsidian/app.json': '{"showLineNumber": true}',
			'Vault/Deep/Folder/Note.md': 'x',
			'Strict/.obsidian/app.json': '{"strictLineBreaks": true}',
			'Strict/Note.md': 'x',
			'Bare/.obsidian/workspace.json': '{}',
			'Bare/Note.md': 'x',
			'Plain/Note.md': 'x',
			'Top.md': 'x',
		})
		expect(await lineBreaksFor(fs, 'Vault/Deep/Folder/Note.md')).toBe('paragraph')
		expect(await lineBreaksFor(fs, 'Strict/Note.md')).toBe('space')
		expect(await lineBreaksFor(fs, 'Bare/Note.md')).toBe('paragraph')
		expect(await lineBreaksFor(fs, 'Plain/Note.md')).toBe('space')
		expect(await lineBreaksFor(fs, 'Top.md')).toBe('space')
	})
})
