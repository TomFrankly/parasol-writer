/**
 * The sample data: the data-view features themselves, as the views' own task list. A feature
 * that's built is Done; keep it so as features land. Each row is a
 * feature with its area, phase, status and a generated picture. "Label" follows a formula, and a
 * few rows type over it, to show (and test) overrides.
 */
import type { Choice, ChoiceGroup, Field, Value } from '../core/model'
import type { Hue } from '@parasolui/tokens/hues'
import type { MemoryRow } from '../sources/memory.svelte'
import { art } from './art'
import { richValue, type RichParas } from '../core/rich'

/** Choices from `[label, hue]` (the id is the label as a slug) or `[label, hue, id]`. */
const opts = (list: [string, Hue, string?][]): Choice[] => list.map(([label, hue, id]) => ({ id: id ?? label.toLowerCase().replace(/\W+/g, '-'), label, hue }))

export const AREAS = opts([
	['Selection', 'blue'],
	['Editing', 'violet'],
	['Columns', 'teal'],
	['Rows', 'amber'],
	['Grouping', 'green'],
	['Views', 'indigo'],
	['Types', 'rose'],
	['Data', 'orange'],
	['Performance', 'slate'],
])
// Status's options in Notion's status groups, which a filter can test as a whole (Field.optionGroups).
const STATUS_IN: Record<string, string> = { idea: 'todo', planned: 'todo', building: 'doing', done: 'complete' }
const STATUS = opts([
	['Idea', 'gray'],
	['Planned', 'sky'],
	['Building', 'amber'],
	['Done', 'green'],
]).map((o) => ({ ...o, group: STATUS_IN[o.id] }))
const STATUS_GROUPS: ChoiceGroup[] = [
	{ id: 'todo', label: 'To-do', hue: 'gray' },
	{ id: 'doing', label: 'In progress', hue: 'amber' },
	{ id: 'complete', label: 'Complete', hue: 'green' },
]
const PRIORITY = opts([
	['P1', 'red'],
	['P2', 'orange'],
	['P3', 'gray'],
])
const LANDS = opts([
	['Sheets', 'pink'],
	// Its own id: the label is the kit's name, which can change.
	['Parasol UI', 'indigo', 'kit'],
	['Sources', 'teal'],
])

export const FIELDS: Field[] = [
	{ id: 'feature', name: 'Feature', type: 'text', primary: true },
	{ id: 'picture', name: 'Picture', type: 'image', readOnly: true, computed: 'Made from the feature’s name', note: 'Made from the feature’s name' },
	{ id: 'area', name: 'Area', type: 'choice', options: AREAS },
	{ id: 'status', name: 'Status', type: 'choice', options: STATUS, optionGroups: STATUS_GROUPS, defaultOption: 'idea' },
	{ id: 'priority', name: 'Priority', type: 'choice', options: PRIORITY },
	{ id: 'phase', name: 'Phase', type: 'number' },
	{ id: 'effort', name: 'Effort', type: 'number', unit: 'h' },
	{ id: 'lands', name: 'Lands in', type: 'multi', options: LANDS },
	{ id: 'label', name: 'Label', type: 'text', formula: '{Area} · {Feature}' },
	{ id: 'tested', name: 'Tested', type: 'checkbox' },
	{ id: 'added', name: 'Added', type: 'date' },
	{ id: 'spec', name: 'Spec', type: 'url' },
	{ id: 'parts', name: 'Parts', type: 'ref', many: true, note: 'The parts of the kit it touches' },
	{ id: 'notes', name: 'Notes', type: 'text' },
]

type Row = [feature: string, area: string, status: string, priority: string, phase: number, effort: number, lands: string[], notes: string]

const ROWS: Row[] = [
	['Drag down the row gutter to select rows', 'selection', 'done', 'p1', 1, 2, ['sheets', 'kit'], 'Shift-click for a range, ⌘-click to add one.'],
	['Click a value to edit it', 'selection', 'done', 'p1', 1, 2, ['sheets', 'kit'], 'One click opens its editor, as in Notion. A value that can’t be edited is selected instead: an outline that the arrow keys move.'],
	['Fill handle stretches the selection', 'selection', 'done', 'p1', 1, 3, ['sheets', 'kit'], 'Bottom-right handle: a drag fills the rows it adds from the ones it began with; ⌥ on release only selects.'],
	['Shift-arrows stretch a range', 'selection', 'done', 'p2', 1, 1, ['kit'], ''],
	['Select all with ⌘A', 'selection', 'done', 'p3', 1, 1, ['kit'], ''],
	['Delete clears back to the formula', 'editing', 'done', 'p1', 1, 1, ['sheets', 'kit'], 'The fix for typed captions hiding a formula.'],
	['Ask before a formula meets typed values', 'editing', 'done', 'p1', 1, 2, ['sheets'], 'Keep them, or use the formula everywhere.'],
	['Leave a value blank on purpose', 'editing', 'done', 'p2', 1, 1, ['sheets'], 'A blank a formula doesn’t fill.'],
	['Select mode and edit mode', 'editing', 'done', 'p1', 1, 3, ['kit'], 'Enter or typing edits, Esc steps back out.'],
	['Copy, cut and paste blocks', 'editing', 'done', 'p1', 1, 2, ['sheets', 'kit'], 'Tab-separated, like a spreadsheet.'],
	['Fill down with ⌘D', 'editing', 'done', 'p2', 1, 1, ['kit'], ''],
	['Type into many values at once', 'editing', 'done', 'p2', 1, 2, ['sheets', 'kit'], ''],
	['Undo a bulk change as one step', 'editing', 'done', 'p1', 1, 1, ['sheets', 'kit'], ''],
	['Resize columns', 'columns', 'done', 'p2', 2, 1, ['kit'], 'Double-click the edge to reset.'],
	['Drag columns to reorder them', 'columns', 'done', 'p2', 2, 2, ['kit'], ''],
	['Freeze columns for sideways scrolling', 'columns', 'done', 'p1', 2, 2, ['sheets', 'kit'], 'Freeze up to any column from its menu.'],
	['Show and hide properties', 'columns', 'done', 'p1', 2, 1, ['sheets', 'kit', 'sources'], 'One list for every view, dragged to order.'],
	['Wrap long text per column', 'columns', 'done', 'p3', 2, 1, ['kit'], ''],
	['Summary row under each column', 'columns', 'done', 'p2', 3, 2, ['kit'], 'Count, filled, sum, average, earliest…'],
	['Sort the view', 'rows', 'done', 'p1', 3, 2, ['sheets', 'kit', 'sources'], 'Several sorts, in order.'],
	['Sort the grid by this', 'rows', 'idea', 'p1', 3, 1, ['sheets'], 'The view’s order becomes the cells’ order.'],
	['Filter rows', 'rows', 'done', 'p1', 3, 3, ['sheets', 'kit', 'sources'], 'All or any of the rules.'],
	['Search the view', 'rows', 'done', 'p2', 3, 1, ['kit', 'sources'], ''],
	['Hide rows by hand', 'rows', 'done', 'p2', 3, 1, ['sheets', 'kit'], 'Hidden cells stay hidden whatever the filters say.'],
	['Drag rows to reorder them', 'rows', 'done', 'p2', 3, 2, ['sheets', 'kit'], 'Only while the view isn’t sorted.'],
	['Group by a property', 'grouping', 'done', 'p1', 3, 3, ['sheets', 'kit'], 'Choice, date (by month), checkbox, number, text.'],
	['Collapse a group', 'grouping', 'done', 'p2', 3, 1, ['kit'], ''],
	['Hide empty groups', 'grouping', 'done', 'p3', 3, 1, ['kit'], ''],
	['Table and gallery share one core', 'views', 'done', 'p1', 0, 5, ['sheets', 'kit', 'sources'], 'Data source, view settings, query, selection.'],
	['Gallery cards show chosen properties', 'views', 'done', 'p1', 4, 2, ['sheets', 'sources'], 'Card size, cover, fit.'],
	['Save views with the document', 'views', 'idea', 'p2', 2, 2, ['sheets'], 'Sheets: in the sheet file.'],
	['Board view', 'views', 'done', 'p3', 6, 5, ['kit'], 'Groups as columns.'],
	['Choice options editable in place', 'types', 'done', 'p2', 5, 2, ['sheets', 'kit'], 'Rename, color, reorder.'],
	['Checkbox, link and multi-choice types', 'types', 'done', 'p2', 5, 2, ['kit'], ''],
	['CSV import and export', 'data', 'done', 'p3', 5, 3, ['sheets', 'kit'], 'Match columns to properties by header.'],
	['Sheet cells as a data source', 'data', 'idea', 'p1', 0, 3, ['sheets'], 'Built on the Fields class.'],
	['Source results as a data source', 'data', 'idea', 'p2', 4, 2, ['sources'], 'Read-only.'],
	['Only draw the rows on screen', 'performance', 'idea', 'p2', 5, 3, ['kit'], 'For grids with hundreds of cells.'],
	['One tab stop for the whole table', 'performance', 'done', 'p2', 1, 2, ['kit'], 'Arrow keys inside, ARIA grid.'],
	['A bar for the rows you tick', 'rows', 'done', 'p1', 6, 3, ['kit'], 'In a table: under the toolbar, it sets a property in every ticked row, deletes them, or opens their menu.'],
	['Drag a box from empty space', 'rows', 'done', 'p1', 6, 2, ['kit'], 'In every layout: what the box touches is picked; ⇧ or ⌘ adds to it.'],
	['Right-click acts on every picked row', 'rows', 'done', 'p1', 6, 1, ['kit'], 'Edit property, Duplicate, Hide and Delete take them all, each as one undo step.'],
	['Opening a row isn’t picking it', 'views', 'done', 'p2', 6, 1, ['kit'], 'A click opens a card or list row as its page, as mail opens a message; the checkbox only picks it.'],
]

/** A few labels typed over the formula. */
const TYPED_LABELS: Record<number, string> = { 5: 'The caption fix', 15: 'Freeze panes', 28: 'Core architecture' }
const SPECS: Record<number, string> = { 2: 'https://example.com/specs/fill-handle', 15: 'https://example.com/specs/freeze', 28: 'https://example.com/specs/core' }

/**
 * The things the sample's Parts field points at, by global id, as an app's registry would hold
 * them. `part:old-grid` is left out on purpose: a ref to something that's gone.
 */
export const SAMPLE_PARTS: Record<string, { name: string; kind: string }> = {
	'part:table': { name: 'Table', kind: 'part' },
	'part:board': { name: 'Board', kind: 'part' },
	'part:list': { name: 'List', kind: 'part' },
	'part:gallery': { name: 'Gallery', kind: 'part' },
	'part:selection': { name: 'Selection', kind: 'part' },
	'part:source': { name: 'Data source', kind: 'part' },
	'part:toolbar': { name: 'Toolbar', kind: 'part' },
	'system:undo': { name: 'Undo', kind: 'system' },
}
const PARTS_BY_AREA: Record<string, string[]> = {
	selection: ['part:selection', 'part:table'],
	editing: ['part:table', 'system:undo'],
	columns: ['part:table'],
	rows: ['part:table', 'part:list'],
	grouping: ['part:board', 'part:toolbar'],
	views: ['part:board', 'part:gallery', 'part:list'],
	types: ['part:source'],
	data: ['part:source'],
	performance: ['part:table'],
}

/** Notes with marks (rich text): the same text as the row's, with some of it bold, italic or a link. */
const RICH_NOTES: Record<number, RichParas> = {
	5: [[{ text: 'The fix for ' }, { text: 'typed', bold: true }, { text: ' captions hiding a ' }, { text: 'formula', italic: true }, { text: '.' }]],
	8: [[{ text: 'Enter', bold: true }, { text: ' or typing edits, ' }, { text: 'Esc', bold: true }, { text: ' steps back out.' }]],
	9: [[{ text: 'Tab-separated, like a ' }, { text: 'spreadsheet', underline: true, link: 'https://en.wikipedia.org/wiki/Spreadsheet' }, { text: '.' }]],
}

function day(i: number) {
	const d = new Date(Date.UTC(2026, 9, 20 + i * 1.3))
	return d.toISOString().slice(0, 10)
}

export function sampleRows(): MemoryRow[] {
	return ROWS.map(([feature, area, status, priority, phase, effort, lands, notes], i) => {
		const values: Record<string, Value> = {
			feature,
			picture: art(feature),
			area,
			status,
			priority,
			phase,
			effort,
			lands,
			tested: status === 'done' || (status === 'building' && i % 2 === 0),
			added: day(i),
		}
		if (notes) values.notes = RICH_NOTES[i] ? richValue(RICH_NOTES[i]) : notes
		if (TYPED_LABELS[i]) values.label = TYPED_LABELS[i]
		if (SPECS[i]) values.spec = SPECS[i]
		if (PARTS_BY_AREA[area]) values.parts = i === 3 ? [...PARTS_BY_AREA[area], 'part:old-grid'] : PARTS_BY_AREA[area]
		return { id: `f${i + 1}`, values }
	})
}

/**
 * Pages for some of the sample's rows (the page editor's JSON), of different lengths, some with a
 * picture of their own shape: for a card that previews the page (Card preview → Page content, or
 * First image in page) and a masonry gallery. Every row's notes become a page's first paragraph.
 */
export function sampleBodies(): Record<string, unknown> {
	const p = (text: string) => ({ type: 'paragraph', content: [{ type: 'text', text }] })
	const h = (level: number, text: string) => ({ type: 'heading', attrs: { level }, content: [{ type: 'text', text }] })
	const li = (text: string, kind = 'bullet', checked = false) => ({ type: 'flat_list_item', attrs: { kind, depth: 0, checked }, content: [{ type: 'text', text }] })
	const img = (seed: string, w: number, hh: number) => ({ type: 'image', attrs: { src: art(seed, w, hh), alt: '' } })
	const extra: Record<number, object[]> = {
		0: [h(2, 'Why'), p('A value is the smallest thing you can pick, so it is what a click picks.'), li('Click picks one value', 'todo', true), li('⇧-click extends', 'todo', true), li('Drag paints a range', 'todo')],
		1: [img('copy-paste', 320, 420), p('Copy fills the clipboard with tab-separated text and HTML.')],
		2: [h(2, 'Steps'), li('Grab the corner', 'ordered'), li('Drag down or across', 'ordered'), li('Let go to fill', 'ordered'), p('Numbers continue a series; text repeats.')],
		4: [img('caption', 320, 200)],
		6: [p('Short.')],
		8: [h(2, 'Keys'), p('Enter edits, Esc steps out.'), p('Typing replaces the value; F2 edits it in place.'), p('Tab moves to the next value and keeps editing.'), h(3, 'On a phone'), p('A tap selects, a second tap edits.')],
		10: [img('columns', 320, 520), p('Columns resize from their right edge.')],
		13: [p('Sorting turns this off, so a dragged row lands where you see it.'), img('reorder', 320, 240)],
		16: [h(2, 'Shared core'), p('One query runs every layout: filters, sorts, groups.'), li('Data source'), li('View settings'), li('Query'), li('Selection')],
		17: [img('gallery-cards', 320, 160), h(3, 'Card options'), p('Size, preview, fit, masonry.')],
		19: [img('board', 320, 380)],
	}
	const out: Record<string, unknown> = {}
	ROWS.forEach(([, , , , , , , notes], i) => {
		const blocks = [...(notes ? [p(notes)] : []), ...(extra[i] ?? [])]
		if (blocks.length) out[`f${i + 1}`] = { type: 'doc', content: blocks }
	})
	return out
}
