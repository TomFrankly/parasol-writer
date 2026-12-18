import { afterEach, describe, expect, it } from 'vitest'
import { formulaReferences, formulaSet, formulaValueOf, storedValue, type FormulaProperty } from './compute'
import { inferFormulaType } from './infer'
import { builtinFormulaRegistry } from './registry'
import { runFormula, setDefaultRegexEngine } from './core'
import { re2Regex } from './re2'
import type { FormulaRegexEngine } from './types'

const props: FormulaProperty[] = [
	{ id: 'hp', name: 'HP', type: 'number' },
	{ id: 'def', name: 'Defense', type: 'number' },
	{ id: 'name', name: 'Name', type: 'text' },
	{ id: 'bulk', name: 'Bulk', type: 'number', formula: '{{ref:hp}} * {{ref:def}}' },
	{ id: 'label', name: 'Label', type: 'text', formula: '{{ref:name}} + " (" + {{ref:bulk}} + ")"' },
	{ id: 'big', name: 'Big', type: 'checkbox', formula: '{{ref:bulk}} > 1000' },
]

describe('formulaSet', () => {
	it('orders formulas after the formulas they read', () => {
		const set = formulaSet(props)
		expect(set.order.indexOf('bulk')).toBeLessThan(set.order.indexOf('label'))
		expect(set.order.indexOf('bulk')).toBeLessThan(set.order.indexOf('big'))
		expect(set.loops.size).toBe(0)
	})

	it('computes a row, formulas reading formulas', () => {
		const out = formulaSet(props).computeRow({ hp: 45, def: 49, name: 'Water Lilies' })
		expect(out.bulk).toEqual({ value: { type: 'number', value: 2205 } })
		expect(out.label.value).toEqual({ type: 'text', value: 'Water Lilies (2205)' })
		expect(out.big.value).toEqual({ type: 'boolean', value: true })
	})

	it('computes only the formulas asked for, reading the others from the row', () => {
		const out = formulaSet(props).computeRow({ hp: 1, def: 1, name: 'X', bulk: 5000 }, {}, ['big'])
		expect(Object.keys(out)).toEqual(['big'])
		expect(out.big.value).toEqual({ type: 'boolean', value: true })
	})

	it('finds the formulas a change reaches, in compute order', () => {
		const set = formulaSet(props)
		expect(set.dependentFormulas(['hp'])).toEqual(set.order.filter((id) => ['bulk', 'label', 'big'].includes(id)))
		expect(set.dependentFormulas(['name'])).toEqual(['label'])
		expect(set.dependentFormulas(['label'])).toEqual([])
	})

	it('marks each property in a loop with a plain error', () => {
		const set = formulaSet([
			{ id: 'a', name: 'A', type: 'number', formula: '{{ref:b}} + 1' },
			{ id: 'b', name: 'B', type: 'number', formula: '{{ref:a}} + 1' },
			{ id: 'c', name: 'C', type: 'number', formula: '2' },
		])
		expect([...set.loops].sort()).toEqual(['a', 'b'])
		const out = set.computeRow({})
		expect(out.a.error).toBe('A reads itself through another formula.')
		expect(out.c.value).toEqual({ type: 'number', value: 2 })
		expect(set.resultType('a')).toBe('any')
	})

	it('reports a formula error instead of a value', () => {
		const out = formulaSet([{ id: 'x', name: 'X', type: 'number', formula: '"forty" * 2' }]).computeRow({})
		expect(out.x.value).toBeNull()
		expect(out.x.error).toMatch(/number/)
	})

	it('is deterministic given now', () => {
		const set = formulaSet([{ id: 'y', name: 'Year', type: 'number', formula: 'now().year()' }])
		const now = () => new Date(2030, 5, 1, 12)
		expect(set.computeRow({}, { now }).y.value).toEqual({ type: 'number', value: 2030 })
	})

	it('gives each formula its type from its text', () => {
		const set = formulaSet(props)
		expect(set.resultType('bulk')).toBe('number')
		expect(set.resultType('label')).toBe('text')
		expect(set.resultType('big')).toBe('boolean')
	})
})

describe('formula values', () => {
	it('lists the properties a formula reads', () => {
		expect(formulaReferences('{{ref:a}} + {{ref:b}} * {{ref:a}}')).toEqual(['a', 'b'])
	})

	it('reads stored values by type', () => {
		expect(formulaValueOf(null, 'number')).toEqual({ type: 'empty' })
		expect(formulaValueOf('7', 'number')).toEqual({ type: 'number', value: 7 })
		expect(formulaValueOf(true, 'checkbox')).toEqual({ type: 'boolean', value: true })
		expect(formulaValueOf('2026-01-02', 'date')).toEqual({ type: 'date', value: { start: '2026-01-02', end: null } })
		expect(formulaValueOf(['a', 'b'], 'multi')).toEqual({ type: 'list', value: [{ type: 'text', value: 'a' }, { type: 'text', value: 'b' }] })
	})

	it('stores values in the column type', () => {
		expect(storedValue({ type: 'number', value: 3 }, 'number')).toBe(3)
		expect(storedValue({ type: 'text', value: 'x' }, 'number')).toBeNull()
		expect(storedValue(null, 'checkbox')).toBe(false)
		expect(storedValue(null, 'multi')).toEqual([])
		expect(storedValue({ type: 'date', value: { start: '2026-03-04T00:00:00.000Z', end: null } }, 'date')).toBe('2026-03-04')
		expect(storedValue({ type: 'date', value: { start: '2026-03-04T10:30:00.000Z', end: null } }, 'date')).toBe('2026-03-04T10:30:00.000Z')
		expect(storedValue({ type: 'list', value: [{ type: 'text', value: 'a' }, { type: 'number', value: 2 }] }, 'multi')).toEqual(['a', '2'])
		expect(storedValue({ type: 'number', value: 2 }, 'text')).toBe('2')
	})
})

describe('inferFormulaType', () => {
	const refType = (k: string) => (k === 'n' ? 'number' : 'text') as 'number' | 'text'
	const infer = (s: string) => inferFormulaType(s, { registry: builtinFormulaRegistry, refType })

	it('types literals, operators and references', () => {
		expect(infer('1 + 2')).toBe('number')
		expect(infer('{{ref:n}} * 2')).toBe('number')
		expect(infer('"a" + "b"')).toBe('text')
		expect(infer('{{ref:n}} > 3')).toBe('boolean')
		expect(infer('')).toBe('empty')
	})

	it('types functions by their spec and branches when they agree', () => {
		expect(infer('round(1.25, 1)')).toBe('number')
		expect(infer('if({{ref:n}} > 1, "a", "b")')).toBe('text')
		expect(infer('ifs({{ref:n}} > 1, "a", {{ref:n}} > 0, "b", "c")')).toBe('text')
		expect(infer('if({{ref:n}} > 1, 1, "b")')).toBe('any')
		expect(infer('let(x, 2, x * 3)')).toBe('number')
	})
})

describe('regex engine', () => {
	afterEach(() => setDefaultRegexEngine(re2Regex))

	it('fails plainly with no engine', () => {
		setDefaultRegexEngine(null)
		const run = runFormula('test("abc", "b")', { registry: builtinFormulaRegistry, resolveVariable: () => ({ type: 'empty' }) })
		expect(run.errors[0]?.message).toBe("Pattern matching isn't available here.")
	})

	it('uses an injected engine', () => {
		setDefaultRegexEngine(null)
		const seen: string[] = []
		const engine: FormulaRegexEngine = {
			compile(pattern) {
				seen.push(pattern)
				return re2Regex.compile(pattern)
			},
		}
		const run = runFormula('test("abc", "b+")', { registry: builtinFormulaRegistry, resolveVariable: () => ({ type: 'empty' }), regex: engine })
		expect(run.value).toEqual({ type: 'boolean', value: true })
		expect(seen).toEqual(['b+'])
	})
})
