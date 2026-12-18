import './index'
import { describe, expect, it } from 'vitest'
import { runFormula } from './evaluator'
import { builtinFormulaFunctions, builtinFormulaRegistry } from './registry'
import { EMPTY, formulaLiteral } from './values'

/** The clock every documented example runs at. */
const NOW = new Date(Date.UTC(2025, 2, 21, 15, 0))

describe('formula function examples', () => {
	it('every example in a function spec gives the result it shows', () => {
		const failures: string[] = []
		let ran = 0
		for (const spec of builtinFormulaFunctions) {
			for (const ex of spec.examples) {
				// Examples that read a record's fields need one; the engine tests cover those.
				if (ex.formula.includes('{{ref:')) continue
				ran++
				const run = runFormula(ex.formula, { registry: builtinFormulaRegistry, resolveVariable: () => EMPTY, now: () => NOW })
				const got = ex.error ? (run.errors[0]?.message ?? 'no error') : run.errors.length ? `error: ${run.errors[0].message}` : run.value ? formulaLiteral(run.value) : 'nothing'
				if (ex.result === 'date' && !ex.error ? run.value?.type !== 'date' : got !== ex.result) failures.push(`${spec.name}: ${ex.formula} → ${got} (expected ${ex.result})`)
			}
		}
		expect(ran).toBeGreaterThan(100)
		expect(failures).toEqual([])
	})
})
