/** Recursive-descent parser. Recovers and returns every syntax error it can. */
import type { FormulaError, FormulaNode, FormulaToken } from './types'

import { lexFormula } from './lexer'
import { FORMULA_LIMITS } from './values'

const BIN: Record<string, [number, number]> = {
	or: [2, 3],
	and: [3, 4],
	'==': [4, 5],
	'!=': [4, 5],
	'<': [5, 6],
	'>': [5, 6],
	'<=': [5, 6],
	'>=': [5, 6],
	'+': [6, 7],
	'-': [6, 7],
	'*': [7, 8],
	'/': [7, 8],
	'%': [7, 8],
}

type Significant = Exclude<FormulaToken, { type: 'ws' } | { type: 'comment' }>

function opName(token: Significant): string | null {
	if (token.type === 'op') {
		if (token.value === '&&') return 'and'
		if (token.value === '||') return 'or'
		return token.value
	}
	if (token.type === 'ident' && (token.value === 'and' || token.value === 'or')) {
		return token.value
	}
	return null
}

function isOp(token: Significant, value: string): boolean {
	return token.type === 'op' && token.value === value
}

export function parseFormula(source: string): {
	ast: FormulaNode | null
	errors: FormulaError[]
} {
	if (source.length > FORMULA_LIMITS.source) {
		return {
			ast: null,
			errors: [
				{
					kind: 'limit',
					message: 'This formula is longer than 10,000 characters.',
					from: 0,
					to: source.length,
				},
			],
		}
	}
	const lexed = lexFormula(source)
	const tokens = lexed.tokens.filter(
		(token) => token.type !== 'ws' && token.type !== 'comment',
	) as Significant[]
	const errors = lexed.errors.slice()
	let pos = 0
	let depth = 0

	const peek = () => tokens[pos]
	const next = () => tokens[pos++]
	const text = (token: Significant) =>
		token.type === 'eof' ? 'the end' : `"${source.slice(token.from, token.to)}"`

	const errorNode = (
		message: string,
		from: number,
		to: number,
	): FormulaNode => {
		errors.push({
			kind: 'syntax',
			message,
			from,
			to: Math.max(to, from),
		})
		return { kind: 'error', from, to: Math.max(to, from) }
	}

	function starts(token: Significant): boolean {
		if (
			token.type === 'number' ||
			token.type === 'string' ||
			token.type === 'ref' ||
			token.type === 'ident'
		) {
			return true
		}
		return token.type === 'op' && '-!(['.includes(token.value)
	}

	function prefix(): FormulaNode {
		const token = peek()
		if (token.type === 'bad') {
			next()
			if (starts(peek())) return prefix()
			return { kind: 'error', from: token.from, to: token.to }
		}
		if (!starts(token)) {
			const from = token.type === 'eof' ? Math.max(0, token.from - 1) : token.from
			const to = token.type === 'eof' ? token.from : token.to
			const message =
				token.type === 'eof' ?
					'The formula ends too soon.'
				:	`Didn't expect ${text(token)} here.`
			const node = errorNode(message, from, to)
			if (token.type !== 'eof') next()
			if (starts(peek())) return prefix()
			return node
		}
		next()
		if (token.type === 'number') {
			return { kind: 'number', value: token.value, from: token.from, to: token.to }
		}
		if (token.type === 'string') {
			return { kind: 'text', value: token.value, from: token.from, to: token.to }
		}
		if (token.type === 'ref') {
			return { kind: 'reference', key: token.key, from: token.from, to: token.to }
		}
		if (token.type === 'ident') {
			if (token.value === 'true' || token.value === 'false') {
				return {
					kind: 'boolean',
					value: token.value === 'true',
					from: token.from,
					to: token.to,
				}
			}
			if (token.value === 'not') {
				const exprNode = expr(9)
				return {
					kind: 'unary',
					op: 'not',
					expr: exprNode,
					from: token.from,
					to: exprNode.to,
				}
			}
			if (!isOp(peek(), '(')) {
				return {
					kind: 'variable',
					name: token.value,
					from: token.from,
					to: token.to,
				}
			}
			const open = next()
			const call = args(open, token.value, token.from, token.to, false, token.from)
			return call
		}
		if (token.type === 'op' && (token.value === '-' || token.value === '!')) {
			const exprNode = expr(9)
			return {
				kind: 'unary',
				op: token.value === '-' ? 'neg' : 'not',
				expr: exprNode,
				from: token.from,
				to: exprNode.to,
			}
		}
		if (token.type === 'op' && token.value === '(') {
			const inner = expr(0)
			if (!isOp(peek(), ')')) {
				errorNode('Missing ")".', token.from, peek().from)
				return { ...inner, from: token.from, to: inner.to }
			}
			const close = next()
			return { ...inner, from: token.from, to: close.to }
		}
		if (token.type === 'op' && token.value === '[') {
			const items: FormulaNode[] = []
			if (!isOp(peek(), ']')) {
				for (;;) {
					items.push(expr(0))
					if (isOp(peek(), ',')) {
						next()
						if (isOp(peek(), ']')) break
						continue
					}
					break
				}
			}
			if (!isOp(peek(), ']')) {
				const node = errorNode(
					'Missing "]" to close this list.',
					token.from,
					peek().from,
				)
				return {
					kind: 'list',
					items,
					from: token.from,
					to: node.to,
				}
			}
			const close = next()
			return { kind: 'list', items, from: token.from, to: close.to }
		}
		return errorNode(`Didn't expect ${text(token)} here.`, token.from, token.to)
	}

	function args(
		open: Significant,
		name: string,
		nameFrom: number,
		nameTo: number,
		chained: boolean,
		from: number,
	): FormulaNode {
		const list: FormulaNode[] = []
		if (isOp(peek(), ')')) {
			const close = next()
			return {
				kind: 'call',
				name,
				args: list,
				from,
				to: close.to,
				nameFrom,
				nameTo,
				chained,
			}
		}
		for (;;) {
			if (peek().type === 'eof' || isOp(peek(), ')')) break
			list.push(expr(0))
			if (isOp(peek(), ',')) {
				next()
				continue
			}
			break
		}
		if (!isOp(peek(), ')')) {
			errorNode('Missing ")" to close this function.', open.from, peek().from)
			const end = list.length ? list[list.length - 1].to : open.to
			return {
				kind: 'call',
				name,
				args: list,
				from,
				to: end,
				nameFrom,
				nameTo,
				chained,
			}
		}
		const close = next()
		return {
			kind: 'call',
			name,
			args: list,
			from,
			to: close.to,
			nameFrom,
			nameTo,
			chained,
		}
	}

	function expr(minBp: number): FormulaNode {
		if (++depth > FORMULA_LIMITS.depth) {
			depth -= 1
			const token = peek()
			errors.push({
				kind: 'limit',
				message: 'This formula is nested too deeply.',
				from: token.from,
				to: token.to,
			})
			return { kind: 'error', from: token.from, to: token.to }
		}
		let left = prefix()
		for (;;) {
			const token = peek()
			const op = opName(token)
			if (op === '.') {
				next()
				const name = peek()
				if (name.type !== 'ident') {
					errorNode(
						'Expected a function name after ".".',
						token.from,
						Math.max(name.to, token.to),
					)
					break
				}
				next()
				if (!isOp(peek(), '(')) {
					errorNode(
						'Expected "(" after the function name.',
						name.from,
						name.to,
					)
					left = {
						kind: 'call',
						name: name.value,
						args: [left],
						from: left.from,
						to: name.to,
						nameFrom: name.from,
						nameTo: name.to,
						chained: true,
					}
					continue
				}
				const open = next()
				const call = args(
					open,
					name.value,
					name.from,
					name.to,
					true,
					left.from,
				)
				if (call.kind === 'call') call.args = [left, ...call.args]
				left = call
				continue
			}
			if (op === '[') {
				next()
				const index = expr(0)
				if (!isOp(peek(), ']')) {
					errorNode('Missing "]".', token.from, peek().from)
					left = {
						kind: 'index',
						expr: left,
						index,
						from: left.from,
						to: index.to,
					}
					continue
				}
				const close = next()
				left = {
					kind: 'index',
					expr: left,
					index,
					from: left.from,
					to: close.to,
				}
				continue
			}
			if (op === '?') {
				if (1 < minBp) break
				next()
				const then = expr(0)
				if (!isOp(peek(), ':')) {
					errorNode(
						'This "?" needs a ":" and a value for when the condition is false.',
						token.from,
						token.to,
					)
					left = {
						kind: 'conditional',
						condition: left,
						then,
						else: { kind: 'error', from: token.from, to: token.to },
						from: left.from,
						to: then.to,
					}
					continue
				}
				next()
				const otherwise = expr(1)
				left = {
					kind: 'conditional',
					condition: left,
					then,
					else: otherwise,
					from: left.from,
					to: otherwise.to,
				}
				continue
			}
			const binding = op ? BIN[op] : undefined
			if (!binding || binding[0] < minBp) break
			next()
			const right = expr(binding[1])
			left = {
				kind: 'binary',
				op: op as Extract<FormulaNode, { kind: 'binary' }>['op'],
				left,
				right,
				from: left.from,
				to: right.to,
			}
		}
		depth -= 1
		return left
	}

	if (peek().type === 'eof') {
		return { ast: null, errors }
	}
	const ast = expr(0)
	if (peek().type !== 'eof' && peek().type !== 'bad') {
		const token = peek()
		errorNode(
			`Didn't expect ${text(token)} here.`,
			token.from,
			token.to || token.from,
		)
	}
	return { ast, errors }
}
