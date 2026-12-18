/** Which call, and which argument, the caret is in. */
import type { FormulaFunctionSpec, FormulaRegistry, FormulaToken } from '../types'

import { lexFormula } from '../lexer'

const KEYWORDS = new Set(['true', 'false', 'and', 'or', 'not'])

export type SignaturePart = {
	text: string
	bold: boolean
}

export type SignatureHint = {
	name: string
	parts: SignaturePart[]
	description: string
}

type OpenCall = {
	name: string | null
	arg: number
	chained: boolean
	list?: boolean
}

export function callAtCaret(
	source: string,
	caret: number,
	registry: FormulaRegistry,
): { name: string; arg: number; chained: boolean; spec: FormulaFunctionSpec } | null {
	let tokens: FormulaToken[]
	try {
		tokens = lexFormula(source.slice(0, caret)).tokens
	} catch {
		return null
	}
	const significant = tokens.filter(
		(token) =>
			token.type !== 'ws' && token.type !== 'comment' && token.type !== 'eof',
	)
	const stack: OpenCall[] = []
	for (let i = 0; i < significant.length; i++) {
		const token = significant[i]
		if (token.type !== 'op') continue
		if (token.value === '(') {
			const prev = significant[i - 1]
			const isFn =
				!!prev &&
				prev.type === 'ident' &&
				!KEYWORDS.has(prev.value.toLowerCase())
			const before = significant[i - 2]
			const chained =
				isFn && !!before && before.type === 'op' && before.value === '.'
			stack.push({
				name: isFn && prev?.type === 'ident' ? prev.value : null,
				arg: 0,
				chained,
			})
		} else if (token.value === '[') {
			stack.push({ name: null, arg: 0, chained: false, list: true })
		} else if (token.value === ')' || token.value === ']') {
			stack.pop()
		} else if (token.value === ',' && stack.length) {
			stack[stack.length - 1].arg++
		}
	}
	for (let i = stack.length - 1; i >= 0; i--) {
		const frame = stack[i]
		if (frame.list || !frame.name) continue
		const spec = registry.get(frame.name)
		if (!spec) continue
		return {
			name: spec.name,
			arg: frame.arg,
			chained: frame.chained,
			spec,
		}
	}
	return null
}

type LetFrame = {
	kind: 'let' | 'lets' | null
	arg: number
	fresh: boolean
	names: { name: string; arg: number }[]
}

/**
 * Names that let() and lets() set: the name arguments, never the body.
 * let(name, value, body) names arg 0. lets() names every even argument
 * before the last, which is the body.
 */
function letNames(tokens: FormulaToken[], registry: FormulaRegistry): Set<string> {
	const names = new Set<string>()
	const stack: LetFrame[] = []
	const close = (frame: LetFrame | undefined) => {
		if (!frame?.kind) return
		for (const entry of frame.names) {
			if (frame.kind === 'let' ? entry.arg === 0 : entry.arg < frame.arg) {
				names.add(entry.name)
			}
		}
	}
	for (let i = 0; i < tokens.length; i++) {
		const token = tokens[i]
		const top = stack[stack.length - 1]
		if (token.type === 'op' && (token.value === '(' || token.value === '[')) {
			const prev = tokens[i - 1]
			const spec = prev?.type === 'ident' ? registry.get(prev.value) : undefined
			const binding =
				token.value === '(' && spec && 'binding' in spec ? spec.binding : null
			stack.push({
				kind: binding === 'let' || binding === 'lets' ? binding : null,
				arg: 0,
				fresh: true,
				names: [],
			})
			continue
		}
		if (token.type === 'op' && (token.value === ')' || token.value === ']')) {
			close(stack.pop())
			continue
		}
		if (!top) continue
		if (token.type === 'op' && token.value === ',') {
			top.arg++
			top.fresh = true
			continue
		}
		if (top.kind && top.fresh && top.arg % 2 === 0 && token.type === 'ident') {
			top.names.push({ name: token.value, arg: top.arg })
		}
		top.fresh = false
	}
	// A call still being typed: the argument under way may be the body.
	while (stack.length) close(stack.pop())
	return names
}

/**
 * A name let() set looks like the page data chip of the same name. When the
 * caret is on one, say which it is. `closed` is true when the caret sits past
 * the brackets that follow the name rather than on the name itself.
 */
function letNameHint(
	source: string,
	caret: number,
	registry: FormulaRegistry,
): { hint: SignatureHint; closed: boolean } | null {
	let tokens: FormulaToken[]
	try {
		tokens = lexFormula(source).tokens
	} catch {
		return null
	}
	const significant = tokens.filter(
		(token) =>
			token.type !== 'ws' && token.type !== 'comment' && token.type !== 'eof',
	)
	const names = letNames(significant, registry)
	if (!names.size) return null
	let at = -1
	let closed = false
	for (let i = 0; i < significant.length; i++) {
		const token = significant[i]
		if (token.type === 'ident' && token.from < caret && token.to >= caret) {
			at = i
			closed = false
			break
		}
		if (token.to > caret) break
		if (token.type === 'ident') {
			at = i
			closed = false
		} else if (token.type === 'op' && (token.value === ')' || token.value === ']')) {
			closed = true
		} else {
			at = -1
		}
	}
	const name = significant[at]
	if (!name || name.type !== 'ident' || !names.has(name.value)) return null
	if (name.to < caret && !closed) return null
	const next = significant[at + 1]
	if (next?.type === 'op' && next.value === '(') return null
	return {
		closed,
		hint: {
			name: name.value,
			parts: [{ text: name.value, bold: true }],
			description: `the name let() set. It is not the field called ${name.value}.`,
		},
	}
}

export function signatureHint(
	source: string,
	caret: number,
	registry: FormulaRegistry,
): SignatureHint | null {
	const named = letNameHint(source, caret, registry)
	const call = callAtCaret(source, caret, registry)
	// Another function's hint wins, unless the caret is on a name right inside let().
	if (named) {
		const binds =
			!!call && 'binding' in call.spec &&
			(call.spec.binding === 'let' || call.spec.binding === 'lets')
		if (!call || (binds && !named.closed)) return named.hint
	}
	if (!call) return null
	let index = call.arg + (call.chained ? 1 : 0)
	const variadic = call.spec.params.findIndex((param) => param.variadic)
	if (variadic >= 0 && index > variadic) index = variadic
	const parts: SignaturePart[] = []
	const labels = call.spec.params.map((param, paramIndex) => {
		const optional = param.optional && !param.variadic ? '?' : ''
		const dots = param.variadic ? '...' : ''
		return {
			text: param.name + dots + optional,
			bold: paramIndex === index,
		}
	})
	if (call.chained && labels.length) {
		parts.push(labels[0], { text: '.', bold: false })
		parts.push({ text: call.spec.name + '(', bold: false })
		labels.slice(1).forEach((label, offset) => {
			if (offset > 0) parts.push({ text: ', ', bold: false })
			parts.push(label)
		})
		parts.push({ text: ')', bold: false })
	} else {
		parts.push({ text: call.spec.name + '(', bold: false })
		labels.forEach((label, offset) => {
			if (offset > 0) parts.push({ text: ', ', bold: false })
			parts.push(label)
		})
		parts.push({ text: ')', bold: false })
	}
	const param = call.spec.params[index]
	return {
		name: call.spec.name,
		parts,
		description: param?.description || call.spec.description,
	}
}
