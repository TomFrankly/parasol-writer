/**
 * How an example result is drawn in the info card and the function reference.
 * Blocks use the formula preview. Text shows its characters, with marks when it has them.
 * Text and rich text are one type here. The formatting pill covers marks.
 * A link in these docs only opens example.com, the host the examples use.
 */
import type { FormulaTextRun, FormulaValue, FormulaValueType } from '../types'

function marked(run: FormulaTextRun): boolean {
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

function hasMarks(value: FormulaValue): boolean {
	if (value.type === 'richtext') return value.value.some(marked)
	if (value.type === 'list') return value.value.some(hasMarks)
	return false
}

export function formulaExampleKind(
	value: FormulaValue | null | undefined,
): 'blocks' | 'text' | 'plain' {
	if (!value) return 'plain'
	if (value.type === 'blocks') return 'blocks'
	if (value.type === 'text' || value.type === 'richtext' || hasMarks(value)) return 'text'
	return 'plain'
}

/** The name shown for a type. Text and rich text are both "text". */
export function formulaTypeLabel(type: FormulaValueType | FormulaValueType[]): string {
	const names = (Array.isArray(type) ? type : [type]).map((item) =>
		item === 'richtext' ? 'text' : item,
	)
	return [...new Set(names)].join(' or ')
}

/** An address these docs may open. Anything else stays text. */
export function docHref(url: string | undefined): string | null {
	if (!url) return null
	try {
		const parsed = new URL(url)
		if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null
		const host = parsed.hostname.replace(/^www\./, '').toLowerCase()
		if (host !== 'example.com') return null
		return parsed.href
	} catch {
		return null
	}
}
