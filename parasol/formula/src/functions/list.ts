import type { FormulaFunctionSpec, FormulaTextRun, FormulaValue } from '../types'
import { markedAt } from '../marked'
import { graphemes } from '../text'
import {
	EMPTY,
	formulaLiteral,
	formatFormulaValue,
	listOf,
	makeBoolean,
	makeList,
	makeRichText,
	makeText,
	textOf,
	textRuns,
	valuesEqual,
} from '../values'

export const listFunctions: FormulaFunctionSpec[] = [
	{
		name: 'at',
		category: 'list',
		description:
			'Returns the item at a position, counting from 0. Negative positions count from the end.',
		params: [
			{ name: 'list', type: ['list', 'text'], description: 'A list or text' },
			{ name: 'index', type: 'number', description: 'The position' },
		],
		returns: 'any',
		marks: 'keep',
		examples: [{ formula: 'at(["a", "b", "c"], -1)', result: '"c"' }],
		impl: (args, ctx) => {
			const value = args[0] as FormulaValue
			const index = args[1] as FormulaValue
			const at = index.type === 'number' ? Math.trunc(index.value) : 0
			if (
				value.type === 'text' ||
				value.type === 'richtext' ||
				value.type === 'empty'
			) {
				return markedAt(value, graphemes(textOf(value), ctx), at, ctx)
			}
			return listOf(value).at(at) ?? EMPTY
		},
	},
	{
		name: 'first',
		category: 'list',
		description: 'Returns the first item in a list.',
		params: [{ name: 'list', type: 'list', description: 'A list' }],
		returns: 'any',
		marks: 'keep',
		examples: [{ formula: 'first([1, 2])', result: '1' }],
		impl: (args) => listOf(args[0] as FormulaValue)[0] ?? EMPTY,
	},
	{
		name: 'last',
		category: 'list',
		description: 'Returns the last item in a list.',
		params: [{ name: 'list', type: 'list', description: 'A list' }],
		returns: 'any',
		marks: 'keep',
		examples: [{ formula: 'last([1, 2])', result: '2' }],
		impl: (args) => listOf(args[0] as FormulaValue).at(-1) ?? EMPTY,
	},
	{
		name: 'join',
		category: 'list',
		description: 'Joins the items in a list into text, with a separator between them.',
		params: [
			{ name: 'list', type: 'list', description: 'A list' },
			{ name: 'separator', type: 'text', description: 'Text between items' },
		],
		returns: 'text',
		marks: 'keep',
		examples: [{ formula: 'join(["a", "b"], ", ")', result: '"a, b"' }],
		impl: (args, ctx) => {
			const items = listOf(args[0] as FormulaValue)
			const separator = textRuns(args[1] as FormulaValue)
			const runs: FormulaTextRun[] = []
			items.forEach((item, index) => {
				if (index > 0) {
					for (const run of separator) runs.push({ ...run })
				}
				for (const run of textRuns(item)) runs.push({ ...run })
			})
			return makeRichText(runs, ctx)
		},
	},
	{
		name: 'includes',
		category: 'list',
		description: 'Checks whether a list contains a value.',
		params: [
			{ name: 'list', type: 'list', description: 'A list' },
			{ name: 'value', type: 'any', description: 'Value to look for' },
		],
		returns: 'boolean',
		examples: [{ formula: 'includes([1, 2], 2)', result: 'true' }],
		impl: (args) =>
			makeBoolean(
				listOf(args[0] as FormulaValue).some((item) =>
					valuesEqual(item, args[1] as FormulaValue),
				),
			),
	},
	{
		name: 'reverse',
		category: 'list',
		description: 'Reverses the order of a list.',
		params: [{ name: 'list', type: 'list', description: 'A list' }],
		returns: 'list',
		examples: [{ formula: 'reverse([1, 2, 3])', result: '[3, 2, 1]' }],
		impl: (args) => makeList([...listOf(args[0] as FormulaValue)].reverse()),
	},
	{
		name: 'unique',
		category: 'list',
		description: 'Removes duplicate items from a list.',
		params: [{ name: 'list', type: 'list', description: 'A list' }],
		returns: 'list',
		examples: [{ formula: 'unique([1, 1, 2])', result: '[1, 2]' }],
		impl: (args) => {
			const seen = new Set<string>()
			return makeList(
				listOf(args[0] as FormulaValue).filter((item) => {
					const key = item.type + formulaLiteral(item)
					if (seen.has(key)) return false
					seen.add(key)
					return true
				}),
			)
		},
	},
	{
		name: 'sort',
		category: 'list',
		description:
			'Sorts a list. Numbers sort numerically, and text sorts alphabetically. A second argument is the sort key for each item. current is the item, and index is its position starting at 0.',
		params: [
			{ name: 'list', type: 'list', description: 'A list' },
			{
				name: 'expression',
				type: 'any',
				optional: true,
				description:
					'Sort key for each item. current is the item, and index is its position from 0. Omit it to sort the items themselves.',
			},
		],
		returns: 'list',
		examples: [
			{ formula: 'sort([2, 3, 1])', result: '[1, 2, 3]' },
			{ formula: 'sort(["b", "a", "c"])', result: '["a", "b", "c"]' },
			{
				formula: 'sort(["aaa", "bb", "c"], length(current))',
				result: '["c", "bb", "aaa"]',
			},
			{
				formula: 'sort([["a", 2], ["b", 1]], at(current, 1))',
				result: '[["b", 1], ["a", 2]]',
			},
			{
				formula: 'sort(["10", "2", "1"], toNumber(current))',
				result: '["1", "2", "10"]',
			},
		],
		binding: 'sort',
	},
	{
		name: 'flat',
		category: 'list',
		description: 'Flattens a list by one level.',
		params: [{ name: 'list', type: 'list', description: 'A list of lists' }],
		returns: 'list',
		examples: [{ formula: 'flat([[1, 2], [3, 4]])', result: '[1, 2, 3, 4]' }],
		impl: (args) =>
			makeList(
				listOf(args[0] as FormulaValue).flatMap((item) =>
					item.type === 'list' ? item.value : [item],
				),
			),
	},
	{
		name: 'splice',
		category: 'list',
		description:
			'Replaces a stretch of a list, starting at a position, with new items.',
		params: [
			{ name: 'list', type: 'list', description: 'A list' },
			{ name: 'start', type: 'number', description: 'Where to start, from 0' },
			{
				name: 'deleteCount',
				type: 'number',
				description: 'How many items to remove',
			},
			{
				name: 'items',
				type: 'any',
				variadic: true,
				optional: true,
				description: 'Items to insert',
			},
		],
		returns: 'list',
		examples: [
			{
				formula: 'splice([1, 2, 3, 4, 5], 1, 1, "👀")',
				result: '[1, "👀", 3, 4, 5]',
			},
		],
		impl: (args) => {
			const items = [...listOf(args[0] as FormulaValue)]
			const start = args[1] as FormulaValue
			const count = args[2] as FormulaValue
			const at = start.type === 'number' ? Math.trunc(start.value) : 0
			const remove = count.type === 'number' ? Math.max(0, Math.trunc(count.value)) : 0
			const index = at < 0 ? Math.max(0, items.length + at) : at
			items.splice(index, remove, ...(args.slice(3) as FormulaValue[]))
			return makeList(items)
		},
	},
	{
		name: 'map',
		category: 'list',
		description:
			'Returns a new list by running the expression on each item. current is the item, and index is its position starting at 0.',
		params: [
			{ name: 'list', type: 'list', description: 'A list' },
			{
				name: 'expression',
				type: 'any',
				description: 'Calculated for each item',
			},
		],
		returns: 'list',
		examples: [
			{ formula: 'map([1, 2, 3], current + 1)', result: '[2, 3, 4]' },
			{ formula: '[1, 2, 3].map(current + index)', result: '[1, 3, 5]' },
		],
		binding: 'map',
	},
	{
		name: 'filter',
		category: 'list',
		description:
			'Returns the items where the expression is true. current is the item, and index is its position starting at 0.',
		params: [
			{ name: 'list', type: 'list', description: 'A list' },
			{
				name: 'expression',
				type: 'boolean',
				description: 'True for items to keep',
			},
		],
		returns: 'list',
		examples: [
			{ formula: 'filter([1, 2, 3], current > 1)', result: '[2, 3]' },
			{ formula: 'filter(["a", "b", "c"], index == 1)', result: '["b"]' },
		],
		binding: 'filter',
	},
	{
		name: 'find',
		category: 'list',
		description:
			'Returns the first item where the expression is true, or empty when none match. current is the item, and index is its position starting at 0.',
		params: [
			{ name: 'list', type: 'list', description: 'A list' },
			{
				name: 'expression',
				type: 'boolean',
				description: 'True for the item to return',
			},
		],
		returns: 'any',
		examples: [
			{ formula: 'find(["a", "b", "c"], current == "b")', result: '"b"' },
			{ formula: 'find([1, 2], current > 5)', result: 'empty' },
		],
		binding: 'find',
	},
	{
		name: 'findIndex',
		category: 'list',
		description:
			'Returns the position of the first item where the expression is true, starting at 0, or -1 when none match.',
		params: [
			{ name: 'list', type: 'list', description: 'A list' },
			{
				name: 'expression',
				type: 'boolean',
				description: 'True for the item to find',
			},
		],
		returns: 'number',
		examples: [
			{ formula: 'findIndex(["a", "b"], current == "b")', result: '1' },
			{ formula: 'findIndex([1, 2], current > 5)', result: '-1' },
		],
		binding: 'findIndex',
	},
	{
		name: 'some',
		category: 'list',
		description:
			'True if the expression is true for any item. An empty list is false. current is the item, and index is its position starting at 0.',
		params: [
			{ name: 'list', type: 'list', description: 'A list' },
			{
				name: 'expression',
				type: 'boolean',
				description: 'True for a matching item',
			},
		],
		returns: 'boolean',
		examples: [
			{ formula: 'some([1, 2, 3], current > 2)', result: 'true' },
			{ formula: 'some([1, 2], current > 5)', result: 'false' },
		],
		binding: 'some',
	},
	{
		name: 'every',
		category: 'list',
		description:
			'True if the expression is true for every item. An empty list is true. current is the item, and index is its position starting at 0.',
		params: [
			{ name: 'list', type: 'list', description: 'A list' },
			{
				name: 'expression',
				type: 'boolean',
				description: 'True for every item',
			},
		],
		returns: 'boolean',
		examples: [
			{ formula: 'every([1, 2, 3], current > 0)', result: 'true' },
			{ formula: 'every([], current > 0)', result: 'true' },
		],
		binding: 'every',
	},
	{
		name: 'count',
		category: 'list',
		description:
			'Counts the items where the expression is true. current is the item, and index is its position starting at 0.',
		params: [
			{ name: 'list', type: 'list', description: 'A list' },
			{
				name: 'expression',
				type: 'boolean',
				description: 'True for items to count',
			},
		],
		returns: 'number',
		examples: [
			{
				formula: 'count(["Luffy", "Nami", "Sanji"], current.contains("a"))',
				result: '2',
			},
			{ formula: '["a", "b", "a"].count(current == "a")', result: '2' },
		],
		binding: 'count',
	},
]

export function compareFormulaValues(a: FormulaValue, b: FormulaValue): number {
	const left = sortKey(a)
	const right = sortKey(b)
	if (left.rank !== right.rank) return left.rank - right.rank
	if (typeof left.value === 'number' && typeof right.value === 'number') {
		return left.value - right.value
	}
	return String(left.value).localeCompare(String(right.value))
}

function sortKey(value: FormulaValue): { rank: number; value: number | string } {
	switch (value.type) {
		case 'empty':
			return { rank: 0, value: 0 }
		case 'boolean':
			return { rank: 1, value: value.value ? 1 : 0 }
		case 'number':
			return { rank: 2, value: value.value }
		case 'date':
			return { rank: 3, value: Date.parse(value.value.start) }
		case 'text':
			return { rank: 4, value: value.value }
		case 'richtext':
			return { rank: 4, value: textOf(value) }
		case 'list':
			return { rank: 5, value: formulaLiteral(value) }
		case 'blocks':
			return { rank: 6, value: formatFormulaValue(value) }
		case 'image':
			return { rank: 7, value: formatFormulaValue(value) }
	}
}
