/**
 * Runs for the formula sheet preview.
 * A list wears one pair of brackets, the way a Notion formula does.
 * A nested list wears its own pair. Capture still joins items with a comma.
 */
import type { FormulaTextRun, FormulaValue } from '../types'

import { textLength, textRuns } from '..'

export function previewTextRuns(value: FormulaValue): FormulaTextRun[] {
	if (value.type !== 'list') return textRuns(value)
	return listRuns(value.value)
}

/** Brackets and the comma between items. Not a text color from the formula. */
const FENCE = 'delimiter'

function fence(text: string): FormulaTextRun {
	return { text, color: FENCE }
}

const ITEM_TYPE: Record<string, string> = {
	text: 'Text',
	number: 'Number',
	boolean: 'Boolean',
	date: 'Date',
	list: 'List',
	empty: 'Empty',
	richtext: 'Rich text',
	blocks: 'Blocks',
}

/** Type label for one list row. Text and rich text count characters. Lists count items. */
export function listItemKind(item: FormulaValue): { type: string; count: number | null } {
	const type = ITEM_TYPE[item.type] || item.type
	if (item.type === 'list') return { type, count: item.value.length }
	if (item.type === 'text' || item.type === 'richtext') return { type, count: textLength(item) }
	return { type, count: null }
}

function listRuns(items: FormulaValue[]): FormulaTextRun[] {
	if (items.length === 0) return [fence('[]')]
	const runs: FormulaTextRun[] = [fence('[ ')]
	items.forEach((item, index) => {
		if (index > 0) runs.push(fence(', '))
		if (item.type === 'list') runs.push(...listRuns(item.value))
		else runs.push(...textRuns(item))
	})
	runs.push(fence(' ]'))
	return runs
}
