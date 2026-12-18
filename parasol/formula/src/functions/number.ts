import type { FormulaArg, FormulaCallContext, FormulaFunctionSpec, FormulaValue } from '../types'
import { EMPTY, formatNumber as displayNumber, makeNumber, makeText, textOf } from '../values'

function numbers(
	args: FormulaValue[],
	ctx: FormulaCallContext,
	name: string,
): number[] {
	return args
		.flatMap((value) => (value.type === 'list' ? value.value : [value]))
		.map((value) => {
			if (value.type === 'number') return value.value
			ctx.fail(`${name}() only works with numbers.`)
		})
}

export const numberFunctions: FormulaFunctionSpec[] = [
	{
		name: 'toNumber',
		category: 'number',
		description:
			'Converts text, true/false, or a date to a number. Text that is not a number becomes empty.',
		params: [{ name: 'value', type: 'any', description: 'Any value' }],
		returns: 'number',
		examples: [
			{ formula: 'toNumber("42")', result: '42' },
			{ formula: 'toNumber("abc")', result: 'empty' },
		],
		impl: (args) => {
			const value = args[0] as FormulaValue
			if (value.type === 'number') return value
			if (value.type === 'boolean') return makeNumber(value.value ? 1 : 0)
			if (value.type === 'date') return makeNumber(Date.parse(value.value.start))
			if (value.type === 'empty') return EMPTY
			const raw = textOf(value).trim()
			const parsed = raw === '' ? NaN : Number(raw.replace(/,/g, ''))
			return Number.isFinite(parsed) ? makeNumber(parsed) : EMPTY
		},
	},
	{
		name: 'formatNumber',
		category: 'number',
		description:
			'Writes a number as text with thousands separators. A second argument pins the decimal places, so 1234.5 with 2 places is "1,234.50".',
		params: [
			{ name: 'number', type: 'number', description: 'The number' },
			{
				name: 'places',
				type: 'number',
				optional: true,
				description: 'Decimal places, from 0 to 100. Omit it to keep the number as written.',
			},
		],
		returns: 'text',
		marks: 'plain',
		examples: [
			{ formula: 'formatNumber(1234.5, 2)', result: '"1,234.50"' },
			{ formula: 'formatNumber(1234.5)', result: '"1,234.5"' },
		],
		impl: (args, ctx) => {
			const value = args[0] as FormulaValue
			const places = args[1] as FormulaValue | undefined
			const n = value.type === 'number' ? value.value : 0
			const digits =
				places?.type === 'number' ?
					Math.min(100, Math.max(0, Math.trunc(places.value)))
				:	undefined
			const plain = digits === undefined ? displayNumber(n) : n.toFixed(digits)
			return makeText(groupThousands(plain), ctx)
		},
	},
	{
		name: 'round',
		category: 'number',
		description: 'Rounds a number, optionally to a number of decimal places.',
		params: [
			{ name: 'number', type: 'number', description: 'The number' },
			{
				name: 'places',
				type: 'number',
				description: 'Decimal places, 0 to 100',
				optional: true,
			},
		],
		returns: 'number',
		examples: [
			{ formula: 'round(3.14159, 2)', result: '3.14' },
			{ formula: 'round(2.5)', result: '3' },
		],
		impl: (args) => {
			const value = args[0] as FormulaValue
			const places = args[1] as FormulaValue | undefined
			const digits = Math.min(
				100,
				Math.max(0, places?.type === 'number' ? Math.trunc(places.value) : 0),
			)
			const factor = 10 ** digits
			const n = value.type === 'number' ? value.value : 0
			return makeNumber(Math.round(n * factor) / factor)
		},
	},
	{
		name: 'floor',
		category: 'number',
		description: 'Rounds a number down.',
		params: [{ name: 'number', type: 'number', description: 'The number' }],
		returns: 'number',
		examples: [{ formula: 'floor(2.7)', result: '2' }],
		impl: (args) =>
			makeNumber(Math.floor((args[0] as FormulaValue & { type: 'number' }).value)),
	},
	{
		name: 'ceil',
		category: 'number',
		description: 'Rounds a number up.',
		params: [{ name: 'number', type: 'number', description: 'The number' }],
		returns: 'number',
		examples: [{ formula: 'ceil(2.1)', result: '3' }],
		impl: (args) =>
			makeNumber(Math.ceil((args[0] as FormulaValue & { type: 'number' }).value)),
	},
	{
		name: 'abs',
		category: 'number',
		description: 'Removes the sign from a number.',
		params: [{ name: 'number', type: 'number', description: 'The number' }],
		returns: 'number',
		examples: [{ formula: 'abs(-5)', result: '5' }],
		impl: (args) =>
			makeNumber(Math.abs((args[0] as FormulaValue & { type: 'number' }).value)),
	},
	{
		name: 'min',
		category: 'number',
		description: 'Returns the smallest number.',
		params: [
			{
				name: 'numbers',
				type: ['number', 'list'],
				variadic: true,
				description: 'Numbers or a list of numbers',
			},
		],
		returns: 'number',
		examples: [{ formula: 'min(4, 2, 8)', result: '2' }],
		impl: (args, ctx) => {
			const values = numbers(args as FormulaValue[], ctx, 'min')
			return values.length ? makeNumber(Math.min(...values)) : EMPTY
		},
	},
	{
		name: 'max',
		category: 'number',
		description: 'Returns the largest number.',
		params: [
			{
				name: 'numbers',
				type: ['number', 'list'],
				variadic: true,
				description: 'Numbers or a list of numbers',
			},
		],
		returns: 'number',
		examples: [{ formula: 'max([4, 2, 8])', result: '8' }],
		impl: (args, ctx) => {
			const values = numbers(args as FormulaValue[], ctx, 'max')
			return values.length ? makeNumber(Math.max(...values)) : EMPTY
		},
	},
	{
		name: 'cbrt',
		category: 'number',
		description: 'Returns the cube root of a number.',
		params: [{ name: 'number', type: 'number', description: 'The number' }],
		returns: 'number',
		examples: [{ formula: 'cbrt(64)', result: '4' }],
		impl: (args) => makeNumber(Math.cbrt(asNumber(args[0]))),
	},
	{
		name: 'exp',
		category: 'number',
		description: "Returns e raised to a number.",
		params: [{ name: 'number', type: 'number', description: 'The number' }],
		returns: 'number',
		examples: [{ formula: 'exp(2)', result: '7.38905609893' }],
		impl: (args) => makeNumber(Math.exp(asNumber(args[0]))),
	},
	{
		name: 'ln',
		category: 'number',
		description: 'Returns the natural logarithm of a number.',
		params: [{ name: 'number', type: 'number', description: 'The number' }],
		returns: 'number',
		examples: [{ formula: 'ln(20)', result: '2.99573227355' }],
		impl: (args) => makeNumber(Math.log(asNumber(args[0]))),
	},
	{
		name: 'log10',
		category: 'number',
		description: 'Returns the base-10 logarithm of a number.',
		params: [{ name: 'number', type: 'number', description: 'The number' }],
		returns: 'number',
		examples: [{ formula: 'log10(1000)', result: '3' }],
		impl: (args) => makeNumber(Math.log10(asNumber(args[0]))),
	},
	{
		name: 'log2',
		category: 'number',
		description: 'Returns the base-2 logarithm of a number.',
		params: [{ name: 'number', type: 'number', description: 'The number' }],
		returns: 'number',
		examples: [{ formula: 'log2(64)', result: '6' }],
		impl: (args) => makeNumber(Math.log2(asNumber(args[0]))),
	},
	{
		name: 'sign',
		category: 'number',
		description: 'Returns -1, 0, or 1 for the sign of a number.',
		params: [{ name: 'number', type: 'number', description: 'The number' }],
		returns: 'number',
		examples: [{ formula: 'sign(-5)', result: '-1' }],
		impl: (args) => makeNumber(Math.sign(asNumber(args[0]))),
	},
	{
		name: 'sqrt',
		category: 'number',
		description: 'Returns the square root of a number.',
		params: [{ name: 'number', type: 'number', description: 'The number' }],
		returns: 'number',
		examples: [{ formula: 'sqrt(16)', result: '4' }],
		impl: (args) => makeNumber(Math.sqrt(asNumber(args[0]))),
	},
	{
		name: 'pow',
		category: 'number',
		description: 'Raises a number to a power.',
		params: [
			{ name: 'base', type: 'number', description: 'The number' },
			{ name: 'exponent', type: 'number', description: 'The power' },
		],
		returns: 'number',
		examples: [{ formula: 'pow(2, 10)', result: '1024' }],
		impl: (args) => makeNumber(Math.pow(asNumber(args[0]), asNumber(args[1]))),
	},
	{
		name: 'pi',
		category: 'number',
		description: 'Returns pi.',
		params: [],
		returns: 'number',
		examples: [{ formula: 'pi()', result: '3.14159265359' }],
		impl: () => makeNumber(Math.PI),
	},
	{
		name: 'e',
		category: 'number',
		description: 'Returns the base of the natural logarithm.',
		params: [],
		returns: 'number',
		examples: [{ formula: 'e()', result: '2.71828182846' }],
		impl: () => makeNumber(Math.E),
	},
	{
		name: 'sum',
		category: 'number',
		description: 'Adds numbers together.',
		params: [
			{
				name: 'numbers',
				type: ['number', 'list'],
				variadic: true,
				description: 'Numbers or a list of numbers',
			},
		],
		returns: 'number',
		examples: [
			{ formula: 'sum(1, 2, 3)', result: '6' },
			{ formula: 'sum([1, 2], 3)', result: '6' },
		],
		impl: (args, ctx) => {
			const values = numbers(args as FormulaValue[], ctx, 'sum')
			return makeNumber(values.reduce((total, value) => total + value, 0))
		},
	},
	{
		name: 'mean',
		category: 'number',
		description: 'Returns the average of a set of numbers.',
		params: [
			{
				name: 'numbers',
				type: ['number', 'list'],
				variadic: true,
				description: 'Numbers or a list of numbers',
			},
		],
		returns: 'number',
		examples: [{ formula: 'mean(3, 12, 30)', result: '15' }],
		impl: (args, ctx) => {
			const values = numbers(args as FormulaValue[], ctx, 'mean')
			if (!values.length) return EMPTY
			const total = values.reduce((sum, value) => sum + value, 0)
			return makeNumber(total / values.length)
		},
	},
	{
		name: 'median',
		category: 'number',
		description:
			'Returns the middle number. An even count averages the two middle numbers.',
		params: [
			{
				name: 'numbers',
				type: ['number', 'list'],
				variadic: true,
				description: 'Numbers or a list of numbers',
			},
		],
		returns: 'number',
		examples: [
			{ formula: 'median(1, 2, 3)', result: '2' },
			{ formula: 'median(1, 2, 3, 4)', result: '2.5' },
		],
		impl: (args, ctx) => {
			const values = numbers(args as FormulaValue[], ctx, 'median').sort(
				(a, b) => a - b,
			)
			if (!values.length) return EMPTY
			const mid = Math.floor(values.length / 2)
			if (values.length % 2 === 1) return makeNumber(values[mid])
			return makeNumber((values[mid - 1] + values[mid]) / 2)
		},
	},
]

function groupThousands(text: string): string {
	const negative = text.startsWith('-')
	const body = negative ? text.slice(1) : text
	const dot = body.indexOf('.')
	const whole = dot === -1 ? body : body.slice(0, dot)
	const fraction = dot === -1 ? '' : body.slice(dot)
	const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',')
	return `${negative ? '-' : ''}${grouped}${fraction}`
}

function asNumber(value: FormulaArg): number {
	return (value as FormulaValue).type === 'number' ?
			(value as FormulaValue & { type: 'number' }).value
		:	0
}
