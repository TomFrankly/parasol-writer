import type { FormulaCallContext, FormulaFunctionSpec, FormulaParam, FormulaValue } from '../types'
import {
	regexMatch,
	regexReplace,
	regexSplit,
	regexTest,
} from '../regex'
import { mapMarkedGraphemes, sliceRuns } from '../marked'
import {
	capitalizeText,
	graphemes,
	padText,
	repeatText,
	sliceText,
	substringText,
	textLength,
} from '../text'
import {
	EMPTY,
	formatFormulaValue,
	makeBoolean,
	makeList,
	makeNumber,
	makeRichText,
	makeText,
	textOf,
	textRuns,
} from '../values'

const opt = { optional: true }

function separatorTexts(values: FormulaValue[]): string[] {
	const out: string[] = []
	const push = (value: FormulaValue) => {
		if (value.type === 'list') {
			for (const item of value.value) push(item)
			return
		}
		if (value.type === 'empty') return
		const text = textOf(value)
		if (text) out.push(text)
	}
	for (const value of values) push(value)
	return out
}

/** Earliest match in the text. The longer separator wins when both start there. */
function firstSeparator(
	source: string,
	separators: string[],
): { at: number; length: number } | null {
	let best: { at: number; length: number } | null = null
	for (const sep of separators) {
		const at = source.indexOf(sep)
		if (at < 0) continue
		if (!best || at < best.at || (at === best.at && sep.length > best.length)) {
			best = { at, length: sep.length }
		}
	}
	return best
}

function cutText(
	value: FormulaValue,
	separators: FormulaValue[],
	side: 'before' | 'after',
	ctx: FormulaCallContext,
): FormulaValue {
	const runs = textRuns(value)
	const source = runs.map((run) => run.text).join('')
	const found = firstSeparator(source, separatorTexts(separators))
	if (!found) return EMPTY
	const from = side === 'before' ? 0 : found.at + found.length
	const to = side === 'before' ? found.at : source.length
	return makeRichText(sliceRuns(runs, from, to), ctx)
}

const cutSeparator: FormulaParam = {
	name: 'separator',
	type: ['text', 'list'],
	variadic: true,
	description:
		'Where to cut. Several separators, or a list of them, cut at whichever appears first in the text. If two start at the same character, the longer one is used.',
}

export const textFunctions: FormulaFunctionSpec[] = [
	{
		name: 'concat',
		category: 'text',
		description:
			'Joins text together. Given lists, combines them into one list.',
		params: [
			{
				name: 'values',
				type: 'any',
				variadic: true,
				description: 'Text, numbers, or lists',
			},
		],
		returns: 'any',
		marks: 'keep',
		examples: [
			{ formula: 'concat("Sun", "flower")', result: '"Sunflower"' },
			{ formula: 'concat([1, 2], [3])', result: '[1, 2, 3]' },
		],
		impl: (args, ctx) => {
			const values = args as FormulaValue[]
			if (values.some((value) => value.type === 'richtext')) {
				return makeRichText(
					values.flatMap((value) => textRuns(value)),
					ctx,
				)
			}
			if (values.every((value) => value.type === 'list')) {
				return makeList(
					values.flatMap((value) =>
						value.type === 'list' ? value.value : [],
					),
				)
			}
			return makeText(values.map(formatFormulaValue).join(''))
		},
	},
	{
		name: 'length',
		category: 'text',
		description:
			'Counts the characters in text, or the items in a list. An emoji counts as one character.',
		params: [
			{
				name: 'value',
				type: ['text', 'list'],
				description: 'Text or a list',
			},
		],
		returns: 'number',
		examples: [
			{ formula: 'length("Sunflower")', result: '9' },
			{ formula: 'length("👩‍💻👇🏻")', result: '2' },
			{ formula: 'length([1, 2, 3])', result: '3' },
		],
		impl: (args, ctx) => makeNumber(textLength(args[0] as FormulaValue, ctx)),
	},
	{
		name: 'upper',
		category: 'text',
		description: 'Converts text to uppercase.',
		params: [{ name: 'text', type: 'text', description: 'The text to convert' }],
		returns: 'text',
		marks: 'keep',
		examples: [{ formula: 'upper("sun")', result: '"SUN"' }],
		impl: (args, ctx) => {
			const value = args[0] as FormulaValue
			return mapMarkedGraphemes(
				value,
				graphemes(textOf(value), ctx),
				(glyph) => glyph.toUpperCase(),
				ctx,
			)
		},
	},
	{
		name: 'lower',
		category: 'text',
		description: 'Converts text to lowercase.',
		params: [{ name: 'text', type: 'text', description: 'The text to convert' }],
		returns: 'text',
		marks: 'keep',
		examples: [{ formula: 'lower("SUN")', result: '"sun"' }],
		impl: (args, ctx) => {
			const value = args[0] as FormulaValue
			return mapMarkedGraphemes(
				value,
				graphemes(textOf(value), ctx),
				(glyph) => glyph.toLowerCase(),
				ctx,
			)
		},
	},
	{
		name: 'replace',
		category: 'text',
		description:
			'Replaces the first match of a pattern. Patterns are regex, and the replacement can use $1 for a group.',
		params: [
			{ name: 'text', type: 'text', description: 'The text to search' },
			{ name: 'pattern', type: 'text', description: 'Regex to find' },
			{
				name: 'replacement',
				type: 'text',
				description: 'Text to put in its place',
			},
		],
		returns: 'text',
		marks: 'plain',
		examples: [
			{ formula: 'replace("2024-05-01", "-", "/")', result: '"2024/05-01"' },
			{
				formula: 'replace("My Video - YouTube", " - YouTube$", "")',
				result: '"My Video"',
			},
			{
				formula: 'replace("v=abc&t=4", "v=(\\\\w+).*", "$1")',
				result: '"abc"',
			},
		],
		impl: (args, ctx) =>
			regexReplace(
				args[0] as FormulaValue,
				args[1] as FormulaValue,
				args[2] as FormulaValue,
				false,
				ctx,
			),
	},
	{
		name: 'replaceAll',
		category: 'text',
		description: 'Replaces every match of a pattern. Patterns are regex.',
		params: [
			{ name: 'text', type: 'text', description: 'The text to search' },
			{ name: 'pattern', type: 'text', description: 'Regex to find' },
			{
				name: 'replacement',
				type: 'text',
				description: 'Text to put in its place',
			},
		],
		returns: 'text',
		marks: 'plain',
		examples: [
			{
				formula: 'replaceAll("2024-05-01", "-", "/")',
				result: '"2024/05/01"',
			},
			{ formula: 'replaceAll("a1b2", "\\\\d", "#")', result: '"a#b#"' },
		],
		impl: (args, ctx) =>
			regexReplace(
				args[0] as FormulaValue,
				args[1] as FormulaValue,
				args[2] as FormulaValue,
				true,
				ctx,
			),
	},
	{
		name: 'test',
		category: 'text',
		description: 'Checks whether text matches a pattern. Patterns are regex.',
		params: [
			{ name: 'text', type: 'text', description: 'The text to check' },
			{ name: 'pattern', type: 'text', description: 'Regex to look for' },
		],
		returns: 'boolean',
		examples: [{ formula: 'test("Order 1234", "\\\\d+")', result: 'true' }],
		impl: (args, ctx) =>
			regexTest(args[0] as FormulaValue, args[1] as FormulaValue, ctx),
	},
	{
		name: 'match',
		category: 'text',
		description:
			'Returns a list of every match of a pattern. Patterns are regex.',
		params: [
			{ name: 'text', type: 'text', description: 'The text to search' },
			{ name: 'pattern', type: 'text', description: 'Regex to find' },
		],
		returns: 'list',
		marks: 'keep',
		examples: [
			{
				formula: 'match("a1b22c333", "\\\\d+")',
				result: '["1", "22", "333"]',
			},
		],
		impl: (args, ctx) =>
			regexMatch(args[0] as FormulaValue, args[1] as FormulaValue, ctx),
	},
	{
		name: 'slice',
		category: 'text',
		description:
			'Returns part of text or a list, from start up to (not including) end.',
		params: [
			{ name: 'value', type: ['text', 'list'], description: 'Text or a list' },
			{ name: 'start', type: 'number', description: 'Where to start, from 0' },
			{
				name: 'end',
				type: 'number',
				description: 'Where to stop',
				...opt,
			},
		],
		returns: 'any',
		marks: 'keep',
		examples: [
			{ formula: 'slice("Sunflower", 0, 3)', result: '"Sun"' },
			{ formula: 'slice([1, 2, 3, 4], 1)', result: '[2, 3, 4]' },
		],
		impl: (args, ctx) => {
			const value = args[0] as FormulaValue
			const start = args[1] as FormulaValue
			const end = args[2] as FormulaValue | undefined
			return sliceText(
				value,
				start.type === 'number' ? start.value : 0,
				end?.type === 'number' ? end.value : undefined,
				ctx,
			)
		},
	},
	{
		name: 'substring',
		category: 'text',
		description:
			'Returns part of text, from start up to (not including) end.',
		params: [
			{ name: 'text', type: 'text', description: 'The text' },
			{ name: 'start', type: 'number', description: 'Where to start, from 0' },
			{
				name: 'end',
				type: 'number',
				description: 'Where to stop',
				...opt,
			},
		],
		returns: 'text',
		marks: 'keep',
		examples: [{ formula: 'substring("Sunflower", 3)', result: '"flower"' }],
		impl: (args, ctx) => {
			const start = args[1] as FormulaValue
			const end = args[2] as FormulaValue | undefined
			return substringText(
				args[0] as FormulaValue,
				start.type === 'number' ? start.value : 0,
				end?.type === 'number' ? end.value : undefined,
				ctx,
			)
		},
	},
	{
		name: 'contains',
		category: 'text',
		description:
			'Checks whether text contains other text. Not a pattern: the search is literal.',
		params: [
			{ name: 'text', type: 'text', description: 'The text to check' },
			{ name: 'search', type: 'text', description: 'Text to look for' },
		],
		returns: 'boolean',
		examples: [{ formula: 'contains("Notion tips", "tips")', result: 'true' }],
		impl: (args) =>
			makeBoolean(
				textOf(args[0] as FormulaValue).includes(textOf(args[1] as FormulaValue)),
			),
	},
	{
		name: 'split',
		category: 'text',
		description:
			'Splits text into a list at each separator. The separator is literal text unless pattern is true. Then it is a pattern: a group in parentheses is kept as its own item, and a literal parenthesis is \\(.',
		params: [
			{ name: 'text', type: 'text', description: 'The text to split' },
			{
				name: 'separator',
				type: 'text',
				description:
					'Where to split. Literal text, unless pattern is true. Then a group in parentheses is kept, and a real parenthesis is written \\(.',
				...opt,
			},
			{
				name: 'pattern',
				type: 'boolean',
				description:
					'True to read the separator as a pattern. A group in parentheses is kept. A literal parenthesis is \\(.',
				...opt,
			},
		],
		returns: 'list',
		marks: 'keep',
		examples: [
			{ formula: 'split("a,b,c", ",")', result: '["a", "b", "c"]' },
			{ formula: 'split("a.b", ".")', result: '["a", "b"]' },
			{
				formula: 'split("Ada - Grace", "( - )", true)',
				result: '["Ada", " - ", "Grace"]',
			},
			{
				formula: 'split("a(b)", "\\\\(", true)',
				result: '["a", "b)"]',
			},
		],
		impl: (args, ctx) => {
			const value = args[0] as FormulaValue
			const separator = args[1] as FormulaValue | undefined
			const pattern = args[2] as FormulaValue | undefined
			if (pattern?.type === 'boolean' && pattern.value) {
				if (!separator) return ctx.fail('split() needs a separator to use as a pattern.')
				return regexSplit(value, separator, ctx)
			}
			const runs = textRuns(value)
			const source = runs.map((run) => run.text).join('')
			if (!separator || !textOf(separator)) {
				const glyphs = graphemes(source, ctx)
				let offset = 0
				return makeList(
					glyphs.map((glyph) => {
						const part = makeRichText(
							sliceRuns(runs, offset, offset + glyph.length),
							ctx,
						)
						offset += glyph.length
						return part
					}),
				)
			}
			const sep = textOf(separator)
			const parts: FormulaValue[] = []
			let start = 0
			while (start <= source.length) {
				const at = sep ? source.indexOf(sep, start) : -1
				if (at < 0) {
					parts.push(makeRichText(sliceRuns(runs, start, source.length), ctx))
					break
				}
				parts.push(makeRichText(sliceRuns(runs, start, at), ctx))
				start = at + sep.length
				if (parts.length > 10_000) ctx.fail('This list has more than 10,000 items.')
			}
			return makeList(parts)
		},
	},
	{
		name: 'textBefore',
		category: 'text',
		description:
			'Returns the text before the first separator. Several separators, or a list of them, cut at whichever appears first in the text. If none are found, the result is empty.',
		params: [
			{ name: 'text', type: 'text', description: 'The text' },
			cutSeparator,
		],
		returns: 'text',
		marks: 'keep',
		examples: [
			{
				formula: 'textBefore("Notion Links | Ada Lovelace", " | ")',
				result: '"Notion Links"',
			},
			{
				formula: 'textBefore("Notion Links - Ada Lovelace", [" | ", " - ", " – "])',
				result: '"Notion Links"',
			},
			{ formula: 'textBefore("Ada", " | ")', result: 'empty' },
		],
		impl: (args, ctx) =>
			cutText(args[0] as FormulaValue, (args as FormulaValue[]).slice(1), 'before', ctx),
	},
	{
		name: 'textAfter',
		category: 'text',
		description:
			'Returns the text after the first separator, including any later copies of it. Several separators, or a list of them, cut at whichever appears first in the text. If none are found, the result is empty.',
		params: [
			{ name: 'text', type: 'text', description: 'The text' },
			cutSeparator,
		],
		returns: 'text',
		marks: 'keep',
		examples: [
			{
				formula: 'textAfter("Notion Links | Ada Lovelace", " | ")',
				result: '"Ada Lovelace"',
			},
			{
				formula: 'textAfter("a | b | c", " | ")',
				result: '"b | c"',
			},
			{
				formula: 'textAfter("Notion Links – Ada Lovelace", " | ", " - ", " – ")',
				result: '"Ada Lovelace"',
			},
			{ formula: 'textAfter("Ada", " | ")', result: 'empty' },
		],
		impl: (args, ctx) =>
			cutText(args[0] as FormulaValue, (args as FormulaValue[]).slice(1), 'after', ctx),
	},
	{
		name: 'padStart',
		category: 'text',
		description: 'Adds characters to the start of text until it reaches a length.',
		params: [
			{ name: 'text', type: 'text', description: 'The text' },
			{ name: 'length', type: 'number', description: 'Target length' },
			{
				name: 'pad',
				type: 'text',
				description: 'Characters to add. Defaults to a space.',
				...opt,
			},
		],
		returns: 'text',
		marks: 'keep',
		marksNote:
			'Keeps bold, italic, and links on the original text. Added characters are plain unless the pad text has formatting.',
		examples: [{ formula: 'padStart("7", 3, "0")', result: '"007"' }],
		impl: (args, ctx) =>
			padText(
				args[0] as FormulaValue,
				(args[1] as FormulaValue).type === 'number' ?
					(args[1] as FormulaValue & { type: 'number' }).value
				:	0,
				args[2] as FormulaValue | undefined,
				true,
				ctx,
			),
	},
	{
		name: 'padEnd',
		category: 'text',
		description: 'Adds characters to the end of text until it reaches a length.',
		params: [
			{ name: 'text', type: 'text', description: 'The text' },
			{ name: 'length', type: 'number', description: 'Target length' },
			{
				name: 'pad',
				type: 'text',
				description: 'Characters to add. Defaults to a space.',
				...opt,
			},
		],
		returns: 'text',
		marks: 'keep',
		marksNote:
			'Keeps bold, italic, and links on the original text. Added characters are plain unless the pad text has formatting.',
		examples: [{ formula: 'padEnd("ab", 4, ".")', result: '"ab.."' }],
		impl: (args, ctx) =>
			padText(
				args[0] as FormulaValue,
				(args[1] as FormulaValue).type === 'number' ?
					(args[1] as FormulaValue & { type: 'number' }).value
				:	0,
				args[2] as FormulaValue | undefined,
				false,
				ctx,
			),
	},
	{
		name: 'repeat',
		category: 'text',
		description: 'Repeats text a number of times.',
		params: [
			{ name: 'text', type: 'text', description: 'The text' },
			{ name: 'count', type: 'number', description: 'How many times' },
		],
		returns: 'text',
		marks: 'keep',
		examples: [{ formula: 'repeat("ab", 3)', result: '"ababab"' }],
		impl: (args, ctx) => {
			const count = args[1] as FormulaValue
			return repeatText(
				args[0] as FormulaValue,
				count.type === 'number' ? count.value : 0,
				ctx,
			)
		},
	},
	{
		name: 'format',
		category: 'text',
		description: 'Converts any value to text.',
		params: [{ name: 'value', type: 'any', description: 'Any value' }],
		returns: 'text',
		marks: 'plain',
		examples: [
			{ formula: 'format(42)', result: '"42"' },
			{ formula: 'format(true)', result: '"true"' },
		],
		impl: (args, ctx) => makeText(formatFormulaValue(args[0] as FormulaValue), ctx),
	},
	{
		name: 'trim',
		category: 'text',
		description: 'Removes spaces and line breaks from both ends of text.',
		params: [{ name: 'text', type: 'text', description: 'The text' }],
		returns: 'text',
		marks: 'keep',
		examples: [{ formula: 'trim("  hi  ")', result: '"hi"' }],
		impl: (args, ctx) => {
			const runs = textRuns(args[0] as FormulaValue)
			const plain = runs.map((run) => run.text).join('')
			const trimmed = plain.trim()
			if (!trimmed) return makeText('', ctx)
			const start = plain.length - plain.trimStart().length
			return makeRichText(sliceRuns(runs, start, start + trimmed.length), ctx)
		},
	},
	{
		name: 'capitalize',
		category: 'text',
		description: 'Uppercases the first character of text.',
		params: [{ name: 'text', type: 'text', description: 'The text' }],
		returns: 'text',
		marks: 'keep',
		examples: [{ formula: 'capitalize("sunflower")', result: '"Sunflower"' }],
		impl: (args, ctx) => capitalizeText(args[0] as FormulaValue, ctx),
	},
	{
		name: 'startsWith',
		category: 'text',
		description: 'Checks whether text starts with other text.',
		params: [
			{ name: 'text', type: 'text', description: 'The text' },
			{ name: 'search', type: 'text', description: 'Text to look for' },
		],
		returns: 'boolean',
		examples: [
			{ formula: 'startsWith("Sunflower", "Sun")', result: 'true' },
		],
		impl: (args) =>
			makeBoolean(
				textOf(args[0] as FormulaValue).startsWith(
					textOf(args[1] as FormulaValue),
				),
			),
	},
	{
		name: 'endsWith',
		category: 'text',
		description: 'Checks whether text ends with other text.',
		params: [
			{ name: 'text', type: 'text', description: 'The text' },
			{ name: 'search', type: 'text', description: 'Text to look for' },
		],
		returns: 'boolean',
		examples: [{ formula: 'endsWith("notes.md", ".md")', result: 'true' }],
		impl: (args) =>
			makeBoolean(
				textOf(args[0] as FormulaValue).endsWith(textOf(args[1] as FormulaValue)),
			),
	},
]
