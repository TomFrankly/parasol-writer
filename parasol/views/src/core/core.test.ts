import { describe, expect, it } from 'vitest'
import { MemorySource } from '../sources/memory.svelte'
import { FIELDS, sampleRows } from '../sample/features'
import { csvText, parseCSV, parseTSV, readCSVText, toCSV, toTSV } from './clipboard'
import { applyOrder, blankCells, clearCells, copyBlock, exportCSV, fillDown, fillSeries, importCSV, overridesInField, pasteText } from './commands'
import { isOverride } from './model'
import { runQuery, visibleRows } from './query'
import { Selection } from '../selection.svelte'
import { summarize } from './summary'
import { TYPES } from './types'
import { addFilter, freezeThrough, groupBy, hideRows, makeView, moveFieldBefore, setHidden, shownFields, sortBy, syncFields } from './view'

const make = () => new MemorySource(structuredClone(FIELDS), sampleRows())
const field = (s: MemorySource, id: string) => s.fields.find((f) => f.id === id)!

describe('memory source', () => {
	it('fills a formula, and a typed value overrides it', () => {
		const s = make()
		expect(s.cell('f1', 'label')).toEqual({ value: 'Selection · Drag down the row gutter to select rows', origin: 'formula' })
		const typed = s.cell('f6', 'label')
		expect(typed.origin).toBe('typed')
		expect(typed.value).toBe('The caption fix')
		expect(isOverride(typed)).toBe(true)
		expect(typed.formula).toBe('Editing · Delete clears back to the formula')
	})

	it('reverts to the formula and undoes as one step', () => {
		const s = make()
		const over = overridesInField(s, 'label')
		expect(over).toHaveLength(3)
		expect(clearCells(s, over)).toBe(3)
		expect(overridesInField(s, 'label')).toHaveLength(0)
		expect(s.cell('f6', 'label').origin).toBe('formula')
		s.undo()
		expect(overridesInField(s, 'label')).toHaveLength(3)
		s.redo()
		expect(overridesInField(s, 'label')).toHaveLength(0)
	})

	it('keeps an explicit blank over a formula', () => {
		const s = make()
		blankCells(s, [{ row: 'f1', field: 'label' }])
		expect(s.cell('f1', 'label')).toMatchObject({ value: null, origin: 'typed' })
	})

	it('replaces typed values when a formula is set with replace', () => {
		const s = make()
		s.setFormula('label', '{Feature}', 'replace')
		expect(overridesInField(s, 'label')).toHaveLength(0)
		expect(s.cell('f6', 'label').value).toBe('Delete clears back to the formula')
	})

	it('parses typed text by type and makes new choices', () => {
		const s = make()
		s.writeText([
			{ row: 'f1', field: 'effort', text: '1,500' },
			{ row: 'f1', field: 'status', text: 'blocked' },
			{ row: 'f1', field: 'phase', text: 'soon' },
			{ row: 'f1', field: 'added', text: 'Nov 12 2026' },
		])
		expect(s.cell('f1', 'effort').value).toBe(1500)
		expect(field(s, 'status').options!.at(-1)!.label).toBe('blocked')
		expect(s.cell('f1', 'phase').value).toBe(1)
		expect(s.cell('f1', 'added').value).toBe('2026-11-12')
		s.undo()
		expect(field(s, 'status').options!.some((o) => o.label === 'blocked')).toBe(false)
	})

	it('carries values over when a field changes type', () => {
		const s = make()
		s.updateField('effort', { type: 'text' })
		expect(s.cell('f1', 'effort').value).toBe('2')
	})
})

describe('query', () => {
	it('filters, searches, sorts with empty last, and hides rows', () => {
		const s = make()
		const v = makeView(s.fields)
		const rule = addFilter(v, field(s, 'area'))
		rule.value = 'columns'
		expect(runQuery(s, v).rows).toHaveLength(6)
		v.filters = []
		v.search = 'freeze'
		expect(runQuery(s, v).rows).toEqual(['f16'])
		v.search = ''
		sortBy(v, 'spec', 'desc')
		const rows = runQuery(s, v).rows
		expect(rows.slice(0, 3).every((r) => s.cell(r, 'spec').value)).toBe(true)
		hideRows(v, ['f1', 'f2'])
		const r = runQuery(s, v)
		expect(r.hidden).toBe(2)
		expect(r.rows).not.toContain('f1')
	})

	it('groups by a choice in option order, with empty groups and collapse', () => {
		const s = make()
		const v = makeView(s.fields)
		groupBy(v, field(s, 'status'))
		const r = runQuery(s, v)
		expect(r.groups!.map((g) => g.label)).toEqual(['Idea', 'Planned', 'Building', 'Done'])
		expect(r.groups!.find((g) => g.key === 'planned')!.rows).toHaveLength(0)
		v.group!.hideEmpty = true
		expect(runQuery(s, v).groups!.map((g) => g.key)).not.toContain('planned')
		v.group!.collapsed = ['idea']
		const q = runQuery(s, v)
		expect(visibleRows(q).length).toBe(q.rows.length - q.groups!.find((g) => g.key === 'idea')!.rows.length)
	})

	it('leaves out the groups a search empties in a table, and keeps them as board columns', () => {
		const s = make()
		const v = makeView(s.fields)
		groupBy(v, field(s, 'status'))
		v.search = s.cell(s.rows[0], 'feature').value as string
		const shown = runQuery(s, v).groups!
		expect(shown.length).toBeGreaterThan(0)
		expect(shown.every((g) => g.rows.length)).toBe(true)
		v.kind = 'board'
		expect(runQuery(s, v).groups!.map((g) => g.label)).toEqual(['Idea', 'Planned', 'Building', 'Done'])
	})

	it('puts a multi-choice row in each of its groups once in visible rows', () => {
		const s = make()
		const v = makeView(s.fields)
		groupBy(v, field(s, 'lands'))
		const r = runQuery(s, v)
		expect(r.rows.length).toBeGreaterThan(s.rows.length)
		expect(visibleRows(r)).toHaveLength(s.rows.length)
	})

	it('applies the view order to the source', () => {
		const s = make()
		const v = makeView(s.fields)
		sortBy(v, 'feature', 'asc')
		applyOrder(s, runQuery(s, v).rows)
		expect(s.rows).toEqual(runQuery(s, v).rows)
		expect(s.past).toHaveLength(1)
	})
})

describe('view settings', () => {
	it('orders, hides and freezes fields', () => {
		const s = make()
		const v = makeView(s.fields)
		setHidden(v, 'picture', true)
		setHidden(v, 'feature', true)
		expect(shownFields(v, s.fields).map((f) => f.id)).toContain('feature')
		expect(shownFields(v, s.fields).map((f) => f.id)).not.toContain('picture')
		moveFieldBefore(v, 'notes', 'area')
		expect(shownFields(v, s.fields).map((f) => f.id).slice(0, 3)).toEqual(['feature', 'notes', 'area'])
		freezeThrough(v, s.fields, 'notes')
		expect(v.frozen).toBe(2)
		freezeThrough(v, s.fields, 'notes')
		expect(v.frozen).toBe(0)
	})

	it('follows fields added and removed', () => {
		const s = make()
		const v = makeView(s.fields)
		const id = s.addField('text', 'Owner')
		s.removeField('spec')
		syncFields(v, s.fields)
		expect(v.fields.at(-1)!.id).toBe(id)
		expect(v.fields.some((p) => p.id === 'spec')).toBe(false)
	})

	it('adds and toggles sorts', () => {
		const s = make()
		const v = makeView(s.fields)
		sortBy(v, 'area', 'asc')
		sortBy(v, 'effort', 'desc', true)
		expect(v.sorts).toEqual([
			{ field: 'area', dir: 'asc' },
			{ field: 'effort', dir: 'desc' },
		])
		sortBy(v, 'effort', 'desc', true)
		expect(v.sorts).toHaveLength(1)
	})
})

describe('selection', () => {
	const rows = ['a', 'b', 'c', 'd', 'e']
	const cols = ['x', 'y', 'z']
	it('sweeps rows and extends with shift', () => {
		const sel = new Selection(() => rows, () => cols)
		sel.pickRow('b')
		sel.sweepRows('d')
		expect(sel.rows).toEqual(['b', 'c', 'd'])
		sel.pickRow('e', 'toggle')
		expect(sel.rows).toEqual(['b', 'c', 'd', 'e'])
		sel.pickRow('a', 'extend')
		expect(sel.rows).toEqual(['a', 'b', 'c', 'd', 'e'])
	})

	it('picks a range, moves and stretches with the fill handle', () => {
		const sel = new Selection(() => rows, () => cols)
		sel.pick({ row: 'b', field: 'y' })
		sel.move(1, 1, true)
		expect(sel.rect).toEqual({ r0: 1, r1: 2, c0: 1, c1: 2 })
		sel.beginStretch()
		sel.stretchTo('e')
		expect(sel.rect).toEqual({ r0: 1, r1: 4, c0: 1, c1: 2 })
		expect(sel.cells).toHaveLength(8)
		sel.stretchTo('a')
		expect(sel.rect).toEqual({ r0: 0, r1: 2, c0: 1, c1: 2 })
		sel.endStretch()
		sel.move(10, 0)
		expect(sel.rect).toEqual({ r0: 4, r1: 4, c0: 2, c1: 2 })
	})
})

describe('clipboard and block commands', () => {
	it('round-trips tab-separated text with quotes and line breaks', () => {
		const grid = [['a', 'b "c"'], ['line\nbreak', '']]
		expect(parseTSV(toTSV(grid))).toEqual(grid)
	})

	it('pastes a block, fills a selection with one value, and fills down', () => {
		const s = make()
		const order = { rows: s.rows, fields: ['effort', 'phase'] }
		pasteText(s, '5\t6\n7\t8', { rows: ['f1'], fields: ['effort'] }, order)
		expect([s.cell('f1', 'effort').value, s.cell('f1', 'phase').value, s.cell('f2', 'effort').value]).toEqual([5, 6, 7])
		pasteText(s, '9', { rows: ['f1', 'f2', 'f3'], fields: ['effort'] }, order)
		expect(['f1', 'f2', 'f3'].map((r) => s.cell(r, 'effort').value)).toEqual([9, 9, 9])
		fillDown(s, ['f4', 'f5', 'f6'], ['priority'])
		expect(s.cell('f6', 'priority').value).toBe(s.cell('f4', 'priority').value)
		expect(copyBlock(s, ['f1', 'f2'], ['effort', 'area'])).toBe('9\tSelection\n9\tSelection')
	})

	it('fills a dragged range by repeating the rows it began with, down or up', () => {
		const s = make()
		pasteText(s, '1\n2', { rows: ['f1', 'f2'], fields: ['effort'] }, { rows: s.rows, fields: ['effort'] })
		expect(fillSeries(s, ['f1', 'f2'], ['f3', 'f4', 'f5'], ['effort'])).toBe(3)
		expect(['f3', 'f4', 'f5'].map((r) => s.cell(r, 'effort').value)).toEqual([1, 2, 1])
		pasteText(s, '7\n8', { rows: ['f5', 'f6'], fields: ['effort'] }, { rows: s.rows, fields: ['effort'] })
		fillSeries(s, ['f5', 'f6'], ['f2', 'f3', 'f4'], ['effort'], true)
		expect(['f2', 'f3', 'f4'].map((r) => s.cell(r, 'effort').value)).toEqual([8, 7, 8])
	})

	it('skips read-only fields', () => {
		const s = make()
		expect(pasteText(s, 'x', { rows: ['f1'], fields: ['picture'] }, { rows: s.rows, fields: ['picture'] })).toBe(0)
	})
})

describe('types and summaries', () => {
	it('reads checkboxes and summarizes numbers', () => {
		expect(TYPES.checkbox.parse('yes', FIELDS[0]).value).toBe(true)
		const s = make()
		expect(summarize(s, ['f1', 'f2', 'f3'], field(s, 'effort'), 'sum')).toBe('7')
		expect(summarize(s, s.rows, field(s, 'tested'), 'checked')).toBe(String(s.rows.filter((r) => s.cell(r, 'tested').value === true).length))
	})
})

describe('csv', () => {
	it('quotes commas, quotes and line breaks, and reads them back', () => {
		const grid = [['a,b', 'say "hi"'], ['two\nlines', 'tab\there']]
		expect(toCSV(grid)).toBe('"a,b","say ""hi"""\n"two\nlines",tab\there')
		expect(parseCSV('\uFEFF' + toCSV(grid))).toEqual(grid)
	})

	it('exports the rows asked for, without pictures, and imports them back as new rows in one step', () => {
		const s = make()
		const csv = exportCSV(s, ['f1', 'f2'], ['feature', 'picture', 'status', 'lands'])
		expect(csv.split('\n')[0]).toBe('Feature,Status,Lands in')
		expect(csv.split('\n')).toHaveLength(3)
		const n = s.rows.length
		const r = importCSV(s, 'feature,STATUS,Owner\nFrom a file,Idea,Tom\n\nSecond,Brand new,\n')
		expect(r).toEqual({ rows: 2, added: ['Owner'], skipped: [], options: ['Brand new'], blank: [] })
		expect(s.rows).toHaveLength(n + 2)
		const [a, b] = s.rows.slice(-2)
		expect(s.cell(a, 'feature').value).toBe('From a file')
		expect(s.cell(a, 'status').value).toBe('idea')
		const owner = s.fields.find((f) => f.name === 'Owner')!
		expect(s.cell(a, owner.id).value).toBe('Tom')
		// A choice the file names that isn't one yet becomes one.
		expect(field(s, 'status').options!.map((o) => o.label)).toContain('Brand new')
		expect(s.cell(b, owner.id).value).toBeNull()
		s.undo()
		expect(s.rows).toHaveLength(n)
		expect(s.fields.find((f) => f.name === 'Owner')).toBeUndefined()
	})

	describe('safe for spreadsheets', () => {
		const texts = ['=1+1', '+1 555 0100', '-2+3', '@SUM(A1)', '\t=1', '\r=1', '\n=1', '  =1', '\u00a0=1', '\ufeff=1', '＝1', '＋1', '－1', '＠a', '=HYPERLINK("http://a.test","b")', "'=1", "''=1", "'\t", "' =1"]
		const plain = ['a=b', 'a-b', "'tis", "'", '', '1', 'mail@a.test', '"=1"', '— dash', '#+1']

		it('marks text a spreadsheet would run, and nothing else', () => {
			for (const t of texts) expect(csvText(t)).toBe(`'${t}`)
			for (const t of plain) expect(csvText(t)).toBe(t)
			expect(csvText('=1', false)).toBe('=1')
		})
		it.each([true, false])('comes back exactly as it was, safe: %s', (safe) => {
			const all = [...texts, ...plain]
			for (const t of all) expect(readCSVText(csvText(t, safe))).toBe(t)
			// Through the file itself, quoted cells and all.
			expect(parseCSV(toCSV(all.map((t) => [csvText(t, safe), 'x']))).map((l) => readCSVText(l[0]))).toEqual(all)
		})
		it('counts names as text, leaves numbers and dates alone, and imports it all back', () => {
			const fields = [{ id: 'name', name: '=Name', type: 'text' as const, primary: true }, { id: 'n', name: 'N', type: 'number' as const }, { id: 'd', name: 'D', type: 'date' as const }, { id: 'p', name: '-Phone', type: 'phone' as const }]
			const s = new MemorySource(fields, [{ id: 'r', values: { name: "'=1", n: -5, d: '2026-11-12', p: '+1 555 0100' } }])
			const cols = fields.map((f) => f.id)
			expect(exportCSV(s, ['r'], cols)).toBe("'=Name,N,D,'-Phone\n''=1,-5,2026-11-12,'+1 555 0100")
			expect(exportCSV(s, ['r'], cols, { safe: false })).toBe("=Name,N,D,-Phone\n''=1,-5,2026-11-12,+1 555 0100")
			for (const safe of [true, false]) {
				expect(importCSV(s, exportCSV(s, ['r'], cols, { safe }))).toMatchObject({ rows: 1, added: [], blank: [] })
				const row = s.rows.at(-1)!
				for (const id of cols) expect(s.cell(row, id).value).toBe(s.cell('r', id).value)
			}
		})
		it('leaves a copied block as it is', () => {
			const s = new MemorySource([{ id: 'name', name: 'Name', type: 'text', primary: true }], [{ id: 'r', values: { name: '=1' } }])
			expect(copyBlock(s, ['r'], ['name'])).toBe('=1')
		})
	})

	it('removing a choice option clears it from the rows that had it', () => {
		const s = make()
		const status = field(s, 'status')
		s.updateField(status.id, { options: status.options!.filter((o) => o.id !== 'idea') })
		expect(s.rows.some((r) => s.cell(r, 'status').value === 'idea')).toBe(false)
		const lands = field(s, 'lands')
		s.updateField(lands.id, { options: lands.options!.filter((o) => o.id !== 'kit') })
		expect(s.cell('f1', 'lands').value).toEqual(['sheets'])
		s.undo()
		expect(s.cell('f1', 'lands').value).toEqual(['sheets', 'kit'])
	})
})

describe('filter groups', () => {
	it('match together inside the view’s match, and leave with their last rule', async () => {
		const { makeView, addFilter, addFilterGroup, removeFilter, filterRules, runQuery } = await import('./index')
		const fields = [{ id: 'n', name: 'N', type: 'number' as const }]
		const vals: Record<string, number> = { a: 1, b: 5, c: 9 }
		const source = { fields, rows: ['a', 'b', 'c'], cell: (r: string) => ({ value: vals[r] }) } as never
		const v = makeView(fields)
		const r = addFilter(v, fields[0])
		r.op = '>'
		r.value = 2
		const g = addFilterGroup(v, fields[0])
		expect(g.match).toBe('any')
		Object.assign(g.rules[0], { op: '<', value: 6 })
		Object.assign(addFilter(v, fields[0], g), { op: '=', value: 9 })
		// n > 2 and (n < 6 or n = 9)
		expect(runQuery(source, v).rows).toEqual(['b', 'c'])
		expect(filterRules(v)).toHaveLength(3)
		removeFilter(v, g.rules[0].id)
		removeFilter(v, (v.filters[1] as { rules: { id: string }[] }).rules[0].id)
		expect(v.filters).toHaveLength(1)
	})
})

describe('grouping a rule', () => {
	it('wraps a top-level rule in place, and a group of one unwraps back to it', async () => {
		const { makeView, addFilter, groupFilter, ungroupFilter, isFilterGroup } = await import('./index')
		const fields = [{ id: 'n', name: 'N', type: 'number' as const }]
		const v = makeView(fields)
		const a = addFilter(v, fields[0])
		const b = addFilter(v, fields[0])
		groupFilter(v, a.id)
		expect(isFilterGroup(v.filters[0])).toBe(true)
		expect(v.filters[1].id).toBe(b.id)
		const g = v.filters[0] as { id: string; match: string; rules: { id: string }[] }
		expect(g.match).toBe('any')
		expect(g.rules[0].id).toBe(a.id)
		ungroupFilter(v, g.id)
		expect(v.filters.map((x) => x.id)).toEqual([a.id, b.id])
		// A group of two stays a group.
		groupFilter(v, a.id)
		addFilter(v, fields[0], v.filters[0] as never)
		ungroupFilter(v, v.filters[0].id)
		expect(isFilterGroup(v.filters[0])).toBe(true)
	})
})

describe('copying rules from another view', () => {
	it('copies filters, groups and match with new ids, and sorts by value', async () => {
		const { makeView, addFilter, addFilterGroup, copyFilters, copySorts, isFilterGroup } = await import('./index')
		const fields = [{ id: 'n', name: 'N', type: 'number' as const }]
		const from = makeView(fields)
		const a = addFilter(from, fields[0])
		addFilterGroup(from, fields[0])
		from.match = 'any'
		from.sorts = [{ field: 'n', dir: 'desc' }]
		const to = makeView(fields)
		copyFilters(to, from)
		copySorts(to, from)
		expect(to.match).toBe('any')
		expect(to.filters).toHaveLength(2)
		expect(to.filters[0].id).not.toBe(a.id)
		expect(isFilterGroup(to.filters[1])).toBe(true)
		expect(to.sorts).toEqual(from.sorts)
		to.sorts[0].dir = 'asc'
		to.filters.pop()
		expect(from.sorts[0].dir).toBe('desc')
		expect(from.filters).toHaveLength(2)
	})
})

describe('group order', () => {
	const keys = (r: ReturnType<typeof runQuery>) => r.groups!.filter((g) => g.key !== '').map((g) => g.key)
	const setup = () => {
		const s = make()
		const v = makeView(s.fields)
		groupBy(v, field(s, 'area'))
		return { s, v }
	}

	it('orders by number of items, name and a summary, with ties by name', async () => {
		const { s, v } = setup()
		v.group!.order = { by: 'count', dir: 'desc' }
		const r = runQuery(s, v)
		const counts = r.groups!.filter((g) => g.key !== '').map((g) => g.rows.length)
		expect(counts).toEqual([...counts].sort((a, b) => b - a))
		v.group!.order = { by: 'name', dir: 'asc' }
		const names = runQuery(s, v).groups!.filter((g) => g.key !== '').map((g) => g.label)
		expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' })))
		v.group!.order = { by: 'summary', kind: 'sum', field: 'effort', dir: 'desc' }
		const sum = runQuery(s, v).groups!.filter((g) => g.key !== '')
		const totals = sum.map((g) => g.rows.reduce((t, id) => t + (Number(s.cell(id, 'effort').value) || 0), 0))
		expect(totals).toEqual([...totals].sort((a, b) => b - a))
		expect(sum[0].measure).toMatch(/^Sum /)
	})

	it('keeps a manual order, and dragging a group sets one', async () => {
		const { moveGroupBefore } = await import('./view')
		const { s, v } = setup()
		const before = keys(runQuery(s, v))
		moveGroupBefore(v, before, before.at(-1)!, before[0])
		expect(v.group!.order?.by).toBe('manual')
		expect(keys(runQuery(s, v))).toEqual([before.at(-1), ...before.slice(0, -1)])
	})

	it('holds a settled order and re-flattens its rows', async () => {
		const { holdGroupOrder } = await import('./query')
		const { s, v } = setup()
		const r = runQuery(s, v)
		const held = holdGroupOrder(r, [...r.groups!.map((g) => g.key)].reverse())
		expect(held.groups!.map((g) => g.key)).toEqual(r.groups!.map((g) => g.key).reverse())
		expect(held.rows).toEqual(held.groups!.flatMap((g) => g.rows))
	})
})
