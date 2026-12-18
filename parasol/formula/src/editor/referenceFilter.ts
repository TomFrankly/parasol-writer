/** What the reference list filters on. Pure functions of the source and caret. */
import type { FormulaChoices, FormulaVariableOption } from './types'
import type { FormulaFunctionSpec, FormulaNode, FormulaRef, FormulaRegistry, FormulaValueType } from '../types'

import { blockCommentEnd, inFormulaComment } from '../lexer'
import { parseFormula } from '../parser'
import { FORMULA_CATEGORIES } from '../registry'

const IDENT = /[A-Za-z0-9_]/

export type CaretContext =
	| { mode: 'none' }
	| { mode: 'word'; word: string; from: number; to: number }
	| { mode: 'at'; word: string; from: number; to: number }
	| {
			mode: 'chain'
			word: string
			from: number
			to: number
			receiverSource: string
	  }

export type FormulaListRow =
	| {
			kind: 'var'
			name: string
			key: string
			value: string
			section: string
			ref: FormulaRef
	  }
	| { kind: 'const'; name: string; description: string; section: string }
	| { kind: 'binding'; name: string; description: string; section: string }
	| {
			kind: 'fn'
			name: string
			description: string
			section: string
			spec: FormulaFunctionSpec
	  }
	/** Opens the property's options in the list. */
	| { kind: 'choices'; name: string; description: string; section: string }
	/** One option, inside the opened options. */
	| { kind: 'choice'; name: string; description: string; section: string; ref: FormulaRef }
	/** Makes an option from the typed name, inside the opened options. */
	| { kind: 'create'; name: string; description: string; section: string }

export const FORMULA_CONSTANTS: { name: string; description: string }[] = [
	{ name: 'true', description: 'The boolean true.' },
	{ name: 'false', description: 'The boolean false.' },
]

function inString(src: string, caret: number): boolean {
	let open = false
	for (let i = 0; i < caret; i++) {
		if (src[i] === '\\' && open) {
			i++
			continue
		}
		if (!open) {
			const commentTo = blockCommentEnd(src, i)
			if (commentTo !== null) {
				if (commentTo >= caret) return false
				i = commentTo - 1
				continue
			}
		}
		if (src[i] === '"') open = !open
	}
	return open
}

function refTokenStart(src: string, end: number): number | null {
	if (src[end - 1] !== '}') return null
	const start = src.lastIndexOf('{{ref:', end - 1)
	if (start < 0) return null
	if (src.indexOf('}}', start) + 2 !== end) return null
	return start
}

/** Start of the value before a `.`, treating `{{ref:key}}` as one chip. */
function receiverStart(src: string, dot: number): number {
	let j = dot
	for (;;) {
		if (j <= 0) return 0
		const refStart = refTokenStart(src, j)
		if (refStart != null) {
			j = refStart
			continue
		}
		const ch = src[j - 1]
		if (ch === ')' || ch === ']') {
			let depth = 0
			let k = j - 1
			for (; k >= 0; k--) {
				const c = src[k]
				if (c === '"') {
					k--
					while (k >= 0 && src[k] !== '"') k--
					continue
				}
				if (c === ')' || c === ']') depth++
				else if (c === '(' || c === '[') {
					depth--
					if (depth === 0) break
				}
			}
			j = Math.max(k, 0)
			while (j > 0 && IDENT.test(src[j - 1])) j--
		} else if (ch === '"') {
			let k = j - 2
			while (k >= 0 && src[k] !== '"') k--
			j = Math.max(k, 0)
		} else if (IDENT.test(ch)) {
			while (j > 0 && IDENT.test(src[j - 1])) j--
		} else {
			return j
		}
	}
}

export function caretContext(source: string, caret: number): CaretContext {
	const c = Math.max(0, Math.min(caret, source.length))
	if (inString(source, c) || inFormulaComment(source, c)) return { mode: 'none' }
	let i = c
	while (i > 0 && IDENT.test(source[i - 1])) i--
	let to = c
	while (to < source.length && IDENT.test(source[to])) to++
	const word = source.slice(i, c)
	if (i > 0 && source[i - 1] === '@') {
		return { mode: 'at', word, from: i - 1, to }
	}
	if (
		i > 0 &&
		source[i - 1] === '.' &&
		!/^\d/.test(word) &&
		!(i > 1 && /\d/.test(source[i - 2]) && !word)
	) {
		const start = receiverStart(source, i - 1)
		return {
			mode: 'chain',
			word,
			from: i,
			to,
			receiverSource: source.slice(start, i - 1),
		}
	}
	if (word && /^[A-Za-z_]/.test(word)) {
		return { mode: 'word', word, from: i, to }
	}
	return { mode: 'none' }
}

function rank(name: string, query: string): number {
	return name.toLowerCase().startsWith(query) ? 0 : 1
}

function nameKey(name: string): string {
	return name.trim().toLowerCase()
}

/** Names that appear more than once, compared without case. */
function repeatedNames(variables: FormulaVariableOption[]): Set<string> {
	const counts = new Map<string, number>()
	for (const variable of variables) {
		const key = nameKey(variable.name)
		counts.set(key, (counts.get(key) ?? 0) + 1)
	}
	const repeated = new Set<string>()
	for (const [key, count] of counts) {
		if (count > 1) repeated.add(key)
	}
	return repeated
}

/** Source, then plugin, then group. The first one that is set. */
function originLabel(variable: FormulaVariableOption): string {
	const ref = variable.ref
	const source = ref.source?.trim()
	if (source) return source
	const plugin = ref.plugin?.trim()
	if (plugin) return plugin
	return ref.group?.trim() || ''
}

/**
 * A shared name keeps its pill. The description leads with where the item
 * came from, so two Titles can be told apart.
 */
function listedValue(
	variable: FormulaVariableOption,
	repeated: Set<string>,
): string {
	const value = variable.value
	if (!repeated.has(nameKey(variable.name))) return value
	const label = originLabel(variable)
	if (!label) return value
	if (!value) return label
	return `${label} · ${value}`
}

function nodeChildren(node: FormulaNode): FormulaNode[] {
	switch (node.kind) {
		case 'call':
			return node.args
		case 'list':
			return node.items
		case 'unary':
			return [node.expr]
		case 'binary':
			return [node.left, node.right]
		case 'conditional':
			return [node.condition, node.then, node.else]
		case 'index':
			return [node.expr, node.index]
		default:
			return []
	}
}

function covers(node: FormulaNode, caret: number): boolean {
	return caret >= node.from && caret <= node.to
}

function bindingName(node: FormulaNode): string | null {
	if (node.kind !== 'variable' || !node.name) return null
	return node.name
}

function uniqueNames(names: string[]): string[] {
	const seen = new Set<string>()
	const out: string[] = []
	for (const name of names) {
		if (seen.has(name)) continue
		seen.add(name)
		out.push(name)
	}
	return out
}

/** Names from let() and lets() that are in scope at the caret. */
export function definedNamesAt(source: string, caret: number): string[] {
	const parsed = parseFormula(source)
	if (!parsed.ast) return []
	const at = Math.max(0, Math.min(caret, source.length))

	function walk(node: FormulaNode): string[] {
		if (node.kind === 'call') {
			const called = node.name.toLowerCase()
			if (called === 'let' || called === 'lets') return walkLet(node)
		}
		for (const child of nodeChildren(node)) {
			if (covers(child, at)) return walk(child)
		}
		return []
	}

	function walkLet(node: Extract<FormulaNode, { kind: 'call' }>): string[] {
		const args = node.args
		if (node.name.toLowerCase() === 'let') {
			if (args.length < 3) return []
			const name = bindingName(args[0])
			const body = args[2]
			const inBody =
				at >= body.from &&
				at <= node.to &&
				!covers(args[0], at) &&
				!covers(args[1], at)
			if (inBody) {
				const inner = walk(body)
				return name ? uniqueNames([name, ...inner]) : inner
			}
			if (covers(args[1], at)) return walk(args[1])
			return []
		}
		const pairs: { name: string; value: FormulaNode }[] = []
		let index = 0
		for (; index + 1 < args.length; index += 2) {
			const name = bindingName(args[index])
			if (name) pairs.push({ name, value: args[index + 1] })
		}
		const body = index < args.length ? args[index] : null
		if (body && at >= body.from && at <= node.to) {
			const earlier = pairs.map((pair) => pair.name)
			return uniqueNames([...earlier, ...walk(body)])
		}
		for (let pairIndex = 0; pairIndex < pairs.length; pairIndex++) {
			const value = pairs[pairIndex].value
			if (!covers(value, at)) continue
			const earlier = pairs.slice(0, pairIndex).map((pair) => pair.name)
			return uniqueNames([...earlier, ...walk(value)])
		}
		return []
	}

	if (!covers(parsed.ast, at)) return []
	return walk(parsed.ast)
}

export function referenceRows(input: {
	context: CaretContext
	receiverType: FormulaValueType | null
	variables: FormulaVariableOption[]
	registry: FormulaRegistry
	source?: string
	caret?: number
	tab?: string
	place?: 'block' | 'inline'
	/** The property whose options the list can open. */
	choices?: Pick<FormulaChoices, 'property' | 'noun'>
}): FormulaListRow[] {
	const ctx = input.context
	const query = (ctx.mode === 'none' ? '' : ctx.word).toLowerCase()
	const matches = (name: string) =>
		!query || name.toLowerCase().includes(query)
	const rows: FormulaListRow[] = []
	if (input.choices && ctx.mode !== 'chain') {
		const name = `${input.choices.property} ${input.choices.noun}s`
		if (matches(name) || matches(name.replace(/\s+/g, ''))) {
			rows.push({
				kind: 'choices',
				name,
				description:
					input.choices.noun === 'page' ?
						'Pick a page, or make a new one'
					:	'Pick an option, or make a new one',
				section: 'This property',
			})
		}
	}
	const repeated = repeatedNames(input.variables)
	if (ctx.mode !== 'chain' && ctx.mode !== 'at' && input.source != null && input.caret != null) {
		for (const name of definedNamesAt(input.source, input.caret)) {
			if (!matches(name)) continue
			rows.push({
				kind: 'binding',
				name,
				description: 'User-defined variable.',
				section: 'Variables',
			})
		}
	}
	if (ctx.mode !== 'chain') {
		const vars = input.variables
			.filter((variable) => {
				const compact = variable.name.replace(/\s+/g, '')
				const label = originLabel(variable)
				const labeled = repeated.has(nameKey(variable.name)) && !!label
				return matches(variable.name) || matches(compact) || (labeled && matches(label))
			})
			.sort((a, b) => rank(a.name, query) - rank(b.name, query))
		const pageData = vars.filter((variable) => variable.section !== 'Developer')
		const developer = vars.filter((variable) => variable.section === 'Developer')
		for (const variable of [...pageData, ...developer]) {
			rows.push({
				kind: 'var',
				name: variable.name,
				key: variable.key,
				value: listedValue(variable, repeated),
				section: variable.section === 'Developer' ? 'Developer' : 'Fields',
				ref: variable.ref,
			})
		}
	}
	if (ctx.mode === 'none' || ctx.mode === 'word') {
		for (const constant of FORMULA_CONSTANTS) {
			if (!matches(constant.name)) continue
			rows.push({
				kind: 'const',
				name: constant.name,
				description: constant.description,
				section: 'Built-ins',
			})
		}
	}
	if (ctx.mode !== 'at') {
		const pool =
			ctx.mode === 'chain' ?
				input.registry.chainableFor(input.receiverType)
			:	input.registry.list()
		const hideBlockFns = input.place === 'inline'
		for (const category of FORMULA_CATEGORIES) {
			const fns = pool
				.filter(
					(spec) =>
						spec.category === category.id &&
						matches(spec.name) &&
						!(hideBlockFns && spec.returns === 'blocks'),
				)
				.sort((a, b) => rank(a.name, query) - rank(b.name, query))
			for (const spec of fns) {
				rows.push({
					kind: 'fn',
					name: spec.name,
					description: spec.description,
					section: category.label,
					spec,
				})
			}
		}
	}
	const tab = input.tab || 'all'
	if (tab === 'all') return rows
	if (tab === 'data') return rows.filter((row) => row.kind === 'var' || row.kind === 'choices')
	return rows.filter((row) => row.kind === 'fn' && row.spec.category === tab)
}

/** Sections that start collapsed. Everything else starts open. */
export const FORMULA_SECTIONS_CLOSED = ['Developer'] as const

export type FormulaListBlock = {
	section: string
	open: boolean
	rows: FormulaListRow[]
}

export function initialCollapsedSections(): Record<string, boolean> {
	return Object.fromEntries(FORMULA_SECTIONS_CLOSED.map((section) => [section, true]))
}

/** Groups rows under their headers. A closed section keeps its header and hides its rows. */
export function formulaListBlocks(
	rows: FormulaListRow[],
	collapsed: Readonly<Record<string, boolean>>,
	showAll: boolean,
): FormulaListBlock[] {
	const blocks: FormulaListBlock[] = []
	for (const row of rows) {
		let block = blocks[blocks.length - 1]
		if (!block || block.section !== row.section) {
			const open = showAll || !collapsed[row.section]
			block = { section: row.section, open, rows: [] }
			blocks.push(block)
		}
		if (block.open) block.rows.push(row)
	}
	return blocks
}

export function referenceTabIds(
	rows: FormulaListRow[],
): { id: string; label: string }[] {
	const tabs = [{ id: 'all', label: 'All' }]
	if (rows.some((row) => row.kind === 'var')) {
		tabs.push({ id: 'data', label: 'Fields' })
	}
	for (const category of FORMULA_CATEGORIES) {
		if (
			rows.some(
				(row) => row.kind === 'fn' && row.spec.category === category.id,
			)
		) {
			tabs.push({ id: category.id, label: category.label })
		}
	}
	return tabs
}

/**
 * The rows inside an opened options list: the choices whose names hold
 * `query`, best match first, and a row to make one when `query` names none.
 */
export function choiceRows(
	found: FormulaRef[],
	query: string,
	choices: Pick<FormulaChoices, 'property' | 'noun'> & { canCreate: boolean },
): FormulaListRow[] {
	const typed = query.trim()
	const needle = typed.toLowerCase()
	const section = `${choices.property} ${choices.noun}s`
	const rows: FormulaListRow[] = found
		.filter((ref) => !needle || (ref.name || '').toLowerCase().includes(needle))
		.sort((a, b) => rank(a.name || '', needle) - rank(b.name || '', needle))
		.map((ref) => ({
			kind: 'choice',
			name: ref.name || 'Untitled',
			description: '',
			section,
			ref,
		}))
	const exact = found.some((ref) => (ref.name || '').trim().toLowerCase() === needle)
	if (typed && !exact && choices.canCreate) {
		rows.push({
			kind: 'create',
			name: typed,
			description: choices.noun === 'page' ? 'New page' : 'New option',
			section,
		})
	}
	return rows
}

/**
 * What the user has typed since opening the options at `from`, or null when
 * the caret has left that stretch (moved before it, or onto another line).
 */
export function choiceQuery(source: string, from: number, caret: number): string | null {
	if (caret < from || from > source.length) return null
	const typed = source.slice(from, caret)
	if (typed.includes('\n') || typed.includes('{{ref:')) return null
	return typed
}
