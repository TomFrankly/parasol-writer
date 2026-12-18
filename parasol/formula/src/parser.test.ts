import './index'
import { describe, expect, it } from 'vitest'
import { parseFormula } from './parser'
import { evaluateFormula, runFormula } from './evaluator'
import { builtinFormulaRegistry } from './registry'
import { EMPTY } from './values'

const none = () => EMPTY

function value(source: string) {
	const parsed = parseFormula(source)
	expect(parsed.errors, source).toEqual([])
	expect(parsed.ast).not.toBeNull()
	return evaluateFormula(parsed.ast!, {
		registry: builtinFormulaRegistry,
		resolveVariable: none,
	})
}

describe('formula parser', () => {
	it('multiplies before it adds', () => {
		expect(value('1 + 2 * 3')).toEqual({ type: 'number', value: 7 })
		const parsed = parseFormula('1 + 2 * 3')
		expect(parsed.ast?.kind).toBe('binary')
		if (parsed.ast?.kind === 'binary') {
			expect(parsed.ast.op).toBe('+')
			expect(parsed.ast.right.kind).toBe('binary')
		}
	})

	it('parses chaining, lists, and indexing', () => {
		expect(value('"ab".upper()')).toEqual({ type: 'text', value: 'AB' })
		expect(value('[1, 2, 3][1]')).toEqual({ type: 'number', value: 2 })
		expect(value('["a", "b"].first()')).toEqual({ type: 'text', value: 'a' })
	})

	it('gives the ternary lower precedence than or', () => {
		expect(value('false or true ? "yes" : "no"')).toEqual({
			type: 'text',
			value: 'yes',
		})
	})

	it('recovers and reports more than one syntax error, with ranges', () => {
		const parsed = parseFormula('1 + * 2 + * 3')
		expect(parsed.errors.length).toBeGreaterThanOrEqual(2)
		for (const error of parsed.errors) {
			expect(error.from).toBeGreaterThanOrEqual(0)
			expect(error.to).toBeGreaterThan(error.from)
			expect(error.kind).toBe('syntax')
		}
		const open = parseFormula('(1')
		expect(open.errors.some((error) => error.message.includes(')'))).toBe(true)
		expect(open.errors.length).toBeGreaterThanOrEqual(1)
	})

	it('rejects a formula nested past the depth limit', () => {
		const source = `${'('.repeat(70)}1${')'.repeat(70)}`
		const parsed = parseFormula(source)
		expect(parsed.errors.some((error) => error.kind === 'limit')).toBe(true)
	})

	it('rejects a formula longer than 10,000 characters before lexing', () => {
		const parsed = parseFormula('1'.repeat(10_001))
		expect(parsed.errors[0]?.kind).toBe('limit')
		expect(parsed.ast).toBeNull()
	})

	it('parses a bare name as a variable', () => {
		const parsed = parseFormula('let(a, 2, a + 2)')
		expect(parsed.errors).toEqual([])
		expect(parsed.ast?.kind).toBe('call')
		if (parsed.ast?.kind === 'call') {
			expect(parsed.ast.args[0]?.kind).toBe('variable')
			expect(parsed.ast.args[2]?.kind).toBe('binary')
		}
		expect(value('let(a, 2, a + 2)')).toEqual({ type: 'number', value: 4 })
		const missing = runFormula('title', {
			registry: builtinFormulaRegistry,
			resolveVariable: none,
		})
		expect(missing.errors[0]?.message).toContain('has no value here')
		expect(missing.errors[0]?.message).toContain('@')
	})

	it('returns no value for a blank formula', () => {
		expect(
			runFormula('   ', {
				registry: builtinFormulaRegistry,
				resolveVariable: none,
			}).value,
		).toEqual(EMPTY)
	})
})
