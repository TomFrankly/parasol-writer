/**
 * Documentation copy for the formula language.
 *
 * Function descriptions, parameters, and examples live on each
 * `FormulaFunctionSpec` in `functions/`. This file holds the examples for
 * page-data tokens, which depend on the token's type rather than one page's
 * value. Both are the source for the editor's docs panel and for generated
 * documentation later. `{name}` stands in for the token's name.
 */
import type { FormulaFunctionSpec, FormulaImageSource, FormulaValueType } from './types'

export type FormulaDocExample = {
	formula: string
	result: string
	/** The result is the error message the formula gives. */
	error?: boolean
}

export const FORMULA_TOKEN_EXAMPLES: Partial<
	Record<FormulaValueType, FormulaDocExample[]>
> = {
	text: [
		{
			formula: '{name}.upper()',
			result: 'The text in uppercase',
		},
		{
			formula: '{name}.length()',
			result: 'How many characters the text has',
		},
		{
			formula: 'replace({name}, " - YouTube$", "")',
			result: 'The text with a trailing " - YouTube" removed',
		},
	],
	number: [
		{
			formula: 'round({name}, 2)',
			result: 'The number rounded to two decimal places',
		},
		{
			formula: '{name} > 0',
			result: 'Whether the number is greater than zero',
		},
	],
	boolean: [
		{
			formula: 'if({name}, "yes", "no")',
			result: '"yes" when it is true, "no" when it is false',
		},
	],
	date: [
		{
			formula: 'format({name})',
			result: 'The date as text',
		},
	],
	image: [
		{
			formula: 'if(missing({name}), "none", "found")',
			result: 'Whether the page has this image',
		},
		{
			formula: 'fileType({name}) == "png"',
			result: 'Whether the image is a PNG',
		},
		{
			formula: 'minDimension({name}) >= 128',
			result: 'Whether both sides are at least 128 pixels',
		},
		{
			formula: 'isTransparent({name})',
			result: 'Whether part of the image is see-through',
		},
	],
	list: [
		{
			formula: 'length({name})',
			result: 'How many items the list has',
		},
		{
			formula: 'first({name})',
			result: 'The first item',
		},
	],
}

export function tokenDocExamples(
	name: string,
	type: FormulaValueType,
): FormulaDocExample[] {
	const rows = FORMULA_TOKEN_EXAMPLES[type] ?? FORMULA_TOKEN_EXAMPLES.text ?? []
	return rows.map((row) => ({
		formula: row.formula.replaceAll('{name}', name),
		result: row.result,
	}))
}

/**
 * The page images a formula can use as chips. A screenshot is taken only
 * when the formula's result or an image function needs it.
 */
export const FORMULA_IMAGE_TOKENS: {
	source: FormulaImageSource | 'icons'
	name: string
	type: FormulaValueType
	description: string
}[] = [
	{
		source: 'thumbnail',
		name: 'Thumbnail',
		type: 'image',
		description:
			"The page's preview image, from og:image, twitter:image, or the site's own thumbnail. Missing when the page has none.",
	},
	{
		source: 'icon',
		name: 'Icon',
		type: 'image',
		description: "The page's best icon: the largest, sharpest one it declares.",
	},
	{
		source: 'icons',
		name: 'Icons',
		type: 'list',
		description:
			'Every icon the page declares, best first: favicons, Apple touch icons, SVG icons, and /favicon.ico. Use find() to pick one.',
	},
	{
		source: 'screenshotViewport',
		name: 'Screenshot (viewport)',
		type: 'image',
		description: 'A screenshot of the part of the page on screen.',
	},
	{
		source: 'screenshotFullPage',
		name: 'Screenshot (full page)',
		type: 'image',
		description: 'A screenshot of the whole page, top to bottom.',
	},
]
