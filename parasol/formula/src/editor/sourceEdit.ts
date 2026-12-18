/**
 * Apply a source edit to the formula document without rewriting the
 * paragraphs the edit doesn't touch. The caret comes from the edit,
 * mapped through the resulting document.
 */
import type { FormulaRef } from '../types'

import { Fragment, type Node as PMNode } from 'prosemirror-model'
import { TextSelection, type EditorState, type Transaction } from 'prosemirror-state'
import type { SourceEdit } from './indent'
import {
	attrsFromRef,
	docFromFormula,
	formulaDocumentFromDoc,
	mapFormulaDoc,
	pmFromSourceIndex,
} from './formulaSerialize'
import { formulaSchema } from './formulaSchema'

function inlineNodes(
	line: string,
	refs: Record<string, FormulaRef>,
	pageIds?: ReadonlySet<string>,
): PMNode[] {
	const content: PMNode[] = []
	const pattern = /\{\{ref:([^}]+)\}\}/g
	let last = 0
	let match: RegExpExecArray | null
	while ((match = pattern.exec(line))) {
		if (match.index > last) {
			content.push(formulaSchema.text(line.slice(last, match.index)))
		}
		content.push(
			formulaSchema.nodes.formulaRef.create(
				attrsFromRef(match[1], refs[match[1]], pageIds),
			),
		)
		last = match.index + match[0].length
	}
	if (last < line.length) content.push(formulaSchema.text(line.slice(last)))
	return content
}

function placeCaret(tr: Transaction, cursor: number, cursorEnd: number) {
	const placed = mapFormulaDoc(tr.doc)
	const anchor = pmFromSourceIndex(placed, cursor)
	const head = pmFromSourceIndex(placed, cursorEnd)
	try {
		tr.setSelection(TextSelection.create(tr.doc, anchor, head))
	} catch {
		/* the edit still stands */
	}
}

function rewriteAll(
	state: EditorState,
	edit: SourceEdit,
	refs: Record<string, FormulaRef>,
	source: string,
	pageIds?: ReadonlySet<string>,
): Transaction {
	const nextSource = source.slice(0, edit.start) + edit.text + source.slice(edit.end)
	const next = docFromFormula({ version: 1, source: nextSource, refs }, pageIds)
	const tr = state.tr.replaceWith(0, state.doc.content.size, next.content)
	placeCaret(tr, edit.cursor, edit.cursorEnd)
	return tr
}

function editLocally(
	state: EditorState,
	edit: SourceEdit,
	refs: Record<string, FormulaRef>,
	source: string,
	pageIds?: ReadonlySet<string>,
): Transaction {
	const mapped = mapFormulaDoc(state.doc)
	const pmFrom = pmFromSourceIndex(mapped, edit.start)
	const pmTo = pmFromSourceIndex(mapped, edit.end)
	const tr = state.tr
	if (pmTo > pmFrom) tr.delete(pmFrom, pmTo)
	let pos = tr.mapping.map(pmFrom, 1)
	const lines = edit.text.split('\n')
	lines.forEach((line, index) => {
		if (index > 0) {
			const splitAt = pos
			tr.split(splitAt)
			pos = tr.steps[tr.steps.length - 1].getMap().map(splitAt, 1)
		}
		const nodes = inlineNodes(line, refs, pageIds)
		if (!nodes.length) return
		const fragment = Fragment.from(nodes)
		tr.insert(pos, fragment)
		pos += fragment.size
	})
	const expected = source.slice(0, edit.start) + edit.text + source.slice(edit.end)
	if (formulaDocumentFromDoc(tr.doc).source !== expected) {
		throw new Error('local formula edit did not match the source')
	}
	placeCaret(tr, edit.cursor, edit.cursorEnd)
	return tr
}

export function applySourceEdit(
	state: EditorState,
	edit: SourceEdit,
	extraRefs: Record<string, FormulaRef> = {},
	pageIds?: ReadonlySet<string>,
): Transaction {
	const mapped = mapFormulaDoc(state.doc)
	const refs = { ...mapped.refs, ...extraRefs }
	try {
		return editLocally(state, edit, refs, mapped.source, pageIds)
	} catch {
		return rewriteAll(state, edit, refs, mapped.source, pageIds)
	}
}
