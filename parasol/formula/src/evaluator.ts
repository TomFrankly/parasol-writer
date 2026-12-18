/** Evaluates a formula against an explicit scope. No eval, no globals. */
import type { FormulaCallContext, FormulaEachSpec, FormulaError, FormulaEvalOptions, FormulaImage, FormulaImageLoad, FormulaLetSpec, FormulaNode, FormulaRegistry, FormulaThunk, FormulaValue } from './types'

import { compareFormulaValues } from './functions/list'
import { FormulaImagePending, imageKey } from './image'
import { sameBranches } from './functions/logic'
import { parseFormula } from './parser'
import { markedAt } from './marked'
import { graphemes } from './text'
import {
	EMPTY,
	FormulaFailure,
	FORMULA_LIMITS,
	formatFormulaValue,
	listOf,
	makeBoolean,
	makeList,
	makeNumber,
	makeRichText,
	makeText,
	textOf,
	textRuns,
	typeLabel,
	valuesEqual,
} from './values'

export type FormulaRun = {
	value: FormulaValue | null
	errors: FormulaError[]
	/**
	 * Set when an image function needed an image nobody has loaded yet.
	 * `runFormulaAsync` loads it and runs again.
	 */
	pending?: FormulaImage
}

function failureError(error: FormulaFailure): FormulaError {
	return {
		kind: error.kind,
		message: error.message,
		from: error.from,
		to: error.to,
	}
}

export function evaluateFormula(
	ast: FormulaNode,
	options: FormulaEvalOptions,
): FormulaValue {
	const state = {
		scope: options.scope ?? {},
		bindings: Object.create(null) as Record<string, FormulaValue>,
		steps: 0,
		textWork: 0,
	}
	const now = options.now ?? (() => new Date())
	const ctx: FormulaCallContext = {
		fail: (message) => {
			throw new FormulaFailure('runtime', message)
		},
		charge: (characters) => {
			state.textWork += characters
			if (state.textWork > FORMULA_LIMITS.textWork) {
				throw new FormulaFailure(
					'limit',
					'This formula reads too much text to calculate.',
				)
			}
		},
		now,
		markType: (message, from, to) => {
			const error = new FormulaFailure('type', message, from, to, true)
			if (!remember(error)) throw error
		},
		imageInfo: options.imageInfo,
		regex: options.regex,
	}

	const ev = (node: FormulaNode): FormulaValue => {
		state.steps += 1
		if (state.steps > FORMULA_LIMITS.steps) {
			throw new FormulaFailure(
				'limit',
				'This formula takes too many steps to calculate.',
				node.from,
				node.to,
				true,
			)
		}
		try {
			return evInner(node)
		} catch (error) {
			if (error instanceof FormulaFailure && !error.located) {
				error.from = node.from
				error.to = node.to
				error.located = true
			}
			if (error instanceof FormulaFailure && remember(error)) return EMPTY
			throw error
		}
	}

	const collected = options.collect
	function remember(error: FormulaFailure): boolean {
		if (!collected) return false
		if (
			error.kind !== 'type' &&
			error.kind !== 'arity' &&
			error.kind !== 'unknownFunction'
		) {
			return false
		}
		const next = failureError(error)
		const seen = collected.some(
			(item) =>
				item.kind === next.kind &&
				item.from === next.from &&
				item.to === next.to &&
				item.message === next.message,
		)
		if (!seen) collected.push(next)
		return true
	}

	const boolOf = (node: FormulaNode): boolean => {
		const value = ev(node)
		if (value.type === 'boolean') return value.value
		if (value.type === 'empty') return false
		throw new FormulaFailure(
			'type',
			`Expected true or false, but got ${typeLabel(value.type)}.`,
			node.from,
			node.to,
			true,
		)
	}

	const numOf = (node: FormulaNode, op: string): number => {
		const value = ev(node)
		if (value.type === 'number') return value.value
		throw new FormulaFailure(
			'type',
			`"${op}" needs numbers, but got ${typeLabel(value.type)}.`,
			node.from,
			node.to,
			true,
		)
	}

	function evInner(node: FormulaNode): FormulaValue {
		switch (node.kind) {
			case 'number':
				return makeNumber(node.value)
			case 'text':
				return makeText(node.value, ctx)
			case 'boolean':
				return makeBoolean(node.value)
			case 'reference':
				return state.scope[node.key] ?? options.resolveVariable(node.key)
			case 'list':
				return makeList(node.items.map(ev))
			case 'error':
				throw new FormulaFailure(
					'syntax',
					"This part of the formula couldn't be read.",
					node.from,
					node.to,
					true,
				)
			case 'unary':
				return node.op === 'neg' ?
						makeNumber(-numOf(node.expr, '-'))
					:	makeBoolean(!boolOf(node.expr))
			case 'conditional': {
				const taken = boolOf(node.condition)
				const branch = (child: FormulaNode): FormulaThunk => {
					const run = (() => ev(child)) as FormulaThunk
					run.from = child.from
					run.to = child.to
					return run
				}
				const branched = sameBranches(
					'The ternary',
					[branch(node.then), branch(node.else)],
					ctx,
				)
				const index = taken ? 0 : 1
				const error = branched.runtime[index]
				if (error) throw error
				return branched.values[index]
			}
			case 'index':
				return indexValue(ev(node.expr), ev(node.index), node, ctx)
			case 'binary':
				return binaryValue(node, ev, boolOf, numOf, ctx)
			case 'variable':
				return readBinding(state.bindings, node.name, node, options.registry)
			case 'call':
				return callValue(node, ev, boolOf, options.registry, ctx, scoped)
		}
	}

	function scoped<T>(
		apply: (bindings: Record<string, FormulaValue>) => void,
		run: () => T,
	): T {
		const previous = state.bindings
		const next = Object.create(null) as Record<string, FormulaValue>
		for (const key of Object.keys(previous)) next[key] = previous[key]
		state.bindings = next
		try {
			apply(next)
			return run()
		} finally {
			state.bindings = previous
		}
	}

	return ev(ast)
}

function indexValue(
	target: FormulaValue,
	index: FormulaValue,
	node: Extract<FormulaNode, { kind: 'index' }>,
	ctx: FormulaCallContext,
): FormulaValue {
	if (index.type !== 'number') {
		throw new FormulaFailure(
			'type',
			'A list index must be a number.',
			node.index.from,
			node.index.to,
			true,
		)
	}
	const at = Math.trunc(index.value)
	if (target.type === 'list' || target.type === 'empty') {
		return listOf(target).at(at) ?? EMPTY
	}
	if (target.type === 'text' || target.type === 'richtext') {
		return markedAt(target, graphemes(textOf(target), ctx), at, ctx)
	}
	throw new FormulaFailure(
		'type',
		`Only lists and text can be indexed, but this is ${typeLabel(target.type)}.`,
		node.expr.from,
		node.expr.to,
		true,
	)
}

function binaryValue(
	node: Extract<FormulaNode, { kind: 'binary' }>,
	ev: (node: FormulaNode) => FormulaValue,
	boolOf: (node: FormulaNode) => boolean,
	numOf: (node: FormulaNode, op: string) => number,
	ctx: FormulaCallContext,
): FormulaValue {
	const op = node.op
	if (op === 'and') return makeBoolean(boolOf(node.left) && boolOf(node.right))
	if (op === 'or') return makeBoolean(boolOf(node.left) || boolOf(node.right))
	if (op === '==') return makeBoolean(valuesEqual(ev(node.left), ev(node.right)))
	if (op === '!=') return makeBoolean(!valuesEqual(ev(node.left), ev(node.right)))
	if (op === '+') {
		const left = ev(node.left)
		const right = ev(node.right)
		if (left.type === 'richtext' || right.type === 'richtext') {
			return makeRichText([...textRuns(left), ...textRuns(right)], ctx)
		}
		if (left.type === 'number' && right.type === 'number') {
			return makeNumber(left.value + right.value)
		}
		if (
			left.type === 'text' ||
			right.type === 'text' ||
			left.type === 'empty' ||
			right.type === 'empty'
		) {
			return makeText(
				formatFormulaValue(left) + formatFormulaValue(right),
				ctx,
			)
		}
		throw new FormulaFailure(
			'type',
			`Can't add ${typeLabel(left.type)} and ${typeLabel(right.type)}.`,
			node.from,
			node.to,
			true,
		)
	}
	if (op === '<' || op === '>' || op === '<=' || op === '>=') {
		const left = ev(node.left)
		const right = ev(node.right)
		let x: number
		let y: number
		if (left.type === 'number' && right.type === 'number') {
			x = left.value
			y = right.value
		} else if (left.type === 'date' && right.type === 'date') {
			x = Date.parse(left.value.start)
			y = Date.parse(right.value.start)
		} else if (
			(left.type === 'text' || left.type === 'richtext') &&
			(right.type === 'text' || right.type === 'richtext')
		) {
			x = textOf(left).localeCompare(textOf(right))
			y = 0
		} else {
			throw new FormulaFailure(
				'type',
				`Can't compare ${typeLabel(left.type)} with ${typeLabel(right.type)}.`,
				node.from,
				node.to,
				true,
			)
		}
		const ok =
			op === '<' ? x < y
			: op === '>' ? x > y
			: op === '<=' ? x <= y
			: x >= y
		return makeBoolean(ok)
	}
	const left = numOf(node.left, op)
	const right = numOf(node.right, op)
	if ((op === '/' || op === '%') && right === 0) {
		throw new FormulaFailure(
			'runtime',
			"Can't divide by zero.",
			node.right.from,
			node.right.to,
			true,
		)
	}
	const value =
		op === '-' ? left - right
		: op === '*' ? left * right
		: op === '/' ? left / right
		: left % right
	return makeNumber(value)
}

function callValue(
	node: Extract<FormulaNode, { kind: 'call' }>,
	ev: (node: FormulaNode) => FormulaValue,
	boolOf: (node: FormulaNode) => boolean,
	registry: FormulaRegistry,
	ctx: FormulaCallContext,
	scoped: <T>(
		apply: (bindings: Record<string, FormulaValue>) => void,
		run: () => T,
	) => T,
): FormulaValue {
	const spec = registry.get(node.name)
	if (!spec) {
		throw new FormulaFailure(
			'unknownFunction',
			node.name === 'prop' ?
				"prop() isn't a function here. Type @ to insert a field instead."
			:	`there is no function called "${node.name}".`,
			node.nameFrom,
			node.nameTo,
			true,
		)
	}
	if ('binding' in spec) {
		switch (spec.binding) {
			case 'let':
			case 'lets':
				return evalLet(spec, node, ev, scoped)
			case 'map':
			case 'filter':
			case 'find':
			case 'findIndex':
			case 'some':
			case 'every':
			case 'count':
			case 'sort':
				return evalEach(spec, node, ev, boolOf, scoped)
		}
	}
	const variadic = spec.params.some((param) => param.variadic)
	const required = spec.params.filter((param) => !param.optional).length
	const max = variadic ? Infinity : spec.params.length
	const got = node.args.length
	if (got < required || got > max) {
		const want =
			got < required ?
				required === max ?
					`${required}`
				:	`at least ${required}`
			:	`at most ${max}`
		const count = got < required ? required : max
		throw new FormulaFailure(
			'arity',
			`${spec.name}() takes ${want} argument${count === 1 ? '' : 's'}, but got ${got}.`,
			node.nameFrom,
			node.nameTo,
			true,
		)
	}
	if (spec.lazy) {
		return spec.impl(
			node.args.map((arg) => {
				const run = (() => ev(arg)) as FormulaThunk
				run.from = arg.from
				run.to = arg.to
				return run
			}),
			ctx,
		)
	}
	const values = node.args.map(ev)
	values.forEach((value, index) => {
		const param = spec.params[Math.min(index, spec.params.length - 1)]
		const types = Array.isArray(param.type) ? param.type : [param.type]
		if (types.includes('any') || types.includes(value.type)) return
		if (value.type === 'richtext' && types.includes('text')) return
		if (
			value.type === 'empty' &&
			(types.includes('text') ||
				types.includes('list') ||
				types.includes('image'))
		) {
			return
		}
		throw new FormulaFailure(
			'type',
			`${spec.name}() needs ${types.map(typeLabel).join(' or ')} for "${param.name}", but got ${typeLabel(value.type)}.`,
			node.args[index].from,
			node.args[index].to,
			true,
		)
	})
	return spec.impl(values, ctx)
}

function readBinding(
	bindings: Record<string, FormulaValue>,
	name: string,
	node: FormulaNode,
	registry: FormulaRegistry,
): FormulaValue {
	if (Object.hasOwn(bindings, name)) return bindings[name]
	const hint =
		name === 'current' || name === 'index' ?
			'It is available inside map(), filter(), find(), findIndex(), some(), every(), and count().'
		: registry.get(name) ? `Call it with ${name}().`
		: 'Use let() to set a name, or @ to insert a field.'
	throw new FormulaFailure(
		'runtime',
		`"${name}" has no value here. ${hint}`,
		node.from,
		node.to,
		true,
	)
}

function bindingName(node: FormulaNode, fn: string): string {
	if (node.kind === 'variable') return node.name
	throw new FormulaFailure(
		'type',
		`${fn}() needs a name, written without quotes.`,
		node.from,
		node.to,
		true,
	)
}

function asList(
	value: FormulaValue,
	fn: string,
	node: FormulaNode,
): FormulaValue[] {
	if (value.type === 'list') return value.value
	if (value.type === 'empty') return []
	throw new FormulaFailure(
		'type',
		`${fn}() needs a list, but got ${typeLabel(value.type)}.`,
		node.from,
		node.to,
		true,
	)
}

function evalLet(
	spec: FormulaLetSpec,
	node: Extract<FormulaNode, { kind: 'call' }>,
	ev: (node: FormulaNode) => FormulaValue,
	scoped: <T>(
		apply: (bindings: Record<string, FormulaValue>) => void,
		run: () => T,
	) => T,
): FormulaValue {
	const args = node.args
	if (spec.binding === 'let') {
		if (args.length !== 3) {
			throw new FormulaFailure(
				'arity',
				`${spec.name}() takes 3 arguments, but got ${args.length}.`,
				node.nameFrom,
				node.nameTo,
				true,
			)
		}
		const name = bindingName(args[0], spec.name)
		const value = ev(args[1])
		return scoped((bindings) => {
			bindings[name] = value
		}, () => ev(args[2]))
	}
	if (args.length < 3 || args.length % 2 === 0) {
		throw new FormulaFailure(
			'arity',
			`${spec.name}() needs name and value pairs, then an expression.`,
			node.nameFrom,
			node.nameTo,
			true,
		)
	}
	return scoped((bindings) => {
		for (let i = 0; i < args.length - 1; i += 2) {
			const name = bindingName(args[i], spec.name)
			bindings[name] = ev(args[i + 1])
		}
	}, () => ev(args[args.length - 1]))
}

function evalEach(
	spec: FormulaEachSpec,
	node: Extract<FormulaNode, { kind: 'call' }>,
	ev: (node: FormulaNode) => FormulaValue,
	boolOf: (node: FormulaNode) => boolean,
	scoped: <T>(
		apply: (bindings: Record<string, FormulaValue>) => void,
		run: () => T,
	) => T,
): FormulaValue {
	// sort() takes an optional key; the others need their expression.
	const min = spec.binding === 'sort' ? 1 : 2
	if (node.args.length < min || node.args.length > 2) {
		const want =
			node.args.length > 2 ? 'at most 2'
			: min === 2 ? '2'
			: 'at least 1'
		const count = node.args.length > 2 ? 2 : min
		throw new FormulaFailure(
			'arity',
			`${spec.name}() takes ${want} argument${count === 1 ? '' : 's'}, but got ${node.args.length}.`,
			node.nameFrom,
			node.nameTo,
			true,
		)
	}
	const items = asList(ev(node.args[0]), spec.name, node.args[0])
	const expr = node.args[1]
	const at = <T>(index: number, run: () => T): T =>
		scoped((bindings) => {
			bindings.current = items[index]
			bindings.index = makeNumber(index)
		}, run)
	if (spec.binding === 'map') {
		const mapped: FormulaValue[] = []
		for (let index = 0; index < items.length; index++) {
			mapped.push(at(index, () => ev(expr)))
		}
		return makeList(mapped)
	}
	if (spec.binding === 'filter') {
		const kept: FormulaValue[] = []
		items.forEach((item, index) => {
			if (at(index, () => boolOf(expr))) kept.push(item)
		})
		return makeList(kept)
	}
	if (spec.binding === 'find') {
		for (let index = 0; index < items.length; index++) {
			if (at(index, () => boolOf(expr))) return items[index]
		}
		return EMPTY
	}
	if (spec.binding === 'findIndex') {
		for (let index = 0; index < items.length; index++) {
			if (at(index, () => boolOf(expr))) return makeNumber(index)
		}
		return makeNumber(-1)
	}
	if (spec.binding === 'some') {
		for (let index = 0; index < items.length; index++) {
			if (at(index, () => boolOf(expr))) return makeBoolean(true)
		}
		return makeBoolean(false)
	}
	if (spec.binding === 'every') {
		for (let index = 0; index < items.length; index++) {
			if (!at(index, () => boolOf(expr))) return makeBoolean(false)
		}
		return makeBoolean(true)
	}
	if (spec.binding === 'count') {
		let count = 0
		for (let index = 0; index < items.length; index++) {
			if (at(index, () => boolOf(expr))) count += 1
		}
		return makeNumber(count)
	}
	const keyed = items.map((item, index) => ({
		item,
		key: expr ? at(index, () => ev(expr)) : item,
	}))
	keyed.sort((a, b) => compareFormulaValues(a.key, b.key))
	return makeList(keyed.map((entry) => entry.item))
}

/** A formula parsed once, to run against many rows (`runParsedFormula`). */
export type ParsedFormula = { ast: FormulaNode | null; errors: FormulaError[]; blank: boolean }

/** Parses a formula once; run it with `runParsedFormula` for each row. */
export function prepareFormula(source: string): ParsedFormula {
	if (!source.trim()) return { ast: null, errors: [], blank: true }
	const parsed = parseFormula(source)
	return { ast: parsed.ast ?? null, errors: parsed.errors, blank: false }
}

export function runFormula(
	source: string,
	options: FormulaEvalOptions,
): FormulaRun {
	return runParsedFormula(prepareFormula(source), options)
}

/** `runFormula` without parsing again: the same result for the same formula. */
export function runParsedFormula(
	parsed: ParsedFormula,
	options: FormulaEvalOptions,
): FormulaRun {
	if (parsed.blank) return { value: EMPTY, errors: [] }
	if (parsed.errors.length || !parsed.ast) {
		return { value: null, errors: parsed.errors }
	}
	const collect: FormulaError[] = []
	try {
		const value = evaluateFormula(parsed.ast, { ...options, collect })
		if (collect.length) return { value: null, errors: collect }
		return { value, errors: [] }
	} catch (error) {
		if (error instanceof FormulaFailure) {
			const reported = failureError(error)
			const seen = collect.some(
				(item) =>
					item.kind === reported.kind &&
					item.from === reported.from &&
					item.message === reported.message,
			)
			if (!seen) collect.push(reported)
			return { value: null, errors: collect }
		}
		if (error instanceof FormulaImagePending) {
			return {
				value: null,
				errors: [{ kind: 'runtime', message: error.message, from: 0, to: 0 }],
				pending: error.image,
			}
		}
		throw error
	}
}

export type FormulaAsyncOptions = FormulaEvalOptions & {
	/**
	 * Loads one image: fetches it, or takes the screenshot. Null when it
	 * can't be loaded. Called only for images the formula actually needs.
	 */
	loadImage: (image: FormulaImage) => Promise<FormulaImageLoad | null>
	/**
	 * Load the images in the result that have no address yet, so a chosen
	 * screenshot is taken. On by default.
	 */
	materialize?: boolean
}

export type FormulaAsyncRun = FormulaRun & {
	/** The images that were loaded, in order. A screenshot here was taken. */
	loaded: FormulaImage[]
}

/** More images than this in one formula is a limit error. */
const MAX_IMAGE_LOADS = 24

/**
 * Runs a formula that may need image details. Each time an image function
 * asks about an image nobody has loaded, this loads it and runs the
 * formula again. Evaluation is pure, so the run that finishes is the same
 * run, with the details filled in. A screenshot is only taken when the
 * branch the formula chooses needs it.
 */
export async function runFormulaAsync(
	source: string,
	options: FormulaAsyncOptions,
): Promise<FormulaAsyncRun> {
	const cache = new Map<string, FormulaImageLoad | null>()
	const loaded: FormulaImage[] = []
	const load = async (image: FormulaImage) => {
		const key = imageKey(image)
		if (cache.has(key)) return cache.get(key) ?? null
		let result: FormulaImageLoad | null = null
		try {
			result = await options.loadImage(image)
		} catch {
			result = null
		}
		cache.set(key, result)
		loaded.push(image)
		return result
	}
	const withLoaded = (image: FormulaImage): FormulaImage => {
		const hit = cache.get(imageKey(image))
		if (!hit) return image
		return { ...image, url: hit.url ?? image.url, info: hit.info }
	}
	const attach = (value: FormulaValue): FormulaValue => {
		if (value.type === 'image') return { type: 'image', value: withLoaded(value.value) }
		if (value.type === 'list' && value.value.some((item) => item.type === 'image' || item.type === 'list')) {
			return { type: 'list', value: value.value.map(attach) }
		}
		return value
	}
	const runOptions: FormulaEvalOptions = {
		...options,
		resolveVariable: (key) => attach(options.resolveVariable(key)),
		imageInfo: (image) => {
			const key = imageKey(image)
			if (cache.has(key)) return cache.get(key)?.info ?? null
			return options.imageInfo?.(image)
		},
	}
	for (let attempt = 0; ; attempt++) {
		const run = runFormula(source, runOptions)
		if (!run.pending) {
			if (!run.value || options.materialize === false) return { ...run, loaded }
			const missing = imagesWithoutUrl(run.value)
			for (const image of missing) await load(image)
			return { ...run, value: attach(run.value), loaded }
		}
		if (cache.has(imageKey(run.pending))) {
			return {
				value: null,
				errors: [
					{ kind: 'runtime', message: "This image couldn't be loaded.", from: 0, to: 0 },
				],
				loaded,
			}
		}
		if (attempt >= MAX_IMAGE_LOADS) {
			return {
				value: null,
				errors: [
					{
						kind: 'limit',
						message: 'This formula looks at too many images.',
						from: 0,
						to: 0,
					},
				],
				loaded,
			}
		}
		await load(run.pending)
	}
}

function imagesWithoutUrl(value: FormulaValue): FormulaImage[] {
	if (value.type === 'image') return value.value.url ? [] : [value.value]
	if (value.type === 'list') return value.value.flatMap(imagesWithoutUrl)
	return []
}
