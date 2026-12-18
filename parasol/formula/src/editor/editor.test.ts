import type { FormulaVariableOption } from './types'
import type { FormulaDocument, FormulaRef } from '../types'
import { describe, expect, it } from 'vitest'
import { EditorState } from 'prosemirror-state'
import {
	FORMULA_INDENT,
	backspaceIndent,
	bracketPair,
	functionInsert,
	breakPair,
	dedentCloser,
	indentEdit,
	lineIndent,
	newlineEdit,
	pairEdit,
} from './indent'
import { applySourceEdit } from './sourceEdit'
import {
	caretContext,
	formulaListBlocks,
	initialCollapsedSections,
	definedNamesAt,
	referenceRows,
} from './referenceFilter'
import { signatureHint } from './signatureHint'
import { builtinFormulaRegistry, parseFormula, tokenDocExamples } from '..'
import {
	docFromFormula,
	formulaDocumentFromDoc,
	mapFormulaDoc,
	pmFromSourceIndex,
	sourceIndexFromPm,
} from './formulaSerialize'
import { formulaFromPastedText } from './pastedFormula'
import { formulaHighlightPlugin } from './formulaHighlight'
import type { DecorationSet } from 'prosemirror-view'

function applied(source: string, edit: ReturnType<typeof newlineEdit>, refs: Record<string, FormulaRef> = {}) {
	const state = EditorState.create({
		doc: docFromFormula({ version: 1, source, refs }),
	})
	const tr = applySourceEdit(state, edit)
	const next = state.apply(tr)
	const mapped = mapFormulaDoc(next.doc)
	return {
		source: formulaDocumentFromDoc(next.doc).source,
		cursor: sourceIndexFromPm(mapped, next.selection.from),
		cursorEnd: sourceIndexFromPm(mapped, next.selection.to),
		doc: next.doc,
	}
}

describe('formula indent', () => {
	it('uses one tab for one level', () => {
		expect(FORMULA_INDENT).toBe('\t')
	})

	it('indents one level inside an unclosed call', () => {
		const src = 'upper('
		expect(lineIndent(src, src.length)).toBe(1)
		expect(newlineEdit(src, src.length, src.length).text).toBe(
			'\n' + FORMULA_INDENT,
		)
	})

	it('keeps the next argument level with the first', () => {
		const src = `upper(\n${FORMULA_INDENT}"a",`
		expect(lineIndent(src, src.length)).toBe(1)
		const again = newlineEdit(src, src.length, src.length)
		expect(again.text).toBe('\n' + FORMULA_INDENT)
	})

	it('returns to the opener after a closing line', () => {
		const src = `upper(\n${FORMULA_INDENT}"a"\n)`
		expect(lineIndent(src, src.length)).toBe(0)
	})

	it('splits a call so the closer lands on its own line', () => {
		const src = 'upper()'
		const edit = newlineEdit(src, 6, 6)
		expect(edit.text).toBe('\n\t\n')
		expect(edit.cursor).toBe(8)
		const result = applied(src, edit)
		expect(result.source).toBe('upper(\n\t\n)')
		expect(result.cursor).toBe(8)
	})

	it('leaves a later argument at the same indent', () => {
		const src = 'upper(\n\t"a"'
		const edit = newlineEdit(src, src.length, src.length)
		expect(edit.text).toBe('\n\t')
	})

	function spliced(src: string, change: { start: number; end: number; text: string }) {
		return src.slice(0, change.start) + change.text + src.slice(change.end)
	}

	it('outdents one tab and leaves the caret on the text', () => {
		const src = '\t\thello'
		const edit = indentEdit(src, 2, 2, -1)
		expect(spliced(src, edit)).toBe('\thello')
		expect(edit.cursor).toBe(1)
		const again = indentEdit('\thello', 1, 1, -1)
		expect(spliced('\thello', again)).toBe('hello')
		expect(again.cursor).toBe(0)
		const stuck = indentEdit('hello', 0, 0, -1)
		expect(spliced('hello', stuck)).toBe('hello')
	})

	it('outdents a legacy two-space level in one press', () => {
		const src = '    hello'
		const edit = indentEdit(src, 4, 4, -1)
		expect(spliced(src, edit)).toBe('  hello')
		expect(edit.cursor).toBe(2)
	})

	it('indents every line of a selection by one tab', () => {
		const edit = indentEdit('a\nb', 0, 3, 1)
		expect(edit.text).toBe('\ta\n\tb')
		expect(edit.cursor).toBe(1)
		expect(edit.cursorEnd).toBe(5)
	})

	it('keeps a chip on another line when the edit is local', () => {
		const src = 'upper()\n{{ref:title}}'
		const state = EditorState.create({
			doc: docFromFormula({
				version: 1,
				source: src,
				refs: { title: { id: 'title', name: 'Title' } },
			}),
		})
		const chip = state.doc.child(1).child(0)
		const tr = applySourceEdit(state, newlineEdit(src, 6, 6))
		const next = state.apply(tr)
		expect(formulaDocumentFromDoc(next.doc).source).toBe('upper(\n\t\n)\n{{ref:title}}')
		expect(next.doc.child(next.doc.childCount - 1).child(0)).toBe(chip)
	})

	it('closes pairs, steps a typed closer, and drops an empty pair', () => {
		expect(pairEdit('ab', 1, 1, '(')).toBeNull()
		expect(pairEdit('ab', 2, 2, '(')?.text).toBe('()')
		expect(pairEdit('ab', 0, 2, '"')?.text).toBe('"ab"')
		const empty = breakPair('()', 1)
		expect(empty?.text).toBe('')
		expect(empty?.cursor).toBe(0)
		expect(breakPair('"a"', 2)).toBeNull()
	})

	it('backspace removes one indent level', () => {
		const edit = backspaceIndent('\thello', 1)
		expect(edit?.text).toBe('')
		expect(edit?.cursor).toBe(0)
		expect(backspaceIndent('  hello', 2)?.start).toBe(0)
		expect(backspaceIndent('x\t', 2)).toBeNull()
	})

	it('pulls a closer back to the line that opened the call', () => {
		const src = 'upper(\n\t\t'
		const edit = dedentCloser(src, src.length, ')')
		expect(edit?.text).toBe(')')
		expect(src.slice(0, edit?.start) + edit?.text).toBe('upper(\n)')
	})

	it('reuses parentheses that already follow a function name', () => {
		const src = 'toTList([["Ada", "Notes"], "Grace"])'
		const placed = functionInsert(src, 0, 'toTList'.length, 'toToDoList', true)
		expect(placed).toEqual({ text: 'toToDoList', cursor: 'toToDoList('.length })
		const bare = functionInsert('toT', 0, 3, 'toToDoList', true)
		expect(bare).toEqual({ text: 'toToDoList()', cursor: 'toToDoList('.length })
		const empty = functionInsert('upp()', 0, 3, 'now', false)
		expect(empty).toEqual({ text: 'now', cursor: 'now()'.length })
		const chain = 'Title.upp("a(b)")'
		const from = 'Title.'.length
		expect(functionInsert(chain, from, from + 3, 'upper', false)).toEqual({
			text: 'upper',
			cursor: 'Title.upper("a(b)")'.length,
		})
		const open = functionInsert('toTList(', 0, 'toTList'.length, 'toToDoList', true)
		expect(open).toEqual({ text: 'toToDoList', cursor: 'toToDoList('.length })
	})

	it('finds the bracket that matches the one at the caret', () => {
		expect(bracketPair('upper()', 6)).toEqual([5, 6])
		expect(bracketPair('upper(', 6)).toBeNull()
	})
})

describe('formula reference filter', () => {
	const title: FormulaVariableOption = {
		key: 'title',
		name: 'Title',
		value: 'Notes',
		ref: { id: 'title', name: 'Title' },
	}

	it('reads a word, an @ filter, and a chain', () => {
		expect(caretContext('repl', 4)).toMatchObject({ mode: 'word', word: 'repl' })
		expect(caretContext('@ti', 3)).toMatchObject({ mode: 'at', word: 'ti' })
		expect(caretContext('{{ref:title}}.up', '{{ref:title}}.up'.length)).toMatchObject({
			mode: 'chain',
			word: 'up',
			receiverSource: '{{ref:title}}',
		})
		expect(caretContext('"repl', 5)).toEqual({ mode: 'none' })
	})

	it('filters functions, page data, and chains separately', () => {
		const word = referenceRows({
			context: caretContext('up', 2),
			receiverType: null,
			variables: [title],
			registry: builtinFormulaRegistry,
		})
		expect(word.some((row) => row.kind === 'fn' && row.name === 'upper')).toBe(true)
		expect(word.some((row) => row.kind === 'fn' && row.name === 'abs')).toBe(false)

		const at = referenceRows({
			context: caretContext('@ti', 3),
			receiverType: null,
			variables: [title],
			registry: builtinFormulaRegistry,
		})
		expect(at.map((row) => row.kind)).toEqual(['var'])

		const chain = referenceRows({
			context: caretContext('{{ref:title}}.', '{{ref:title}}.'.length),
			receiverType: 'text',
			variables: [title],
			registry: builtinFormulaRegistry,
		})
		expect(chain.some((row) => row.name === 'upper')).toBe(true)
		expect(chain.some((row) => row.name === 'abs')).toBe(false)
		expect(chain.some((row) => row.kind === 'var')).toBe(false)
	})

	it('labels page data that shares a name and leaves a unique name alone', () => {
		const variables: FormulaVariableOption[] = [
			{
				key: 'title-yt',
				name: 'Title',
				value: 'How I take notes',
				ref: {
					id: 'title-yt',
					name: 'Title',
					source: 'YouTube',
					plugin: 'youtube',
				},
			},
			{
				key: 'title-notion',
				name: 'Title',
				value: 'Notes database',
				ref: { id: 'title-notion', name: 'Title', plugin: 'notion' },
			},
			{
				key: 'transcript-paragraphs',
				name: 'Transcript',
				value: 'Hello there',
				ref: {
					id: 'transcript-paragraphs',
					name: 'Transcript',
					source: 'Transcript (Paragraphs)',
					plugin: 'siteData',
					group: 'Transcript',
				},
			},
			{
				key: 'transcript-segments',
				name: 'Transcript',
				value: 'Hello',
				ref: {
					id: 'transcript-segments',
					name: 'Transcript',
					source: 'Transcript (Segments)',
					plugin: 'siteData',
					group: 'Transcript',
				},
			},
		]
		const rows = referenceRows({
			context: { mode: 'none' },
			receiverType: null,
			variables,
			registry: builtinFormulaRegistry,
		}).filter((row) => row.kind === 'var')
		const valueOf = (key: string) =>
			rows.find((row) => row.kind === 'var' && row.key === key)
		expect(valueOf('title-yt')?.name).toBe('Title')
		expect(valueOf('title-yt')?.value).toBe('YouTube · How I take notes')
		expect(valueOf('title-notion')?.value).toBe('notion · Notes database')
		expect(valueOf('transcript-paragraphs')?.name).toBe('Transcript')
		expect(valueOf('transcript-paragraphs')?.value).toBe(
			'Transcript (Paragraphs) · Hello there',
		)
		expect(valueOf('transcript-segments')?.value).toBe(
			'Transcript (Segments) · Hello',
		)

		const found = referenceRows({
			context: caretContext('youtube', 7),
			receiverType: null,
			variables,
			registry: builtinFormulaRegistry,
		}).filter((row) => row.kind === 'var')
		expect(found.map((row) => (row.kind === 'var' ? row.key : ''))).toEqual([
			'title-yt',
		])

		const alone = referenceRows({
			context: { mode: 'none' },
			receiverType: null,
			variables: [title],
			registry: builtinFormulaRegistry,
		}).find((row) => row.kind === 'var')
		expect(alone?.value).toBe('Notes')
	})

	it('puts developer data in its own section and starts that section closed', () => {
		const version: FormulaVariableOption = {
			key: 'version',
			name: 'Extension version',
			value: '0.13.6',
			section: 'Developer',
			ref: { id: 'version', name: 'Extension version' },
		}
		const listed = referenceRows({
			context: { mode: 'none' },
			receiverType: null,
			variables: [title, version],
			registry: builtinFormulaRegistry,
		})
		const sections = listed
			.filter((row) => row.kind === 'var')
			.map((row) => row.section)
		expect(sections).toEqual(['Fields', 'Developer'])
		const closed = initialCollapsedSections()
		const blocks = formulaListBlocks(listed, closed, false)
		const developer = blocks.find((block) => block.section === 'Developer')
		expect(developer?.open).toBe(false)
		expect(developer?.rows).toEqual([])
		expect(blocks.find((block) => block.section === 'Text')?.open).toBe(true)
		const searching = formulaListBlocks(listed, closed, true)
		expect(searching.find((block) => block.section === 'Developer')?.rows).toHaveLength(1)
	})

	it('lists let and lets names that are in scope', () => {
		const source = 'let(Name, "Jeff", Nam)'
		const caret = source.lastIndexOf('Nam') + 2
		const rows = referenceRows({
			context: caretContext(source, caret),
			source,
			caret,
			receiverType: null,
			variables: [],
			registry: builtinFormulaRegistry,
		})
		const bindings = rows.filter((row) => row.kind === 'binding')
		expect(bindings).toEqual([
			{
				kind: 'binding',
				name: 'Name',
				description: 'User-defined variable.',
				section: 'Variables',
			},
		])
		expect(rows[0]?.section).toBe('Variables')

		const valueAt = source.indexOf('"Jeff"')
		expect(definedNamesAt(source, valueAt)).toEqual([])

		const plain = 'upper("hi")'
		expect(definedNamesAt(plain, 0)).toEqual([])

		const lets = 'lets(A, 1, B, A + 1, A + B)'
		const inB = lets.indexOf('A + B')
		expect(definedNamesAt(lets, inB)).toEqual(['A', 'B'])
		const inA = lets.indexOf('A + 1')
		expect(definedNamesAt(lets, inA)).toEqual(['A'])

		const nested = 'let(A, 1, let(B, 2, A + B))'
		expect(definedNamesAt(nested, nested.indexOf('A + B'))).toEqual(['A', 'B'])
	})

	it('marks the argument the caret is in', () => {
		const inside = signatureHint('replace(', 'replace('.length, builtinFormulaRegistry)
		expect(inside?.name).toBe('replace')
		expect(inside?.parts.some((part) => part.bold && part.text === 'text')).toBe(true)
		const second = signatureHint(
			'replace("a",',
			'replace("a",'.length,
			builtinFormulaRegistry,
		)
		expect(second?.parts.some((part) => part.bold && part.text === 'pattern')).toBe(
			true,
		)
		const chained = signatureHint(
			'"a".replace(',
			'"a".replace('.length,
			builtinFormulaRegistry,
		)
		expect(chained?.parts.some((part) => part.bold && part.text === 'pattern')).toBe(
			true,
		)
	})
})

describe('formula serialize', () => {
	it('round trips chips and newlines', () => {
		const formula: FormulaDocument = {
			version: 1,
			source: 'upper({{ref:title}})\n"ok"',
			refs: { title: { id: 'title', name: 'Title', group: 'Web' } },
		}
		const doc = docFromFormula(formula)
		expect(formulaDocumentFromDoc(doc)).toEqual(formula)
		const mapped = mapFormulaDoc(doc)
		const chip = '{{ref:title}}'
		const chipAt = formula.source.indexOf(chip)
		expect(sourceIndexFromPm(mapped, pmFromSourceIndex(mapped, chipAt))).toBe(chipAt)
		expect(sourceIndexFromPm(mapped, pmFromSourceIndex(mapped, chipAt + chip.length))).toBe(
			chipAt + chip.length,
		)
	})

	it('keeps an unknown key as a missing chip', () => {
		const doc = docFromFormula({
			version: 1,
			source: '{{ref:gone}}',
			refs: {},
		})
		const chip = doc.child(0).child(0)
		expect(chip.type.name).toBe('formulaRef')
		expect(chip.attrs.missing).toBe(true)
		expect(chip.attrs.name).toBe('Missing')
		expect(formulaDocumentFromDoc(doc).source).toBe('{{ref:gone}}')
	})
})

describe('formula token docs', () => {
	it('fills the token name into type examples', () => {
		const rows = tokenDocExamples('Title', 'text')
		expect(rows[0]?.formula).toBe('Title.upper()')
		expect(rows.every((row) => !row.formula.includes('{name}'))).toBe(true)
	})
})

describe('formula paste from outside the app', () => {
	const icons: FormulaVariableOption = {
		key: 'files-icons',
		name: 'Icons',
		value: '',
		ref: { id: 'files-icons', name: 'Icons', group: 'Files' },
	}
	const example = [
		'lets(',
		'  svg, find({Icons}, fileType(current) == "svg"),',
		'  bestPng, last(sort(filter({Icons}, fileType(current) == "png"), width(current))),',
		'  if(empty(svg) or isTransparent(svg), bestPng, svg)',
		')',
	].join('\n')

	function pasted(text: string, variables = [icons]) {
		const result = formulaFromPastedText(text, variables)
		if (!result) return null
		const state = EditorState.create({
			doc: docFromFormula({ version: 1, source: '', refs: {} }),
			plugins: [formulaHighlightPlugin(() => [])],
		})
		const next = state.apply(
			applySourceEdit(
				state,
				{
					start: 0,
					end: 0,
					text: result.source,
					cursor: result.source.length,
					cursorEnd: result.source.length,
				},
				result.refs,
				new Set(variables.map((item) => item.key)),
			),
		)
		return { result, state: next }
	}

	function chips(state: EditorState) {
		const found: { key: string; name: string; missing: boolean }[] = []
		state.doc.descendants((node) => {
			if (node.type.name === 'formulaRef') {
				found.push({
					key: String(node.attrs.key),
					name: String(node.attrs.name),
					missing: Boolean(node.attrs.missing),
				})
			}
		})
		return found
	}

	function classed(state: EditorState, cls: string): string[] {
		const plugin = state.plugins[0]
		const set = plugin.props.decorations!.call(plugin, state) as DecorationSet
		return set
			.find()
			.filter((d) => (d as unknown as { type: { attrs: { class: string } } }).type.attrs.class === cls)
			.map((d) => state.doc.textBetween(d.from, d.to))
	}

	it('turns {Name} into chips and keeps the rest of the text and lines', () => {
		const out = pasted(example)!
		expect(out).not.toBeNull()
		expect(out.result.source).toBe(example.replaceAll('{Icons}', '{{ref:files-icons}}'))
		expect(out.result.refs).toEqual({ 'files-icons': icons.ref })
		expect(parseFormula(out.result.source).errors).toEqual([])
		expect(chips(out.state)).toEqual([
			{ key: 'files-icons', name: 'Icons', missing: false },
			{ key: 'files-icons', name: 'Icons', missing: false },
		])
		expect(out.state.doc.childCount).toBe(5)
		expect(out.state.doc.child(1).textContent.startsWith('  svg, find(')).toBe(true)
		expect(classed(out.state, 'formula-tok-fn')).toEqual([
			'lets', 'find', 'fileType', 'last', 'sort', 'filter', 'fileType', 'width',
			'if', 'empty', 'isTransparent',
		])
		expect(classed(out.state, 'formula-tok-string')).toEqual(['"svg"', '"png"'])
	})

	it('reads prop("Name") and matches names regardless of case', () => {
		const out = pasted('count(prop("icons")) + count({ICONS})')!
		expect(out.result.source).toBe(
			'count({{ref:files-icons}}) + count({{ref:files-icons}})',
		)
	})

	it('shows an unknown name as a missing chip', () => {
		const out = pasted('upper({Cover Art})')!
		expect(out.result.source).toBe('upper({{ref:unknown-cover-art}})')
		expect(chips(out.state)).toEqual([
			{ key: 'unknown-cover-art', name: 'Cover Art', missing: true },
		])
	})

	it('leaves braces inside text and comments alone', () => {
		expect(
			formulaFromPastedText('"{Icons}" + /* {Icons} */ {Icons}', [icons])?.source,
		).toBe('"{Icons}" + /* {Icons} */ {{ref:files-icons}}')
	})

	it('pastes as before when there is no reference or the text does not lex', () => {
		expect(formulaFromPastedText('upper("a")', [icons])).toBeNull()
		expect(formulaFromPastedText('{Icons} # oops', [icons])).toBeNull()
		expect(formulaFromPastedText('{{ref:files-icons}}', [icons])).toBeNull()
	})
})
