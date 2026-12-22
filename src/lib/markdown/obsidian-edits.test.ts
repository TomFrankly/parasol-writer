import { expect, test } from 'vitest'
import type { Node } from 'prosemirror-model'
import { EditorState, TextSelection } from 'prosemirror-state'
import { joinBackward } from 'prosemirror-commands'
import { readNote, writeNote } from './note-file'
import { noteSchema } from './schema'

const NOTES: Record<string, string> = {
	Links: '# Different Title\nSee [[Other Note]] and [[Other Note|alias]] and [[Other Note#Heading]] and [[#Local]].\n![[pic.png|200]]\n![[Other Note]]\n![[Other Note#^abc123]]\nA block ref ^abc123\n',
	Callouts: '> [!note] Title\n> body line\n> more\n\n> [!warning]- Folded\n> hidden\n',
	Front: '---\ntags: [a, b]\n---\n# Heading\nText #tag #nested/tag\n',
	Tasks: '- [ ] todo\n- [x] done\n- [/] partial\n- [-] cancelled\n\t- tab nested\n\t\t- deeper\n* star bullet\n+ plus bullet\n1) paren list\nAfter list\n',
	Inline: '==highlight== and %%comment%% and ~~strike~~ and $x^2$ and `code` and <span style="color:red">html</span>\n%%\nblock comment\n%%\n$$\nE=mc^2\n$$\n',
	Code: '```dataview\nTABLE file.name FROM #tag\n```\n```mermaid\ngraph TD; A-->B\n```\n~~~js\nlet x = 1\n~~~\n',
	Table: '| Left | Center | Right |\n|:-----|:------:|------:|\n| a | b | c |\n| **x** | [[Link]] | `y` |\n',
	Foot: 'Text with a footnote[^1] and inline^[inline note].\n\n[^1]: The footnote.\n',
	Spaces: 'Trailing spaces   \nTab\tinside\n\n\n\nMany blanks above\n',
	Setext: 'Title\n=====\nSub\n---\nText\n',
	Html: '<div align="center">\n<img src="pic.png" width="100">\n</div>\n\n<details><summary>More</summary>\nInside\n</details>\n',
	Headings: '#NotAHeading\n# H1 {#custom}\n## Trailing ##\n',
	Escapes: '\\*not italic\\* 1\\. not a list a_b_c snake_case __bold__ *em* _em_\nhttps://example.com bare url <https://auto.link>\n',
	Quotes: '> quote\nlazy continuation\n> > nested\n',
	Numbers: '1. one\n2. two\n3. three\n',
	Mixed: 'Para one\n- item a\n- item b\nPara two\n> [!tip]\n> tip body\nEnd\n',
}

/** Every textblock's end, top-level block index with it. */
function textEnds(doc: Node): number[] {
	const out: number[] = []
	doc.descendants((n, pos) => {
		if (n.isTextblock && n.type.spec.code !== true) out.push(pos + 1 + n.content.size)
		return !n.isTextblock
	})
	return out
}

// Edits to a note written in Obsidian change only what was edited: the rest of each line, and the
// lines around it, keep their source (note-file.ts `patched`). Each kind of edit is made on every
// line of notes full of Obsidian's syntax; what's written is compared with the source.

test('typing at the end of any line adds only what was typed', () => {
	const log: string[] = []
	for (const mode of ['paragraph', 'space'] as const)
		for (const [name, raw] of Object.entries(NOTES)) {
			const file = readNote(raw, noteSchema, mode)
			const ends = textEnds(file.doc)
			ends.forEach((end, k) => {
				let state = EditorState.create({ doc: noteSchema.nodeFromJSON(file.doc.toJSON()) })
				state = state.apply(state.tr.insertText('Q', end))
				const out = writeNote(file, state.doc)
				const i = out.indexOf('Q')
				const ok = i >= 0 && out.slice(0, i) + out.slice(i + 1) === raw
				if (!ok) log.push(`${mode} ${name} #${k}\n  was: ${JSON.stringify(raw)}\n  now: ${JSON.stringify(out)}`)
			})
		}
	// The one exception: `_em_Q` can't be written with underscores, so that word is written the kit's way (`*em*Q`), and only that word.
	expect(log).toEqual([expect.stringMatching(/^paragraph Escapes #0\n[\s\S]*snake_case __bold__ \*em\* \*em\*Q\\nhttps/)])
})

/** Raw lines the output lost (changed or removed), by a line diff. */
function lostLines(raw: string, out: string): string[] {
	const a = raw.split('\n')
	const b = out.split('\n')
	const L: number[][] = Array.from({ length: a.length + 1 }, () => new Array(b.length + 1).fill(0))
	for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--) L[i][j] = a[i] === b[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1])
	const lost: string[] = []
	let i = 0
	let j = 0
	while (i < a.length) {
		if (j < b.length && a[i] === b[j]) (i++, j++)
		else if (j < b.length && L[i][j + 1] >= L[i + 1][j]) j++
		else lost.push(a[i++])
	}
	return lost
}

test('Enter, Backspace, bold, deleting a block and ticking a box change only the lines they touch', () => {
	const log: string[] = []
	for (const mode of ['paragraph'] as const)
		for (const [name, raw] of Object.entries(NOTES)) {
			const file = readNote(raw, noteSchema, mode)
			const fresh = () => EditorState.create({ doc: noteSchema.nodeFromJSON(file.doc.toJSON()) })
			const report = (what: string, out: string, allowed: number) => {
				const lost = lostLines(raw, out)
				if (lost.length > allowed) log.push(`${name} ${what} lost ${lost.length}: ${JSON.stringify(lost)}\n  was: ${JSON.stringify(raw)}\n  now: ${JSON.stringify(out)}`)
			}
			const blocks: { pos: number; node: Node }[] = []
			file.doc.descendants((n, pos) => {
				if (n.isTextblock && n.type.spec.code !== true && n.content.size > 1) blocks.push({ pos, node: n })
				return !n.isTextblock
			})
			blocks.forEach(({ pos, node }, k) => {
				// Enter in the middle.
				let st = fresh()
				try {
					const t = node.textContent
					const sp = t.indexOf(' ', Math.floor(t.length / 2))
					st = st.apply(st.tr.split(pos + 1 + (sp > 0 ? sp + 1 : Math.floor(t.length / 2))))
					report(`split #${k}`, writeNote(file, st.doc), 1)
				} catch {
					/* not splittable here */
				}
				// Bold the last character.
				st = fresh()
				st = st.apply(st.tr.addMark(pos + node.content.size, pos + 1 + node.content.size, noteSchema.marks.strong.create()))
				report(`bold #${k}`, writeNote(file, st.doc), 1)
				// Backspace at its start.
				st = fresh()
				st = st.apply(st.tr.setSelection(TextSelection.create(st.doc, pos + 1)))
				let next = st
				if (joinBackward(st, (tr) => (next = st.apply(tr)))) report(`join #${k}`, writeNote(file, next.doc), 2)
			})
			// Delete each top-level block.
			file.doc.forEach((n, off, k) => {
				let st = fresh()
				if (file.doc.childCount < 2) return
				st = st.apply(st.tr.delete(off, off + n.nodeSize))
				const allowed = n.textContent.split('\n').length + (n.childCount > 1 ? n.childCount : 0) + 1
				report(`delete top #${k} (${n.type.name})`, writeNote(file, st.doc), allowed)
			})
			// Toggle every checkbox.
			file.doc.descendants((n, pos) => {
				if ('checked' in n.attrs && n.attrs.checked !== null && n.attrs.checked !== undefined) {
					let st = fresh()
					st = st.apply(st.tr.setNodeAttribute(pos, 'checked', !n.attrs.checked))
					report(`check @${pos}`, writeNote(file, st.doc), 1)
				}
			})
		}
	// Deleting a code block and joining across blank lines lose those lines, as they should.
	// A numbered list that gains or loses a row is numbered again from there (the kit's writer, as
	// Obsidian does it), and a deleted callout takes the blank line before it along.
	// An underlined heading takes two lines, so one split or joined is written the kit's way (`#`); bold in
	// lines kept as their source (HTML, `$$`) can't be written there, so those lines become text.
	const names = log.map((l) => l.split(' lost')[0])
	expect(names.filter((n) => !/^(Code delete|Spaces (join|delete)|Foot join #1)/.test(n))).toEqual(['Callouts delete top #1 (callout)', 'Inline bold #4', 'Setext split #0', 'Setext split #1', 'Setext join #1', 'Setext join #2', 'Html bold #0', 'Numbers split #0', 'Numbers split #1', 'Numbers join #1', 'Numbers delete top #0 (flat_list_item)'])
})

test('each line of an Obsidian note is a part of its own, whatever blank lines are above it', () => {
	expect(readNote('One\nTwo\n\n\nThree\n# Four\n', noteSchema, 'paragraph').units.map((u) => u.text)).toEqual(['One', 'Two', 'Three', '# Four'])
})

test('math and HTML edited where they stand are written as the page shows them', () => {
	for (const mode of ['paragraph', 'space'] as const) {
		const file = readNote('Before\n\n$$\nE=mc^2\n$$\n\n<div>\nhi\n</div>\n\nAfter  \nit\n', noteSchema, mode)
		let state = EditorState.create({ doc: noteSchema.nodeFromJSON(file.doc.toJSON()) })
		for (const end of textEnds(state.doc).slice(1, 3).reverse()) state = state.apply(state.tr.insertText('Q', end))
		expect(writeNote(file, state.doc)).toBe('Before\n\n$$\nE=mc^2\n$$Q\n\n<div>\nhi\n</div>Q\n\nAfter  \nit\n')
	}
})
