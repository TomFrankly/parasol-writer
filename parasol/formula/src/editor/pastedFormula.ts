/**
 * Plain-text formulas pasted from outside the app.
 * `{Name}` and `prop("Name")` become page data chips (`{{ref:<key>}}`).
 * Functions, `let` names and `current` are text the highlighter already
 * colours, so they need nothing here.
 */
import type { FormulaVariableOption } from './types'
import type { FormulaRef } from '../types'

import { builtinFormulaRegistry } from '..'
import { blockCommentEnd, lexFormula } from '../lexer'

export type PastedFormula = {
	source: string
	refs: Record<string, FormulaRef>
}

const BRACE_REF = /^\{([^{}\n"]+)\}/
const PROP_REF = /^prop\s*\(\s*(?:"([^"\n]+)"|'([^'\n]+)')\s*\)/

function normal(name: string): string {
	return name.trim().replace(/\s+/g, ' ').toLowerCase()
}

/** An unknown name keeps its name on a chip the editor flags as missing. */
function unknownRef(name: string): { key: string; ref: FormulaRef } {
	const slug = normal(name).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
	const key = `unknown-${slug || 'ref'}`
	return { key, ref: { id: key, name: name.trim() } }
}

/** End of the string starting at `from` (a `"`), past its closing quote. */
function stringEnd(text: string, from: number): number {
	let i = from + 1
	while (i < text.length) {
		if (text[i] === '\\') {
			i += 2
			continue
		}
		if (text[i] === '"') return i + 1
		i += 1
	}
	return text.length
}

/**
 * The pasted text with its references as chips. Null when it has none or
 * doesn't read as formula text, so the paste inserts the text as it is.
 */
export function formulaFromPastedText(
	text: string,
	variables: readonly FormulaVariableOption[],
): PastedFormula | null {
	const byName = new Map<string, FormulaVariableOption>()
	for (const item of variables) {
		const name = normal(item.name || item.ref?.name || '')
		if (name && !byName.has(name)) byName.set(name, item)
	}
	const propIsFunction = !!builtinFormulaRegistry.get('prop')
	const refs: Record<string, FormulaRef> = {}
	let source = ''
	let changed = false
	let i = 0

	const chip = (name: string) => {
		const found = byName.get(normal(name))
		if (found) {
			refs[found.key] = found.ref
			source += `{{ref:${found.key}}}`
		} else {
			const unknown = unknownRef(name)
			refs[unknown.key] = unknown.ref
			source += `{{ref:${unknown.key}}}`
		}
		changed = true
	}

	while (i < text.length) {
		if (text.startsWith('{{ref:', i)) {
			const end = text.indexOf('}}', i + 6)
			const to = end === -1 ? text.length : end + 2
			source += text.slice(i, to)
			i = to
			continue
		}
		if (text[i] === '"') {
			const to = stringEnd(text, i)
			source += text.slice(i, to)
			i = to
			continue
		}
		const commentTo = blockCommentEnd(text, i)
		if (commentTo !== null) {
			source += text.slice(i, commentTo)
			i = commentTo
			continue
		}
		const rest = text.slice(i)
		const brace = BRACE_REF.exec(rest)
		if (brace && brace[1].trim()) {
			chip(brace[1])
			i += brace[0].length
			continue
		}
		const before = i > 0 ? text[i - 1] : ''
		if (!propIsFunction && !/[A-Za-z0-9_.]/.test(before)) {
			const prop = PROP_REF.exec(rest)
			if (prop) {
				chip(prop[1] ?? prop[2])
				i += prop[0].length
				continue
			}
		}
		source += text[i]
		i += 1
	}
	if (!changed) return null
	// A fragment pasted into a formula needn't parse alone, but every
	// character must lex: a stray brace means a reference wasn't understood.
	try {
		if (lexFormula(source).errors.length) return null
	} catch {
		return null
	}
	return { source, refs }
}
