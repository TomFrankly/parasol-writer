/**
 * Grapheme helpers. Chrome and Firefox 125+ have Intl.Segmenter.
 * Older Firefox counts code points instead.
 */
import type { FormulaCallContext, FormulaTextRun, FormulaValue } from './types'

import {
	graphemeOffset,
	mapMarkedGraphemes,
	markedGraphemeSlice,
	markedSubstring,
	sliceRuns,
} from './marked'
import {
	FORMULA_LIMITS,
	formulaSegmenter,
	graphemeCount,
	makeList,
	makeRichText,
	textOf,
	textRuns,
} from './values'

export function graphemes(text: string, ctx?: FormulaCallContext): string[] {
	const segmenter = formulaSegmenter()
	if (!segmenter) {
		const units = Array.from(text)
		ctx?.charge(text.length)
		return units
	}
	const parts: string[] = []
	let scanned = 0
	for (const part of segmenter.segment(text)) {
		parts.push(part.segment)
		scanned += part.segment.length
	}
	ctx?.charge(scanned)
	return parts
}

export function textLength(value: FormulaValue, ctx?: FormulaCallContext): number {
	if (value.type === 'list') return value.value.length
	return graphemeCount(textOf(value), ctx)
}

export function sliceText(
	value: FormulaValue,
	start: number,
	end: number | undefined,
	ctx?: FormulaCallContext,
): FormulaValue {
	if (value.type === 'list') {
		return makeList(value.value.slice(start, end))
	}
	const parts = graphemes(textOf(value), ctx)
	return markedGraphemeSlice(value, parts, start, end, ctx)
}

export function substringText(
	value: FormulaValue,
	start: number,
	end: number | undefined,
	ctx?: FormulaCallContext,
): FormulaValue {
	const parts = graphemes(textOf(value), ctx)
	return markedSubstring(value, parts, start, end, ctx)
}

export function padText(
	value: FormulaValue,
	length: number,
	pad: FormulaValue | undefined,
	atStart: boolean,
	ctx: FormulaCallContext,
): FormulaValue {
	if (length > FORMULA_LIMITS.text) {
		ctx.fail('Padding is limited to 100,000 characters.')
	}
	const sourceRuns = textRuns(value)
	const source = sourceRuns.map((run) => run.text).join('')
	const glyphs = graphemes(source, ctx)
	const padValue: FormulaValue = pad ?? { type: 'text', value: ' ' }
	const padRuns = textRuns(padValue)
	const padGlyphs = graphemes(padRuns.map((run) => run.text).join(''), ctx)
	if (!padGlyphs.length || glyphs.length >= length) {
		return makeRichText(sourceRuns, ctx)
	}
	const need = length - glyphs.length
	if (need > FORMULA_LIMITS.text) {
		ctx.fail('Padding is limited to 100,000 characters.')
	}
	const fill: FormulaTextRun[] = []
	for (let i = 0; i < need; i++) {
		const glyphIndex = i % padGlyphs.length
		const local = graphemeOffset(padGlyphs, glyphIndex)
		const glyph = padGlyphs[glyphIndex]
		fill.push(...sliceRuns(padRuns, local, local + glyph.length))
	}
	const next = atStart ? [...fill, ...sourceRuns] : [...sourceRuns, ...fill]
	return makeRichText(next, ctx)
}

export function repeatText(
	value: FormulaValue,
	count: number,
	ctx: FormulaCallContext,
): FormulaValue {
	if (count < 0 || !Number.isInteger(count)) {
		ctx.fail('repeat() needs a whole number of 0 or more.')
	}
	const runs = textRuns(value)
	const glyphs = graphemes(runs.map((run) => run.text).join(''), ctx)
	if (glyphs.length > 0 && count > Math.floor(FORMULA_LIMITS.text / glyphs.length)) {
		ctx.fail('The repeated text would be longer than 100,000 characters.')
	}
	const repeated: FormulaTextRun[] = []
	for (let i = 0; i < count; i++) {
		for (const run of runs) repeated.push({ ...run })
	}
	return makeRichText(repeated, ctx)
}

export function capitalizeText(
	value: FormulaValue,
	ctx?: FormulaCallContext,
): FormulaValue {
	const glyphs = graphemes(textOf(value), ctx)
	return mapMarkedGraphemes(
		value,
		glyphs,
		(glyph, index) => (index === 0 ? glyph.toUpperCase() : glyph),
		ctx,
	)
}
