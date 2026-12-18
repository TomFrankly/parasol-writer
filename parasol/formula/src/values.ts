/** Value constructors, formatting, and the size limits every function shares. */
import type { FormulaCallContext, FormulaError, FormulaImage, FormulaImageSource, FormulaTextRun, FormulaValue } from './types'

import { formatStoredDate } from './calendar-date';

export const FORMULA_LIMITS = {
	source: 10_000,
	depth: 64,
	steps: 10_000,
	text: 100_000,
	list: 10_000,
	regexPattern: 1_000,
	regexInput: 100_000,
	textWork: 2_000_000,
} as const

export const EMPTY: FormulaValue = { type: 'empty' }

export class FormulaFailure extends Error {
	readonly kind: FormulaError['kind']
	from: number
	to: number
	/** When false, the evaluator attaches the current node's range. */
	located: boolean

	constructor(
		kind: FormulaError['kind'],
		message: string,
		from = 0,
		to = 0,
		located = false,
	) {
		super(message)
		this.name = 'FormulaFailure'
		this.kind = kind
		this.from = from
		this.to = to
		this.located = located
	}
}

export function formulaFailure(
	kind: FormulaError['kind'],
	message: string,
	from = 0,
	to = 0,
): never {
	throw new FormulaFailure(kind, message, from, to, true)
}

const TYPE_LABEL: Record<string, string> = {
	text: 'text',
	richtext: 'rich text',
	number: 'a number',
	boolean: 'true or false',
	date: 'a date',
	list: 'a list',
	blocks: 'blocks',
	image: 'an image',
	empty: 'an empty value',
	any: 'any value',
}

export function typeLabel(type: string): string {
	return TYPE_LABEL[type] || type
}

export function formatNumber(n: number): string {
	if (Number.isInteger(n)) return String(n)
	return String(parseFloat(n.toPrecision(12)))
}

export function formatFormulaValue(value: FormulaValue): string {
	switch (value.type) {
		case 'text':
			return value.value
		case 'richtext':
			return value.value.map((run) => run.text).join('')
		case 'number':
			return formatNumber(value.value)
		case 'boolean':
			return value.value ? 'true' : 'false'
		case 'date':
			return value.value.start
		case 'list':
			return value.value.map(formatFormulaValue).join(', ')
		case 'blocks':
			return value.blocks.length === 1 ? '1 block' : `${value.blocks.length} blocks`
		case 'image':
			return value.value.url ?? imageName(value.value)
		case 'empty':
			return ''
	}
}

const IMAGE_SOURCE_NAME: Record<FormulaImageSource, string> = {
	thumbnail: 'Thumbnail',
	icon: 'Icon',
	screenshotViewport: 'Screenshot (viewport)',
	screenshotFullPage: 'Screenshot (full page)',
	url: 'Image',
}

/** The image's label, or what kind of image it is. */
export function imageName(image: FormulaImage): string {
	return image.label || IMAGE_SOURCE_NAME[image.source] || 'Image'
}

export function makeImage(image: FormulaImage): FormulaValue {
	return { type: 'image', value: image }
}

/** A long address (a data: URL) is cut short so a preview stays readable. */
function shortUrl(url: string): string {
	return url.length > 60 ? `${url.slice(0, 57)}…` : url
}

function markKey(run: FormulaTextRun): string {
	return [
		run.bold ? 'b' : '',
		run.italic ? 'i' : '',
		run.strikethrough ? 's' : '',
		run.underline ? 'u' : '',
		run.code ? 'c' : '',
		run.color || '',
		run.link || '',
	].join('\u0001')
}

function runHasMarks(run: FormulaTextRun): boolean {
	return !!(
		run.bold ||
		run.italic ||
		run.strikethrough ||
		run.underline ||
		run.code ||
		run.color ||
		run.link
	)
}

function formatDisplayDate(iso: string): string {
	return formatStoredDate(iso);
}

function formatDisplayDateValue(value: {
	start: string
	end: string | null
}): string {
	const start = formatDisplayDate(value.start)
	if (!value.end || value.end === value.start) return start
	return `${start} – ${formatDisplayDate(value.end)}`
}

/** The runs a value contributes when formatting is kept. */
export function textRuns(value: FormulaValue): FormulaTextRun[] {
	if (value.type === 'empty') return []
	if (value.type === 'richtext') return value.value.map((run) => ({ ...run }))
	const text =
		value.type === 'date' ?
			formatDisplayDateValue(value.value)
		:	formatFormulaValue(value)
	return text ? [{ text }] : []
}

/**
 * Rich text when any run is formatted, plain text when none are.
 * Adjacent runs with the same formatting are joined.
 */
export function makeRichText(
	runs: FormulaTextRun[],
	ctx?: FormulaCallContext,
): FormulaValue {
	const merged: FormulaTextRun[] = []
	for (const run of runs) {
		if (!run.text) continue
		const previous = merged[merged.length - 1]
		if (previous && markKey(previous) === markKey(run)) {
			previous.text += run.text
			continue
		}
		merged.push({ ...run })
	}
	const text = merged.map((run) => run.text).join('')
	if (!merged.some(runHasMarks)) return makeText(text, ctx)
	makeText(text, ctx)
	return { type: 'richtext', value: merged }
}

/** How examples and the docs panel print a value. */
function richLiteral(run: FormulaTextRun): string {
	const tags: string[] = []
	if (run.bold) tags.push('b')
	if (run.italic) tags.push('i')
	if (run.strikethrough) tags.push('s')
	if (run.underline) tags.push('u')
	if (run.code) tags.push('c')
	if (run.color) tags.push(run.color)
	if (run.link) tags.push(`link:${run.link}`)
	const text = JSON.stringify(run.text)
	return tags.length ? `${text} {${tags.join(' ')}}` : text
}

export function formulaLiteral(value: FormulaValue): string {
	switch (value.type) {
		case 'text':
			return JSON.stringify(value.value)
		case 'richtext':
			return value.value.map(richLiteral).join('')
		case 'list':
			return `[${value.value.map(formulaLiteral).join(', ')}]`
		case 'empty':
			return 'empty'
		case 'image':
			return value.value.label || !value.value.url ?
					`image(${imageName(value.value)})`
				:	`image(${JSON.stringify(shortUrl(value.value.url))})`
		default:
			return formatFormulaValue(value)
	}
}

export function valuesEqual(a: FormulaValue, b: FormulaValue): boolean {
	if (a.type !== b.type) return false
	if (a.type === 'list' && b.type === 'list') {
		return (
			a.value.length === b.value.length &&
			a.value.every((item, index) => valuesEqual(item, b.value[index]))
		)
	}
	if (a.type === 'date' && b.type === 'date') {
		return a.value.start === b.value.start && a.value.end === b.value.end
	}
	if (a.type === 'empty' || b.type === 'empty') return true
	if (a.type === 'richtext' && b.type === 'richtext') {
		return formulaLiteral(a) === formulaLiteral(b)
	}
	if (a.type === 'text' && b.type === 'text') return a.value === b.value
	if (a.type === 'number' && b.type === 'number') return a.value === b.value
	if (a.type === 'boolean' && b.type === 'boolean') return a.value === b.value
	if (a.type === 'image' && b.type === 'image') {
		return (
			a.value.source === b.value.source &&
			(a.value.url ?? '') === (b.value.url ?? '')
		)
	}
	if (a.type === 'blocks' && b.type === 'blocks') {
		return JSON.stringify(a.blocks) === JSON.stringify(b.blocks)
	}
	return false
}

export function textOf(value: FormulaValue): string {
	if (value.type === 'empty') return ''
	if (value.type === 'text') return value.value
	if (value.type === 'richtext') return formatFormulaValue(value)
	return formatFormulaValue(value)
}

export function listOf(value: FormulaValue): FormulaValue[] {
	if (value.type === 'empty') return []
	if (value.type === 'list') return value.value
	return []
}

export function makeText(
	value: string,
	ctx?: FormulaCallContext,
	knownGraphemes?: number,
): FormulaValue {
	const count =
		knownGraphemes ??
		graphemeCount(value, ctx, FORMULA_LIMITS.text + 1)
	if (count > FORMULA_LIMITS.text) {
		throw new FormulaFailure(
			'limit',
			'This text is longer than 100,000 characters.',
		)
	}
	return { type: 'text', value }
}

export function makeNumber(value: number): FormulaValue {
	if (!Number.isFinite(value)) {
		throw new FormulaFailure(
			'runtime',
			"This calculation doesn't produce a real number.",
		)
	}
	return { type: 'number', value }
}

export function makeBoolean(value: boolean): FormulaValue {
	return { type: 'boolean', value: !!value }
}

export function makeDate(
	start: string,
	end: string | null = null,
): FormulaValue {
	if (!Number.isFinite(Date.parse(start))) {
		throw new FormulaFailure('runtime', 'That date is not valid.')
	}
	return { type: 'date', value: { start, end } }
}

export function makeList(
	value: FormulaValue[],
): FormulaValue {
	if (value.length > FORMULA_LIMITS.list) {
		throw new FormulaFailure(
			'limit',
			'This list has more than 10,000 items.',
		)
	}
	return { type: 'list', value }
}

/**
 * Grapheme length, stopping once `cap` is passed.
 * Charges the characters actually scanned.
 */
export function graphemeCount(
	text: string,
	ctx?: FormulaCallContext,
	cap = Infinity,
): number {
	const segmenter = formulaSegmenter()
	if (!segmenter) {
		const units = Array.from(text)
		const scanned = units.slice(0, cap).reduce((sum, unit) => sum + unit.length, 0)
		ctx?.charge(scanned || (text.length === 0 ? 0 : Math.min(text.length, cap)))
		return units.length
	}
	let count = 0
	let scanned = 0
	for (const part of segmenter.segment(text)) {
		count += 1
		scanned += part.segment.length
		if (count >= cap) break
	}
	ctx?.charge(scanned)
	return count
}

let cachedSegmenter: {
	ctor: typeof Intl.Segmenter
	segmenter: Intl.Segmenter
} | null = null

export function formulaSegmenter(): Intl.Segmenter | null {
	if (typeof Intl === 'undefined' || typeof Intl.Segmenter !== 'function') {
		cachedSegmenter = null
		return null
	}
	if (!cachedSegmenter || cachedSegmenter.ctor !== Intl.Segmenter) {
		cachedSegmenter = {
			ctor: Intl.Segmenter,
			segmenter: new Intl.Segmenter(undefined, { granularity: 'grapheme' }),
		}
	}
	return cachedSegmenter.segmenter
}
