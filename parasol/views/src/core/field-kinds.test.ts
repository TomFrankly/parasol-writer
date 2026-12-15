// Field kinds (./kinds): an app's own kinds of property, each stored as one of Parasol UI's types. A
// field names its kind and the source's registry says what the kind does its own way. One case per
// part a kind can set, then two sources that differ, then a source with no registry, which reads
// every field as its stored type.
import { describe, expect, it } from 'vitest'
import { MemorySource } from '../sources/memory.svelte'
import { addChoices } from '../parts/field-ui'
import { copyBlock, exportCSV, FieldKinds, formatValue, makeView, newRule, pasteText, ruleApplies, runQuery, scopeFixes, summariesFor, summarize, summaryValue, TYPES, typeOf, type Field, type FieldKindSpec, type SummaryKind, type ViewConfig } from '.'

const opt = (id: string, label: string) => ({ id, label, hue: 'gray' as const })
const DONE = new Set(['done', 'dropped'])
/** A status, stored as a choice: its own tests, order, groups (open and closed) and text. */
const status: FieldKindSpec = {
	id: 'status',
	type: 'choice',
	label: 'Status',
	icon: 'lucide:loader-circle',
	addable: true,
	field: { options: [opt('todo', 'To do'), opt('done', 'Done')] },
	def: {
		format: (v, f) => (typeof v === 'string' && v ? `[${TYPES.choice.format(v, f)}]` : ''),
		parse: (t, f) => TYPES.choice.parse(t.replace(/^\[|\]$/g, ''), f),
		// Closed work sorts first, then the options' own order.
		compare: (a, b, f) => Number(DONE.has(String(b))) - Number(DONE.has(String(a))) || TYPES.choice.compare(a, b, f),
		ops: [{ id: 'open', label: 'is open', test: (v) => !DONE.has(String(v)) }, ...TYPES.choice.ops],
		groups: (v) => (typeof v === 'string' && v ? [DONE.has(v) ? { key: 'closed', label: 'Closed' } : { key: 'open', label: 'Open' }] : []),
		groupOrder: () => ['open', 'waiting', 'closed'],
		groupOf: (key) => ({ key, label: key === 'open' ? 'Open' : key === 'waiting' ? 'Waiting' : 'Closed' }),
		intoGroup: (_v, _from, to) => (to === 'closed' ? 'done' : 'todo'),
	},
}
/** A rating, stored as a number: stars as text, no Sum, a summary of its own. */
const best: SummaryKind = { id: 'best', label: 'Best', suits: () => true, run: (v) => '★'.repeat(Math.max(0, ...v.map(Number).filter(Number.isFinite))), value: (v) => Math.max(0, ...v.map(Number).filter(Number.isFinite)) }
const rating: FieldKindSpec = {
	id: 'rating',
	type: 'number',
	label: 'Rating',
	def: {
		format: (v) => (typeof v === 'number' ? '★'.repeat(v) : ''),
		parse: (t) => ({ value: /^★+$/.test(t.trim()) ? t.trim().length : TYPES.number.parse(t, { id: '', name: '', type: 'number' }).value }),
		numeric: false,
		align: undefined,
	},
	summaries: (usual) => [...usual.filter((k) => k.id === 'count'), best],
}
const KINDS = () => new FieldKinds([status, rating])

const FIELDS: Field[] = [
	{ id: 'name', name: 'Name', type: 'text', primary: true },
	{ id: 'state', name: 'State', type: 'choice', kind: 'status', options: [opt('todo', 'To do'), opt('doing', 'Doing'), opt('done', 'Done'), opt('dropped', 'Dropped')] },
	{ id: 'stars', name: 'Stars', type: 'number', kind: 'rating' },
	{ id: 'plain', name: 'Plain', type: 'choice', options: [opt('todo', 'To do'), opt('done', 'Done')] },
]
const ROWS = [
	{ id: 'a', values: { name: 'Alpha', state: 'todo', stars: 2, plain: 'todo' } },
	{ id: 'b', values: { name: 'Beta', state: 'done', stars: 5, plain: 'done' } },
	{ id: 'c', values: { name: 'Gamma', state: 'doing', stars: 3 } },
	{ id: 'd', values: { name: 'Delta', state: 'dropped', stars: 1 } },
]
const src = (kinds?: FieldKinds) => new MemorySource(structuredClone(FIELDS), structuredClone(ROWS), { kinds })
const view = (more: Partial<ViewConfig> = {}): ViewConfig => ({ ...makeView(FIELDS), ...more })
const STATE = FIELDS[1]
const STARS = FIELDS[2]

describe('the registry', () => {
	it('gives a field its stored type\'s definition with the kind\'s parts over it, the same object each time', () => {
		const kinds = KINDS()
		const def = typeOf(STATE, kinds)
		expect(def).toBe(typeOf(STATE, kinds))
		expect(def.label).toBe('Status')
		expect(def.ops.map((o) => o.id)).toEqual(['open', 'is', 'is-not', 'empty', 'filled'])
		// What the kind leaves alone is the stored type's.
		expect(def.freeText).toBe(TYPES.choice.freeText)
		expect(typeOf(STARS, kinds).compare).toBe(TYPES.number.compare)
		expect(TYPES.choice.ops.map((o) => o.id)).toEqual(['is', 'is-not', 'empty', 'filled'])
	})

	it('reads a field with no kind, or a kind it doesn\'t know, as its stored type', () => {
		const kinds = KINDS()
		expect(typeOf(FIELDS[3], kinds)).toBe(TYPES.choice)
		expect(typeOf({ ...STATE, kind: 'nope' }, kinds)).toBe(TYPES.choice)
		expect(typeOf(STATE)).toBe(TYPES.choice)
		expect(typeOf(STATE, new FieldKinds())).toBe(TYPES.choice)
	})

	it('lists its kinds in the order added; a kind added again replaces the first', () => {
		const kinds = KINDS().add({ ...rating, label: 'Score' })
		expect(kinds.all().map((k) => k.label)).toEqual(['Status', 'Score'])
		expect(typeOf(STARS, kinds).label).toBe('Score')
		expect(kinds.of(STATE)?.id).toBe('status')
		expect(kinds.of({})).toBeUndefined()
	})
})

describe('what a kind sets', () => {
	it('format: a value as text, for copy, CSV and search', () => {
		const s = src(KINDS())
		expect(formatValue('done', STATE, s.kinds)).toBe('[Done]')
		expect(copyBlock(s, ['a', 'b'], ['state', 'stars', 'plain'])).toBe('[To do]\t★★\tTo do\n[Done]\t★★★★★\tDone')
		expect(exportCSV(s, ['b'], ['name', 'state', 'stars'])).toContain('Beta,[Done],★★★★★')
		expect(runQuery(s, view({ search: '[doing]' })).rows).toEqual(['c'])
		expect(runQuery(s, view({ search: '★★★★' })).rows).toEqual(['b'])
	})

	it('parse: typed and pasted text as a value', () => {
		const s = src(KINDS())
		s.writeText([{ row: 'a', field: 'stars', text: '★★★★' }, { row: 'a', field: 'state', text: '[Dropped]' }])
		expect(s.cell('a', 'stars').value).toBe(4)
		expect(s.cell('a', 'state').value).toBe('dropped')
		pasteText(s, '★\t[Doing]', { rows: ['b'], fields: ['stars', 'state'] }, { rows: s.rows, fields: ['stars', 'state'] })
		expect(s.cell('b', 'stars').value).toBe(1)
		expect(s.cell('b', 'state').value).toBe('doing')
	})

	it('compare: sorting', () => {
		expect(runQuery(src(KINDS()), view({ sorts: [{ field: 'state', dir: 'asc' }] })).rows).toEqual(['b', 'd', 'a', 'c'])
	})

	it('ops: the tests a rule offers and runs, a new rule\'s first test, a scope\'s fixed value', () => {
		const s = src(KINDS())
		expect(runQuery(s, view({ filters: [{ id: 'r', field: 'state', op: 'open' }] })).rows).toEqual(['a', 'c'])
		// The kind's first test takes no value, so a new rule filters at once; the stored type's waits for one.
		const fresh = newRule(STATE, s.kinds)
		expect(fresh).toMatchObject({ op: 'open' })
		expect(ruleApplies(fresh, FIELDS, s.kinds)).toBe(true)
		expect(ruleApplies(newRule(STATE), FIELDS)).toBe(false)
		// The stored type's tests are still there when the kind spread them in.
		expect(runQuery(s, view({ filters: [{ id: 'r', field: 'state', op: 'is', value: 'done' }] })).rows).toEqual(['b'])
		expect(scopeFixes(view({ scope: [{ id: 's', field: 'state', op: 'is', value: 'doing' }] }), FIELDS, s.kinds)).toEqual([{ field: 'state', value: 'doing' }])
	})

	it('groups: its own groups in its own order, the empty ones named by groupOf', () => {
		const r = runQuery(src(KINDS()), view({ kind: 'board', group: { field: 'state', collapsed: [] } }))
		expect(r.groups!.map((g) => `${g.key} ${g.label} ${g.rows.join('')}`)).toEqual(['open Open ac', 'waiting Waiting ', 'closed Closed bd'])
	})

	it('numeric and summaries: what a column offers and works out', () => {
		const s = src(KINDS())
		expect(summariesFor(STARS, s.kinds).map((k) => k.id)).toEqual(['count', 'best'])
		expect(summarize(s, s.rows, STARS, 'best')).toBe('★★★★★')
		expect(summaryValue(s, s.rows, STARS, 'best')).toBe(5)
		// Sum isn't offered for the kind, so it works out nothing; the stored type would add them up.
		expect(summarize(s, s.rows, STARS, 'sum')).toBe('')
		expect(summarize(src(), ['a', 'b'], STARS, 'sum')).toBe('7')
		// A board's columns ordered by the kind's summary, with it beside each heading.
		const r = runQuery(s, view({ kind: 'board', group: { field: 'state', collapsed: [], hideEmpty: true, order: { by: 'summary', field: 'stars', kind: 'best', dir: 'desc' } } }))
		expect(r.groups!.map((g) => `${g.key}: ${g.measure}`)).toEqual(['closed: Best ★★★★★', 'open: Best ★★★'])
	})
})

describe('adding a field of a kind', () => {
	it('the memory source takes what the field starts with and names it for its kind', () => {
		const s = src(KINDS())
		const id = s.addField('choice', undefined, undefined, { kind: 'status', options: [opt('todo', 'To do')] })
		expect(s.fields.at(-1)).toEqual({ id, name: 'Status', type: 'choice', kind: 'status', options: [opt('todo', 'To do')] })
		s.undo()
		expect(s.fields.map((f) => f.id)).toEqual(['name', 'state', 'stars', 'plain'])
		// Without `init` it is what it always was.
		const plain = s.addField('choice')
		expect(s.fields.at(-1)).toEqual({ id: plain, name: 'Choice', type: 'choice', options: [] })
	})

	it('a change of kind reads the values again as the new kind when the two write them differently', () => {
		const s = src(KINDS())
		// Number → rating: 2 reads as "2", which the rating takes. Rating → number: "★★" isn't a number, so the value goes.
		s.updateField('stars', { kind: undefined })
		expect(s.cell('a', 'stars').value).toBeNull()
		s.undo()
		expect(s.cell('a', 'stars').value).toBe(2)
		// Two kinds that write values the same way leave them as they are.
		s.kinds!.add({ id: 'score', type: 'number', label: 'Score', def: { format: rating.def!.format, parse: rating.def!.parse } })
		s.updateField('stars', { kind: 'score' })
		expect(s.rows.map((r) => s.cell(r, 'stars').value)).toEqual([2, 5, 3, 1])
	})

	it('the add menus list Parasol UI\'s types, then the addable kinds; `addTypes` names the types to list', () => {
		expect(addChoices().map((c) => c.key)).toEqual(['text', 'number', 'date', 'choice', 'multi', 'checkbox', 'url', 'email', 'phone'])
		expect(addChoices(new FieldKinds()).map((c) => c.key)).toEqual(['text', 'number', 'date', 'choice', 'multi', 'checkbox', 'url', 'email', 'phone'])
		const list = addChoices(KINDS())
		// The rating isn't addable, so it isn't listed.
		expect(list.map((c) => c.key)).toEqual(['text', 'number', 'date', 'choice', 'multi', 'checkbox', 'url', 'email', 'phone', 'kind:status'])
		expect(list.at(-1)).toMatchObject({ label: 'Status', icon: 'lucide:loader-circle', type: 'choice' })
		expect(addChoices(new FieldKinds([status], { addTypes: ['text', 'date'] })).map((c) => c.label)).toEqual(['Text', 'Date', 'Status'])
		expect(addChoices(new FieldKinds([status], { addTypes: [] })).map((c) => c.label)).toEqual(['Status'])
	})
})

describe('two sources on one page', () => {
	it('each reads its fields through its own registry', () => {
		const loud = new FieldKinds([{ id: 'status', type: 'choice', label: 'Stage', def: { format: (v) => String(v ?? '').toUpperCase() } }])
		const one = src(KINDS())
		const two = src(loud)
		const none = src()
		expect([one, two, none].map((s) => formatValue(s.cell('b', 'state').value, STATE, s.kinds))).toEqual(['[Done]', 'DONE', 'Done'])
		expect([one, two, none].map((s) => typeOf(STATE, s.kinds).label)).toEqual(['Status', 'Stage', 'Choice'])
		const sorted = view({ sorts: [{ field: 'state', dir: 'asc' }] })
		expect(runQuery(one, sorted).rows).toEqual(['b', 'd', 'a', 'c'])
		expect(runQuery(two, sorted).rows).toEqual(['a', 'c', 'b', 'd'])
		expect(runQuery(none, sorted).rows).toEqual(['a', 'c', 'b', 'd'])
	})
})

describe('with no registry, or an empty one', () => {
	const bare = FIELDS.map(({ kind: _kind, ...f }) => f)
	const VIEWS: Partial<ViewConfig>[] = [
		{},
		{ sorts: [{ field: 'state', dir: 'desc' }, { field: 'stars', dir: 'asc' }] },
		{ filters: [{ id: 'r', field: 'state', op: 'is', value: 'done' }] },
		{ filters: [{ id: 'r', field: 'stars', op: '>', value: 2 }] },
		{ search: 'do' },
		{ kind: 'board', group: { field: 'state', collapsed: [] } },
		{ kind: 'table', group: { field: 'stars', collapsed: [], order: { by: 'summary', field: 'stars', kind: 'sum', dir: 'desc' } } },
	]

	it('a field that names a kind is its stored type: the same rows, groups, text and summaries as a field with none', () => {
		const plain = new MemorySource(structuredClone(bare), structuredClone(ROWS))
		for (const s of [src(), src(new FieldKinds())]) {
			for (const more of VIEWS) expect(runQuery(s, view(more)), JSON.stringify(more)).toEqual(runQuery(plain, view(more)))
			expect(copyBlock(s, s.rows, ['name', 'state', 'stars', 'plain'])).toBe(copyBlock(plain, plain.rows, ['name', 'state', 'stars', 'plain']))
			for (const f of FIELDS) expect(summariesFor(f, s.kinds).map((k) => k.id)).toEqual(summariesFor(bare.find((b) => b.id === f.id)!).map((k) => k.id))
			expect(summarize(s, s.rows, STARS, 'sum')).toBe('11')
			expect(summaryValue(s, s.rows, STARS, 'avg')).toBe(2.75)
		}
	})

	it('every type\'s definition is the one object it always was', () => {
		for (const f of bare) expect(typeOf(f)).toBe(TYPES[f.type])
		for (const f of FIELDS) expect(typeOf(f, new FieldKinds())).toBe(TYPES[f.type])
	})
})
