import type { FormulaArg, FormulaCallContext, FormulaFunctionSpec, FormulaThunk, FormulaValue } from '../types'
import { FormulaImagePending } from '../image'
import { EMPTY, FormulaFailure, makeBoolean, typeLabel, valuesEqual } from '../values'

function condition(
	value: FormulaValue,
	name: string,
	ctx: FormulaCallContext,
): boolean {
	if (value.type === 'boolean') return value.value
	if (value.type === 'empty') return false
	ctx.fail(
		`${name}() needs true or false for its condition, but got ${typeLabel(value.type)}.`,
	)
}

const thunks = (args: FormulaArg[]) => args as FormulaThunk[]

/** Text and rich text are one result type. Empty sits beside any type. */
function branchKind(type: FormulaValue['type']): string {
	if (type === 'text' || type === 'richtext') return 'text'
	return type
}

function listedTypes(kinds: string[]): string {
	const labels = kinds.map((kind) => (kind === 'text' ? 'text' : typeLabel(kind)))
	if (labels.length === 2) return `${labels[0]} and ${labels[1]}`
	return `${labels.slice(0, -1).join(', ')}, and ${labels[labels.length - 1]}`
}

type ProbedBranch = {
	value: FormulaValue
	runtime: FormulaFailure | FormulaImagePending | null
}

/**
 * A runtime error waits until that branch is chosen. So does an image the
 * branch would need to load, so a branch that isn't chosen never takes a
 * screenshot. A limit still throws.
 */
function probeBranch(branch: FormulaThunk): ProbedBranch {
	try {
		return { value: branch(), runtime: null }
	} catch (error) {
		if (
			(error instanceof FormulaFailure && error.kind === 'runtime') ||
			error instanceof FormulaImagePending
		) {
			return { value: EMPTY, runtime: error }
		}
		throw error
	}
}

export function sameBranches(
	label: string,
	branches: FormulaThunk[],
	ctx: FormulaCallContext,
): { values: FormulaValue[]; runtime: ProbedBranch['runtime'][] } {
	const probed = branches.map(probeBranch)
	const values = probed.map((item) => item.value)
	const kinds: string[] = []
	for (const value of values) {
		const kind = branchKind(value.type)
		if (kind === 'empty' || kinds.includes(kind)) continue
		kinds.push(kind)
	}
	if (kinds.length >= 2) {
		const message = `${label} needs the same type for each branch, but got ${listedTypes(kinds)}.`
		for (let i = 0; i < branches.length; i++) {
			if (values[i].type === 'empty') continue
			ctx.markType(message, branches[i].from, branches[i].to)
		}
	}
	return {
		values,
		runtime: probed.map((item) => item.runtime),
	}
}

function picked(
	branched: { values: FormulaValue[]; runtime: ProbedBranch['runtime'][] },
	index: number,
): FormulaValue {
	const error = branched.runtime[index]
	if (error) throw error
	return branched.values[index]
}

export const logicFunctions: FormulaFunctionSpec[] = [
	{
		name: 'if',
		category: 'logic',
		description:
			'Returns one value if the condition is true, and another if it is false. Each result must be the same type. Empty may sit beside any type, and text and rich text count as one.',
		params: [
			{ name: 'condition', type: 'boolean', description: 'true or false' },
			{ name: 'then', type: 'any', description: 'Value if true' },
			{
				name: 'else',
				type: 'any',
				description: 'Value if false',
				optional: true,
			},
		],
		returns: 'any',
		marks: 'keep',
		marksNote: 'When the result is rich text, bold, italic, and links stay.',
		examples: [
			{ formula: 'if(true, "yes", "no")', result: '"yes"' },
			{ formula: 'if(1 > 2, "big", "small")', result: '"small"' },
		],
		lazy: true,
		impl: (args, ctx) => {
			const [cond, then, otherwise] = thunks(args)
			const taken = condition(cond(), 'if', ctx)
			const branched = sameBranches(
				'if()',
				otherwise ? [then, otherwise] : [then],
				ctx,
			)
			if (taken) return picked(branched, 0)
			if (!otherwise) return EMPTY
			return picked(branched, 1)
		},
	},
	{
		name: 'ifs',
		category: 'logic',
		description:
			'Checks conditions in order and returns the value after the first true one. A final value is the fallback. Each result must be the same type. Empty may sit beside any type, and text and rich text count as one.',
		params: [
			{ name: 'condition', type: 'boolean', description: 'true or false' },
			{ name: 'value', type: 'any', description: 'Value if true' },
			{
				name: 'more',
				type: 'any',
				variadic: true,
				optional: true,
				description:
					'More condition and value pairs, then an optional fallback',
			},
		],
		returns: 'any',
		marks: 'keep',
		marksNote: 'When the result is rich text, bold, italic, and links stay.',
		examples: [
			{ formula: 'ifs(false, "a", true, "b", "c")', result: '"b"' },
			{ formula: 'ifs(false, "a", "fallback")', result: '"fallback"' },
		],
		lazy: true,
		impl: (args, ctx) => {
			const calls = thunks(args)
			const branches: FormulaThunk[] = []
			let index = 0
			for (; index + 1 < calls.length; index += 2) branches.push(calls[index + 1])
			if (index < calls.length) branches.push(calls[index])
			const branched = sameBranches('ifs()', branches, ctx)
			let at = 0
			index = 0
			for (; index + 1 < calls.length; index += 2) {
				if (condition(calls[index](), 'ifs', ctx)) return picked(branched, at)
				at += 1
			}
			return index < calls.length ? picked(branched, at) : EMPTY
		},
	},
	{
		name: 'ifError',
		category: 'logic',
		description:
			"Returns the fallback when the calculation can't be done. A mistake in the formula still shows.",
		params: [
			{ name: 'value', type: 'any', description: 'The calculation to try' },
			{
				name: 'fallback',
				type: 'any',
				description: "Value when that calculation can't be done",
			},
		],
		returns: 'any',
		marks: 'keep',
		marksNote: 'When the result is rich text, bold, italic, and links stay.',
		examples: [
			{ formula: 'ifError(1 / 0, 0)', result: '0' },
			{
				formula: 'ifError(uper("a"), "no")',
				result: 'there is no function called "uper".',
				error: true,
			},
		],
		lazy: true,
		impl: (args) => {
			const [attempt, fallback] = thunks(args)
			try {
				return attempt()
			} catch (error) {
				if (error instanceof FormulaFailure && error.kind === 'runtime') {
					return fallback()
				}
				throw error
			}
		},
	},
	{
		name: 'empty',
		category: 'logic',
		description:
			'Checks whether a value is empty: blank text, an empty list, 0, or false.',
		params: [{ name: 'value', type: 'any', description: 'Any value' }],
		returns: 'boolean',
		examples: [
			{ formula: 'empty("")', result: 'true' },
			{ formula: 'empty("x")', result: 'false' },
		],
		impl: (args) => {
			const value = args[0] as FormulaValue
			return makeBoolean(
				value.type === 'empty' ||
					(value.type === 'text' && value.value === '') ||
					(value.type === 'richtext' &&
						value.value.every((run) => run.text === '')) ||
					(value.type === 'list' && value.value.length === 0) ||
					(value.type === 'number' && value.value === 0) ||
					(value.type === 'boolean' && !value.value),
			)
		},
	},
	{
		name: 'missing',
		category: 'logic',
		description:
			'True when a value is missing. A page item that is not on this page is missing, and so is an if whose condition is false and that has no else. Blank text, 0, false, and an empty list are values. empty() is the check for those.',
		params: [{ name: 'value', type: 'any', description: 'Any value' }],
		returns: 'boolean',
		examples: [
			{ formula: 'missing(if(false, "Ada"))', result: 'true' },
			{ formula: 'missing("")', result: 'false' },
			{ formula: 'missing(0)', result: 'false' },
		],
		impl: (args) => makeBoolean((args[0] as FormulaValue).type === 'empty'),
	},
	{
		name: 'equal',
		category: 'logic',
		description: 'Checks whether two values are the same. Same as ==.',
		params: [
			{ name: 'a', type: 'any', description: 'A value' },
			{ name: 'b', type: 'any', description: 'Another value' },
		],
		returns: 'boolean',
		examples: [{ formula: 'equal(1, 1)', result: 'true' }],
		impl: (args) =>
			makeBoolean(
				valuesEqual(args[0] as FormulaValue, args[1] as FormulaValue),
			),
	},
	{
		name: 'unequal',
		category: 'logic',
		description: 'Checks whether two values are different. Same as !=.',
		params: [
			{ name: 'a', type: 'any', description: 'A value' },
			{ name: 'b', type: 'any', description: 'Another value' },
		],
		returns: 'boolean',
		examples: [{ formula: 'unequal("a", "b")', result: 'true' }],
		impl: (args) =>
			makeBoolean(
				!valuesEqual(args[0] as FormulaValue, args[1] as FormulaValue),
			),
	},
	{
		name: 'and',
		category: 'logic',
		description: 'True if every value is true. Same as the and operator.',
		params: [
			{
				name: 'values',
				type: 'boolean',
				variadic: true,
				description: 'true or false',
			},
		],
		returns: 'boolean',
		examples: [{ formula: 'and(true, false)', result: 'false' }],
		lazy: true,
		impl: (args, ctx) =>
			makeBoolean(thunks(args).every((arg) => condition(arg(), 'and', ctx))),
	},
	{
		name: 'or',
		category: 'logic',
		description: 'True if any value is true. Same as the or operator.',
		params: [
			{
				name: 'values',
				type: 'boolean',
				variadic: true,
				description: 'true or false',
			},
		],
		returns: 'boolean',
		examples: [{ formula: 'or(true, false)', result: 'true' }],
		lazy: true,
		impl: (args, ctx) =>
			makeBoolean(thunks(args).some((arg) => condition(arg(), 'or', ctx))),
	},
	{
		name: 'not',
		category: 'logic',
		description: 'Flips true and false.',
		params: [{ name: 'value', type: 'boolean', description: 'true or false' }],
		returns: 'boolean',
		examples: [{ formula: 'not(true)', result: 'false' }],
		impl: (args, ctx) => makeBoolean(!condition(args[0] as FormulaValue, 'not', ctx)),
	},
	{
		name: 'let',
		category: 'logic',
		description:
			'Gives a name to a value, then returns the expression. The name is written without quotes.',
		params: [
			{
				name: 'name',
				type: 'any',
				description: 'A name, written without quotes',
			},
			{ name: 'value', type: 'any', description: 'The value to give that name' },
			{
				name: 'expression',
				type: 'any',
				description: 'Calculated with that name available',
			},
		],
		returns: 'any',
		marks: 'keep',
		marksNote: 'When the result is rich text, bold, italic, and links stay.',
		examples: [
			{ formula: 'let(a, 2, a + 2)', result: '4' },
			{ formula: 'let(name, "Ada", "Hello, " + name)', result: '"Hello, Ada"' },
		],
		binding: 'let',
	},
	{
		name: 'lets',
		category: 'logic',
		description:
			'Gives a name to each value, in order, then returns the expression. A later value can use an earlier name.',
		params: [
			{
				name: 'name',
				type: 'any',
				description: 'A name, written without quotes',
			},
			{ name: 'value', type: 'any', description: 'The value to give that name' },
			{
				name: 'expression',
				type: 'any',
				variadic: true,
				description: 'More name and value pairs, then the expression',
			},
		],
		returns: 'any',
		marks: 'keep',
		marksNote: 'When the result is rich text, bold, italic, and links stay.',
		examples: [
			{ formula: 'lets(a, 1, b, 2, a + b)', result: '3' },
			{ formula: 'lets(a, 1, b, a + 1, a + b)', result: '3' },
		],
		binding: 'lets',
	},
]
