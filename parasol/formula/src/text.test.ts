import './index'
import type { FormulaValue } from './types'
import { describe, expect, it, vi } from 'vitest'
import { runFormula } from './evaluator'
import { builtinFormulaRegistry } from './registry'
import { EMPTY, graphemeCount, makeText } from './values'

function ok(source: string, resolve: (key: string) => FormulaValue = () => EMPTY) {
	const result = runFormula(source, {
		registry: builtinFormulaRegistry,
		resolveVariable: resolve,
	})
	expect(result.errors, JSON.stringify(result.errors)).toEqual([])
	return result.value
}

describe('formula text', () => {
	it('counts graphemes, including emoji and combining marks', () => {
		for (const sample of ['😁', '👇🏻', '👩‍💻', '👨‍👩‍👧‍👦', '🇺🇸', 'e\u0301']) {
			expect(ok(`length(${JSON.stringify(sample)})`)).toEqual({
				type: 'number',
				value: 1,
			})
		}
	})

	it('does not split a grapheme with slice, substring, padding, or at', () => {
		expect(ok('slice("👇🏻a", 0, 1)')).toEqual({ type: 'text', value: '👇🏻' })
		expect(ok('substring("👩‍💻a", 0, 1)')).toEqual({ type: 'text', value: '👩‍💻' })
		expect(ok('padStart("👇🏻", 2, ".")')).toEqual({ type: 'text', value: '.👇🏻' })
		expect(ok('at("🇺🇸", 0)')).toEqual({ type: 'text', value: '🇺🇸' })
	})

	it('counts code points when Intl.Segmenter is missing', () => {
		const original = Intl.Segmenter
		vi.stubGlobal('Intl', { ...Intl, Segmenter: undefined })
		try {
			expect(graphemeCount('👇🏻')).toBeGreaterThan(1)
			expect(graphemeCount('👩‍💻')).toBeGreaterThan(1)
			expect(graphemeCount('e\u0301')).toBe(2)
		} finally {
			vi.stubGlobal('Intl', { ...Intl, Segmenter: original })
		}
	})

	it('stops repeated length calls at the text-work budget', () => {
		const big = 'a'.repeat(100_000)
		const calls = Array.from({ length: 25 }, () => 'length({{ref:big}})').join(
			' + ',
		)
		const result = runFormula(calls, {
			registry: builtinFormulaRegistry,
			resolveVariable: () => makeText(big),
		})
		expect(result.errors[0]?.kind).toBe('limit')
		expect(result.errors[0]?.message).toMatch(/too much text/)
	})
})
