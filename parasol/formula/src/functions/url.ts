import type { FormulaFunctionSpec, FormulaValue } from '../types'
import { EMPTY, makeList, makeText, textOf } from '../values'

const EMAIL =
	/[A-Za-z0-9](?:[A-Za-z0-9._%+-]{0,62}[A-Za-z0-9])?@[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z]{2,63})+/g

const URL_IN_TEXT = /https?:\/\/[^\s<>"']+/gi

function firstEmail(value: string): string | null {
	EMAIL.lastIndex = 0
	const match = EMAIL.exec(value)
	return match ? match[0] : null
}

function firstUrl(value: string): string | null {
	URL_IN_TEXT.lastIndex = 0
	let match: RegExpExecArray | null
	while ((match = URL_IN_TEXT.exec(value))) {
		const trimmed = match[0].replace(/[.,;:!?)]+$/g, '')
		try {
			const url = new URL(trimmed)
			if (url.protocol === 'http:' || url.protocol === 'https:') return trimmed
		} catch {
			/* keep looking */
		}
	}
	return null
}

function parseUrl(value: string): URL | null {
	try {
		return new URL(value)
	} catch {
		return null
	}
}

export const urlFunctions: FormulaFunctionSpec[] = [
	{
		name: 'domain',
		category: 'url',
		description:
			'Returns the domain of a URL, without "www.". Empty if the text is not a URL.',
		params: [{ name: 'url', type: 'text', description: 'A URL' }],
		returns: 'text',
		marks: 'plain',
		examples: [
			{
				formula: 'domain("https://www.youtube.com/watch?v=7IczC2_u99A")',
				result: '"youtube.com"',
			},
		],
		impl: (args, ctx) => {
			const url = parseUrl(textOf(args[0] as FormulaValue))
			return url ? makeText(url.hostname.replace(/^www\./, ''), ctx) : EMPTY
		},
	},
	{
		name: 'path',
		category: 'url',
		description: 'Returns the path of a URL. Empty if the text is not a URL.',
		params: [{ name: 'url', type: 'text', description: 'A URL' }],
		returns: 'text',
		marks: 'plain',
		examples: [
			{
				formula: 'path("https://example.com/notion-links/?ref=weekly")',
				result: '"/notion-links/"',
			},
		],
		impl: (args, ctx) => {
			const url = parseUrl(textOf(args[0] as FormulaValue))
			return url ? makeText(url.pathname, ctx) : EMPTY
		},
	},
	{
		name: 'queryParam',
		category: 'url',
		description:
			'Returns one query parameter from a URL. Empty if it is missing.',
		params: [
			{ name: 'url', type: 'text', description: 'A URL' },
			{ name: 'name', type: 'text', description: 'The parameter name' },
		],
		returns: 'text',
		marks: 'plain',
		examples: [
			{
				formula: 'queryParam("https://youtube.com/watch?v=7IczC2_u99A", "v")',
				result: '"7IczC2_u99A"',
			},
		],
		impl: (args, ctx) => {
			const url = parseUrl(textOf(args[0] as FormulaValue))
			const found = url?.searchParams.get(textOf(args[1] as FormulaValue))
			return found != null ? makeText(found, ctx) : EMPTY
		},
	},
	{
		name: 'queryParams',
		category: 'url',
		description:
			'Returns every query parameter of a URL as a list of [name, value] pairs. Empty list if the text is not a URL. A value may contain "=".',
		params: [{ name: 'url', type: 'text', description: 'A URL' }],
		returns: 'list',
		marks: 'plain',
		examples: [
			{
				formula: 'queryParams("https://youtube.com/watch?v=7IczC2_u99A&t=96")',
				result: '[["v", "7IczC2_u99A"], ["t", "96"]]',
			},
			{ formula: 'queryParams("not a url")', result: '[]' },
		],
		impl: (args, ctx) => {
			const url = parseUrl(textOf(args[0] as FormulaValue))
			if (!url) return makeList([])
			const pairs: FormulaValue[] = []
			url.searchParams.forEach((value, name) => {
				pairs.push(makeList([makeText(name, ctx), makeText(value, ctx)]))
			})
			return makeList(pairs)
		},
	},
	{
		name: 'url',
		category: 'url',
		description:
			'Returns the first http or https URL in text. Empty if there is none.',
		params: [{ name: 'text', type: 'text', description: 'Text that may contain a URL' }],
		returns: 'text',
		marks: 'plain',
		examples: [
			{
				formula: 'url("See https://example.com/notion-links. Thanks")',
				result: '"https://example.com/notion-links"',
			},
			{ formula: 'url("no link here")', result: 'empty' },
		],
		impl: (args, ctx) => {
			const found = firstUrl(textOf(args[0] as FormulaValue))
			return found ? makeText(found, ctx) : EMPTY
		},
	},
	{
		name: 'encodeUrl',
		category: 'url',
		description:
			'Encodes text for a URL query. Spaces become %20, and characters such as ?, &, and + are encoded.',
		params: [{ name: 'text', type: 'text', description: 'The text to encode' }],
		returns: 'text',
		marks: 'plain',
		examples: [
			{
				formula: 'encodeUrl("How I take notes?")',
				result: '"How%20I%20take%20notes%3F"',
			},
			{ formula: 'encodeUrl("a+b")', result: '"a%2Bb"' },
		],
		impl: (args, ctx) =>
			makeText(encodeURIComponent(textOf(args[0] as FormulaValue)), ctx),
	},
	{
		name: 'decodeUrl',
		category: 'url',
		description:
			'Decodes a URL query value. %20 becomes a space. A broken escape is an error.',
		params: [{ name: 'text', type: 'text', description: 'The encoded text' }],
		returns: 'text',
		marks: 'plain',
		examples: [
			{
				formula: 'decodeUrl("How%20I%20take%20notes%3F")',
				result: '"How I take notes?"',
			},
			{ formula: 'decodeUrl("a%2Bb")', result: '"a+b"' },
			{ formula: 'decodeUrl(encodeUrl("a+b"))', result: '"a+b"' },
		],
		impl: (args, ctx) => {
			try {
				return makeText(decodeURIComponent(textOf(args[0] as FormulaValue)), ctx);
			} catch {
				return ctx.fail('This text is not a valid URL encoding.');
			}
		},
	},
	{
		name: 'email',
		category: 'text',
		description:
			'Returns the first email address in text. Empty if there is none.',
		params: [{ name: 'text', type: 'text', description: 'Text that may contain an email address' }],
		returns: 'text',
		marks: 'plain',
		examples: [
			{
				formula: 'email("Write to hello@example.com today")',
				result: '"hello@example.com"',
			},
			{ formula: 'email("no address")', result: 'empty' },
		],
		impl: (args, ctx) => {
			const found = firstEmail(textOf(args[0] as FormulaValue))
			return found ? makeText(found, ctx) : EMPTY
		},
	},
]
