/** Hand-written lexer. Every token carries source offsets. */
import type { FormulaError, FormulaToken } from './types'

import { FORMULA_LIMITS, formulaFailure } from './values'

const IDENT = /[A-Za-z0-9_]/
const TWO = ['==', '!=', '>=', '<=', '&&', '||']
const ONE = '+-*/%><!?:()[],.'

/** End index of a block comment starting at `from`, or the source length when it never closes. */
export function blockCommentEnd(source: string, from: number): number | null {
	if (!source.startsWith('/*', from)) return null
	const end = source.indexOf('*/', from + 2)
	return end === -1 ? source.length : end + 2
}

/** True when `pos` sits inside a block comment, and not inside a string. */
export function inFormulaComment(source: string, pos: number): boolean {
	let i = 0
	while (i < pos && i < source.length) {
		if (source.startsWith('{{ref:', i)) {
			const end = source.indexOf('}}', i + 6)
			if (end === -1) return false
			i = end + 2
			continue
		}
		if (source[i] === '"') {
			i += 1
			while (i < pos && i < source.length) {
				if (source[i] === '\\' && i + 1 < source.length) {
					i += 2
					continue
				}
				if (source[i] === '"') {
					i += 1
					break
				}
				i += 1
			}
			continue
		}
		const commentTo = blockCommentEnd(source, i)
		if (commentTo !== null) {
			if (commentTo > pos) return true
			i = commentTo
			continue
		}
		i += 1
	}
	return false
}

export function lexFormula(source: string): {
	tokens: FormulaToken[]
	errors: FormulaError[]
} {
	if (source.length > FORMULA_LIMITS.source) {
		formulaFailure(
			'limit',
			'This formula is longer than 10,000 characters.',
			0,
			source.length,
		)
	}
	const tokens: FormulaToken[] = []
	const errors: FormulaError[] = []
	let i = 0

	const push = (token: FormulaToken) => {
		tokens.push(token)
	}

	while (i < source.length) {
		const ch = source[i]
		if (/\s/.test(ch)) {
			let j = i
			while (j < source.length && /\s/.test(source[j])) j += 1
			push({ type: 'ws', value: source.slice(i, j), from: i, to: j })
			i = j
			continue
		}
		if (source.startsWith('{{ref:', i)) {
			const end = source.indexOf('}}', i + 6)
			if (end === -1) {
				errors.push({
					kind: 'syntax',
					message: 'This variable reference is missing "}}".',
					from: i,
					to: source.length,
				})
				push({ type: 'bad', value: source.slice(i), from: i, to: source.length })
				i = source.length
				continue
			}
			const key = source.slice(i + 6, end)
			if (!key) {
				errors.push({
					kind: 'syntax',
					message: 'This variable reference is missing its name.',
					from: i,
					to: end + 2,
				})
			}
			push({ type: 'ref', key, from: i, to: end + 2 })
			i = end + 2
			continue
		}
		if (ch === '"') {
			const start = i
			let j = i + 1
			let out = ''
			let closed = false
			while (j < source.length) {
				const c = source[j]
				if (c === '\\' && j + 1 < source.length) {
					const n = source[j + 1]
					if (n === '"') {
						out += '"'
						j += 2
						continue
					}
					if (n === '\\') {
						out += '\\'
						j += 2
						continue
					}
					if (n === 'n') {
						out += '\n'
						j += 2
						continue
					}
					if (n === 't') {
						out += '\t'
						j += 2
						continue
					}
					if (n === 'u' && /^[0-9a-fA-F]{4}$/.test(source.slice(j + 2, j + 6))) {
						out += String.fromCharCode(
							parseInt(source.slice(j + 2, j + 6), 16),
						)
						j += 6
						continue
					}
					out += '\\' + n
					j += 2
					continue
				}
				if (c === '"') {
					closed = true
					j += 1
					break
				}
				out += c
				j += 1
			}
			push({ type: 'string', value: out, from: start, to: j })
			if (!closed) {
				errors.push({
					kind: 'syntax',
					message: 'This text is missing its closing quote.',
					from: start,
					to: j,
				})
			}
			i = j
			continue
		}
		if (/[0-9]/.test(ch)) {
			const match = /^\d+(\.\d+)?([eE][+-]?\d+)?/.exec(source.slice(i))
			const raw = match?.[0] ?? ch
			push({ type: 'number', value: Number(raw), from: i, to: i + raw.length })
			i += raw.length
			continue
		}
		if (/[A-Za-z_]/.test(ch)) {
			let j = i
			while (j < source.length && IDENT.test(source[j])) j += 1
			push({ type: 'ident', value: source.slice(i, j), from: i, to: j })
			i = j
			continue
		}
		if (source.startsWith('/*', i)) {
			const end = source.indexOf('*/', i + 2)
			const commentTo = end === -1 ? source.length : end + 2
			if (end === -1) {
				errors.push({
					kind: 'syntax',
					message: 'This comment is missing "*/".',
					from: i,
					to: source.length,
				})
			}
			push({
				type: 'comment',
				value: source.slice(i, commentTo),
				from: i,
				to: commentTo,
			})
			i = commentTo
			continue
		}
		const two = source.slice(i, i + 2)
		if (TWO.includes(two)) {
			push({ type: 'op', value: two, from: i, to: i + 2 })
			i += 2
			continue
		}
		if (ONE.includes(ch)) {
			push({ type: 'op', value: ch, from: i, to: i + 1 })
			i += 1
			continue
		}
		push({ type: 'bad', value: ch, from: i, to: i + 1 })
		errors.push({
			kind: 'syntax',
			message: `"${ch}" isn't valid here.`,
			from: i,
			to: i + 1,
		})
		i += 1
	}
	push({ type: 'eof', from: source.length, to: source.length })
	return { tokens, errors }
}
