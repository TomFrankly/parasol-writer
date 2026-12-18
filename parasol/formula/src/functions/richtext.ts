/**
 * Formatting functions. A rich-text result keeps its marks when it becomes
 * a paragraph. Text functions that return plain text drop the marks.
 */
import type { FormulaCallContext, FormulaFunctionSpec, FormulaTextRun, FormulaValue, FormulaValueType } from '../types'

import { makeRichText, textOf, textRuns } from '../values'

const COLORS = new Set([
	'gray',
	'brown',
	'orange',
	'yellow',
	'green',
	'blue',
	'purple',
	'pink',
	'red',
])

function runsOf(value: FormulaValue): FormulaTextRun[] {
	return textRuns(value)
}

function parseStyle(code: string, ctx: FormulaCallContext): (run: FormulaTextRun) => void {
	const name = code.trim().toLowerCase()
	if (name === 'b') return (run) => { run.bold = true }
	if (name === 'i') return (run) => { run.italic = true }
	if (name === 's') return (run) => { run.strikethrough = true }
	if (name === 'u') return (run) => { run.underline = true }
	if (name === 'c') return (run) => { run.code = true }
	const background = name.endsWith('_background')
	const base = background ? name.slice(0, -'_background'.length) : name
	if (COLORS.has(base)) return (run) => { run.color = name }
	ctx.fail(`"${code}" isn't a text style.`)
}

function applyStyles(
	value: FormulaValue,
	codes: string[],
	ctx: FormulaCallContext,
): FormulaValue {
	const apply = codes.map((code) => parseStyle(code, ctx))
	const runs = runsOf(value).map((run) => {
		const next = { ...run }
		for (const style of apply) style(next)
		return next
	})
	return makeRichText(runs, ctx)
}

function knownMark(
	name: string,
): 'bold' | 'italic' | 'strikethrough' | 'underline' | 'code' | 'link' | 'color' | null {
	if (name === 'b' || name === 'bold') return 'bold'
	if (name === 'i' || name === 'italic') return 'italic'
	if (name === 's' || name === 'strikethrough') return 'strikethrough'
	if (name === 'u' || name === 'underline') return 'underline'
	if (name === 'c' || name === 'code') return 'code'
	if (name === 'link') return 'link'
	const background = name.endsWith('_background')
	const base = background ? name.slice(0, -'_background'.length) : name
	if (COLORS.has(base)) return 'color'
	return null
}

function clearStyle(run: FormulaTextRun, code: string, ctx: FormulaCallContext) {
	const name = code.trim().toLowerCase()
	const mark = knownMark(name)
	if (!mark) ctx.fail(`"${code}" isn't a text style.`)
	if (mark === 'color') {
		if (run.color && run.color.toLowerCase() === name) delete run.color
		return
	}
	delete run[mark]
}

const textParam = {
	name: 'text',
	type: ['text', 'richtext'] as FormulaValueType[],
	description: 'Text to format',
}

export const richTextFunctions: FormulaFunctionSpec[] = [
	{
		name: 'style',
		category: 'text',
		description:
			'Formats text. Styles are b, i, s, u, c, a color, or a color_background.',
		params: [
			textParam,
			{
				name: 'styles',
				type: 'text',
				variadic: true,
				description: 'One or more styles, such as "b" or "blue"',
			},
		],
		returns: 'richtext',
		marks: 'keep',
		examples: [
			{
				formula: 'style("Listen, Bub", "b", "i")',
				result: '"Listen, Bub" {b i}',
			},
			{ formula: 'style("Hi", "blue")', result: '"Hi" {blue}' },
		],
		impl: (args, ctx) => {
			const codes = (args.slice(1) as FormulaValue[]).map((value) => textOf(value))
			return applyStyles(args[0] as FormulaValue, codes, ctx)
		},
	},
	{
		name: 'unstyle',
		category: 'text',
		description:
			'Removes the formatting you name: bold, italic, underline, strikethrough, code, or link. Short codes b, i, u, s, and c work too. With no styles, it removes all of them.',
		params: [
			textParam,
			{
				name: 'styles',
				type: 'text',
				variadic: true,
				optional: true,
				description:
					'Marks to remove, such as "bold" or "link". Omit them to remove every mark.',
			},
		],
		returns: 'richtext',
		marks: 'keep',
		marksNote:
			'Removes the marks you name. Marks you leave stay. With no marks named, every mark is removed, including links.',
		examples: [
			{
				formula: 'unstyle(style("Hi", "b", "i"), "i")',
				result: '"Hi" {b}',
			},
			{ formula: 'unstyle(style("Hi", "b"))', result: '"Hi"' },
			{
				formula: 'unstyle(bold(italic("Hi")), "bold")',
				result: '"Hi" {i}',
			},
			{
				formula: 'unstyle(link("Hi", "https://example.com"), "link")',
				result: '"Hi"',
			},
		],
		impl: (args, ctx) => {
			const codes = (args.slice(1) as FormulaValue[]).map((value) => textOf(value))
			const runs = runsOf(args[0] as FormulaValue).map((run) => {
				const next = { ...run }
				if (!codes.length) {
					delete next.bold
					delete next.italic
					delete next.strikethrough
					delete next.underline
					delete next.code
					delete next.color
					delete next.link
				} else {
					for (const code of codes) clearStyle(next, code, ctx)
				}
				return next
			})
			return makeRichText(runs, ctx)
		},
	},
	{
		name: 'link',
		category: 'text',
		description: 'Turns text into a link.',
		params: [
			textParam,
			{ name: 'url', type: 'text', description: 'The link address' },
		],
		returns: 'richtext',
		marks: 'keep',
		examples: [
			{
				formula: 'link("Example", "https://example.com")',
				result: '"Example" {link:https://example.com}',
			},
		],
		impl: (args, ctx) => {
			const url = textOf(args[1] as FormulaValue).trim()
			const runs = runsOf(args[0] as FormulaValue).map((run) => ({
				...run,
				...(url ? { link: url } : {}),
			}))
			return makeRichText(runs, ctx)
		},
	},
	{
		name: 'bold',
		category: 'text',
		description: 'Makes text bold.',
		params: [textParam],
		returns: 'richtext',
		marks: 'keep',
		examples: [{ formula: 'bold("Hi")', result: '"Hi" {b}' }],
		impl: (args, ctx) => applyStyles(args[0] as FormulaValue, ['b'], ctx),
	},
	{
		name: 'italic',
		category: 'text',
		description: 'Makes text italic.',
		params: [textParam],
		returns: 'richtext',
		marks: 'keep',
		examples: [{ formula: 'italic("Hi")', result: '"Hi" {i}' }],
		impl: (args, ctx) => applyStyles(args[0] as FormulaValue, ['i'], ctx),
	},
	{
		name: 'underline',
		category: 'text',
		description: 'Makes text underlined.',
		params: [textParam],
		returns: 'richtext',
		marks: 'keep',
		examples: [{ formula: 'underline("Hi")', result: '"Hi" {u}' }],
		impl: (args, ctx) => applyStyles(args[0] as FormulaValue, ['u'], ctx),
	},
	{
		name: 'strikethrough',
		category: 'text',
		description: 'Strikes through text.',
		params: [textParam],
		returns: 'richtext',
		marks: 'keep',
		examples: [{ formula: 'strikethrough("Hi")', result: '"Hi" {s}' }],
		impl: (args, ctx) => applyStyles(args[0] as FormulaValue, ['s'], ctx),
	},
	{
		name: 'code',
		category: 'text',
		description: 'Makes text code.',
		params: [textParam],
		returns: 'richtext',
		marks: 'keep',
		examples: [{ formula: 'code("Hi")', result: '"Hi" {c}' }],
		impl: (args, ctx) => applyStyles(args[0] as FormulaValue, ['c'], ctx),
	},
]
