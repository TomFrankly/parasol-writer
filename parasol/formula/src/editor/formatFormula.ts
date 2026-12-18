/**
 * Lays a formula out across lines, changing only whitespace: a call with several arguments breaks
 * onto indented lines (one argument per line, the closing paren on its own) when an argument holds
 * another call, or when it would be wider than MAX_WIDTH on one line. Everything else stays on one
 * line with plain spacing: `a, b`, `x >= 1`, `fn(a)`, `x.fn()`, `-1`, `!a`.
 *
 * Used for formulas the AI writes. A formula with comments or lex errors comes back as it was, and
 * so does any result whose tokens differ from the source's.
 */
import { lexFormula } from '../lexer'
import { FORMULA_INDENT } from './indent'

const MAX_WIDTH = 50
const OPENERS = new Set(['(', '['])
const CLOSERS = new Set([')', ']'])
const WORD_OPS = new Set(['and', 'or', 'not'])

type Tok = { type: string; text: string; width: number }
type Group = { kind: 'group'; open: Tok; close: Tok | null; args: Node[][]; call: boolean }
type Node = Tok | Group

const isGroup = (n: Node): n is Group => (n as Group).kind === 'group'
const first = (n: Node): Tok => (isGroup(n) ? n.open : n)
const last = (n: Node): Tok => (isGroup(n) ? (n.close ?? n.open) : n)

/** A token that ends an operand: a call or index may follow it directly. */
function endsOperand(t: Tok): boolean {
	if (t.type === 'ident') return !WORD_OPS.has(t.text)
	return t.type === 'ref' || t.type === 'string' || t.type === 'number' || CLOSERS.has(t.text)
}

function parse(tokens: Tok[]): Node[][] | null {
	let i = 0
	function args(close: string | null): { args: Node[][]; close: Tok | null } | null {
		const out: Node[][] = [[]]
		while (i < tokens.length) {
			const t = tokens[i]
			if (close && t.text === close && t.type === 'op') {
				i++
				return { args: out, close: t }
			}
			if (t.type === 'op' && CLOSERS.has(t.text)) return null
			if (t.type === 'op' && t.text === ',' && close) {
				out.push([])
				i++
				continue
			}
			const seq = out[out.length - 1]
			if (t.type === 'op' && OPENERS.has(t.text)) {
				const prev = seq[seq.length - 1]
				i++
				const inner = args(t.text === '(' ? ')' : ']')
				if (!inner) return null
				const call = t.text === '(' && !!prev && endsOperand(last(prev))
				seq.push({ kind: 'group', open: t, close: inner.close, args: inner.args, call })
				continue
			}
			seq.push(t)
			i++
		}
		return close ? null : { args: out, close: null }
	}
	const top = args(null)
	return top && top.args.length === 1 ? top.args : null
}

/** The space between two neighbours on one line. */
function gap(prev: Tok | undefined, cur: Tok, prevUnary: boolean): string {
	if (!prev) return ''
	if (prev.type === 'op' && OPENERS.has(prev.text)) return ''
	if (cur.type === 'op' && (CLOSERS.has(cur.text) || cur.text === ',')) return ''
	if (prev.type === 'op' && prev.text === ',') return ' '
	if ((prev.type === 'op' && prev.text === '.') || (cur.type === 'op' && cur.text === '.')) return ''
	if (prevUnary) return ''
	if (cur.type === 'op' && OPENERS.has(cur.text) && endsOperand(prev)) return ''
	return ' '
}

/** A - or ! with no operand before it. */
function isUnary(t: Tok, prev: Tok | undefined): boolean {
	if (t.type !== 'op' || (t.text !== '-' && t.text !== '!')) return false
	return !prev || !endsOperand(prev)
}

function flatWidth(seq: Node[]): number {
	let w = 0
	let prev: Tok | undefined
	let prevUnary = false
	for (const n of seq) {
		w += gap(prev, first(n), prevUnary).length
		if (isGroup(n)) {
			w += n.open.width + (n.close?.width ?? 0)
			n.args.forEach((a, k) => (w += flatWidth(a) + (k ? 2 : 0)))
		} else w += n.width
		prevUnary = !isGroup(n) && isUnary(n, prev)
		prev = last(n)
	}
	return w
}

const hasCall = (seq: Node[]): boolean => seq.some((n) => isGroup(n) && (n.call || n.args.some(hasCall)))

function breaks(g: Group): boolean {
	if (!g.close || (g.args.length === 1 && !g.args[0].length)) return false
	const flat = g.open.width + g.close.width + g.args.reduce((w, a, k) => w + flatWidth(a) + (k ? 2 : 0), 0)
	if (flat > MAX_WIDTH) return true
	return g.call && g.args.length > 1 && g.args.some(hasCall)
}

function render(seq: Node[], depth: number): string {
	let out = ''
	let prev: Tok | undefined
	let prevUnary = false
	for (const n of seq) {
		out += gap(prev, first(n), prevUnary)
		if (isGroup(n)) {
			out += n.open.text
			if (breaks(n)) {
				const pad = FORMULA_INDENT.repeat(depth + 1)
				out += '\n' + n.args.map((a) => pad + render(a, depth + 1)).join(',\n')
				out += '\n' + FORMULA_INDENT.repeat(depth) + n.close!.text
			} else {
				out += n.args.map((a) => render(a, depth)).join(', ')
				out += n.close?.text ?? ''
			}
		} else out += n.text
		prevUnary = !isGroup(n) && isUnary(n, prev)
		prev = last(n)
	}
	return out
}

function tokensOf(source: string, refWidth: (key: string) => number): Tok[] | null {
	const { tokens, errors } = lexFormula(source)
	if (errors.length) return null
	const out: Tok[] = []
	for (const t of tokens) {
		if (t.type === 'ws' || t.type === 'eof') continue
		if (t.type === 'comment' || t.type === 'bad') return null
		const text = source.slice(t.from, t.to)
		out.push({ type: t.type, text, width: t.type === 'ref' ? refWidth((t as { key: string }).key) : text.length })
	}
	return out
}

/** The formula laid out across lines; only whitespace changes. */
export function formatFormula(source: string, refName: (key: string) => string | undefined = () => undefined): string {
	const refWidth = (key: string) => (refName(key) ?? key).length + 2
	const tokens = tokensOf(source, refWidth)
	if (!tokens?.length) return source
	const tree = parse(tokens)
	if (!tree) return source
	const out = render(tree[0], 0)
	const again = tokensOf(out, refWidth)
	if (!again || again.length !== tokens.length || again.some((t, k) => t.text !== tokens[k].text)) return source
	return out
}
