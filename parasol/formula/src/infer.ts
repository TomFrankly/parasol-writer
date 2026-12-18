/**
 * What type a formula gives, worked out from its text without running it: the type a formula
 * property's column takes (a number sorts as a number, a date groups by month). Each function's
 * spec says what it returns; `if`, `ifs`, `ifError`, `let` and `lets` give their branches' type
 * when the branches agree. 'any' means it can't be told before running (the branches differ, or
 * a list item is read); a host then falls back to the values (`resultTypeOf`).
 */
import type { FormulaNode, FormulaRegistry, FormulaValue, FormulaValueType } from './types'
import { parseFormula } from './parser'

export type InferOptions = {
	registry: FormulaRegistry
	/** The type a `{{ref:<key>}}` reads as; unknown keys are 'any'. */
	refType?: (key: string) => FormulaValueType
}

/** Two branches' type: the same one, or 'any'. Empty takes the other's type (a blank branch). */
function join(a: FormulaValueType, b: FormulaValueType): FormulaValueType {
	if (a === b) return a
	if (a === 'empty') return b
	if (b === 'empty') return a
	if ((a === 'text' && b === 'richtext') || (a === 'richtext' && b === 'text')) return 'text'
	return 'any'
}

export function inferFormulaType(source: string, options: InferOptions): FormulaValueType {
	if (!source.trim()) return 'empty'
	const { ast } = parseFormula(source)
	return ast ? inferNodeType(ast, options) : 'any'
}

export function inferNodeType(root: FormulaNode, options: InferOptions): FormulaValueType {
	const names: Record<string, FormulaValueType>[] = [{}]
	const lookup = (name: string): FormulaValueType => {
		for (let i = names.length - 1; i >= 0; i--) if (name in names[i]) return names[i][name]
		return 'any'
	}
	const ty = (node: FormulaNode): FormulaValueType => {
		switch (node.kind) {
			case 'number':
				return 'number'
			case 'text':
				return 'text'
			case 'boolean':
				return 'boolean'
			case 'list':
				return 'list'
			case 'reference':
				return options.refType?.(node.key) ?? 'any'
			case 'variable':
				return lookup(node.name)
			case 'unary':
				return node.op === 'not' ? 'boolean' : 'number'
			case 'binary': {
				if (['or', 'and', '==', '!=', '<', '>', '<=', '>='].includes(node.op)) return 'boolean'
				const l = ty(node.left)
				const r = ty(node.right)
				if (node.op === '+') {
					if (l === 'number' && r === 'number') return 'number'
					if (l === 'text' || r === 'text' || l === 'richtext' || r === 'richtext') return 'text'
					return 'any'
				}
				return l === 'number' && r === 'number' ? 'number' : 'any'
			}
			case 'conditional':
				return join(ty(node.then), ty(node.else))
			case 'index':
				return 'any'
			case 'call':
				return callType(node)
			default:
				return 'any'
		}
	}
	const callType = (node: Extract<FormulaNode, { kind: 'call' }>): FormulaValueType => {
		const spec = options.registry.get(node.name)
		if (!spec) return 'any'
		// A chained call (`x.f(y)`) has its receiver as the first argument.
		const args = node.args
		const name = spec.name.toLowerCase()
		if ('binding' in spec && (spec.binding === 'let' || spec.binding === 'lets')) {
			const scope: Record<string, FormulaValueType> = {}
			names.push(scope)
			for (let i = 0; i + 1 < args.length - 1; i += 2) {
				const n = args[i]
				const v = ty(args[i + 1])
				if (n.kind === 'variable') scope[n.name] = v
			}
			const out = args.length ? ty(args[args.length - 1]) : 'any'
			names.pop()
			return out
		}
		if (spec.returns !== 'any') return spec.returns
		if (name === 'if' && args.length >= 3) return join(ty(args[1]), ty(args[2]))
		if (name === 'if' && args.length === 2) return ty(args[1])
		if (name === 'ifs') {
			let out: FormulaValueType = 'empty'
			for (let i = 1; i < args.length; i += 2) out = join(out, ty(args[i]))
			if (args.length % 2 === 1) out = join(out, ty(args[args.length - 1]))
			return out
		}
		if (name === 'iferror' && args.length >= 2) return join(ty(args[0]), ty(args[1]))
		return 'any'
	}
	return ty(root)
}

/**
 * A formula's type from what it gave in some rows, when the text alone can't say: the type most
 * of the non-empty values have ('empty' when every value was empty).
 */
export function resultTypeOf(values: Iterable<FormulaValue | null>): FormulaValueType {
	const counts = new Map<FormulaValueType, number>()
	for (const v of values) {
		if (!v || v.type === 'empty') continue
		const t = v.type === 'richtext' ? 'text' : v.type
		counts.set(t, (counts.get(t) ?? 0) + 1)
	}
	let best: FormulaValueType = 'empty'
	let most = 0
	for (const [t, n] of counts) if (n > most) [best, most] = [t, n]
	return best
}
