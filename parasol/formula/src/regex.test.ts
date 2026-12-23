import './index'
import { describe, expect, it } from 'vitest'
import { runFormula } from './evaluator'
import { builtinFormulaRegistry } from './registry'
import { EMPTY, formulaLiteral, makeText } from './values'

function run(source: string) {
	return runFormula(source, {
		registry: builtinFormulaRegistry,
		resolveVariable: () => EMPTY,
	})
}

describe('formula regex', () => {
	it('runs the reference examples for test, match, replace, and replaceAll', () => {
		const cases: [string, string][] = [
			['replace("2024-05-01", "-", "/")', '"2024/05-01"'],
			['replace("My Video - YouTube", " - YouTube$", "")', '"My Video"'],
			['replace("v=abc&t=4", "v=(\\\\w+).*", "$1")', '"abc"'],
			['replaceAll("2024-05-01", "-", "/")', '"2024/05/01"'],
			['replaceAll("a1b2", "\\\\d", "#")', '"a#b#"'],
			['test("Order #1234", "\\\\d+")', 'true'],
			['match("a1b22c333", "\\\\d+")', '["1", "22", "333"]'],
			['replace("Hello World", "(\\\\w+) (\\\\w+)", "$2 $1")', '"World Hello"'],
		]
		for (const [formula, result] of cases) {
			const ran = run(formula)
			expect(ran.errors, formula).toEqual([])
			expect(formulaLiteral(ran.value!)).toBe(result)
		}
	})

	it('leaves a replacement group the pattern lacks as written', () => {
		const cases: [string, string][] = [
			['replace("abc", "b", "$1")', '"a$1c"'],
			['replace("abc", "(b)", "[$2]")', '"a[$2]c"'],
			['replace("abc", "(b)", "[$10]")', '"a[b0]c"'],
			['replace("abc", "b", "$<nope>")', '"a$<nope>c"'],
			['replace("abc", "(?P<x>b)", "[$<x>]")', '"a[b]c"'],
		]
		for (const [formula, result] of cases) {
			const ran = run(formula)
			expect(ran.errors, formula).toEqual([])
			expect(formulaLiteral(ran.value!)).toBe(result)
		}
	})

	it('splits on a pattern and keeps a captured separator', () => {
		const kept = run('split("Ada - Grace", "( - )", true)')
		expect(kept.errors).toEqual([])
		expect(formulaLiteral(kept.value!)).toBe('["Ada", " - ", "Grace"]')
		const literalDot = run('split("a.b", ".")')
		expect(formulaLiteral(literalDot.value!)).toBe('["a", "b"]')
		const escaped = run('split("a(b)", "\\\\(", true)')
		expect(formulaLiteral(escaped.value!)).toBe('["a", "b)"]')
		const stamp = run('split("When I talk, (0:00)", "\\\\s*(\\\\([^)]*\\\\))", true)')
		expect(formulaLiteral(stamp.value!)).toBe('["When I talk,", "(0:00)", ""]')
	})

	it('refuses an empty pattern split and a pattern that is not true or false', () => {
		const empty = run('split("ab", "a*", true)')
		expect(empty.errors[0]?.message).toBe(
			'This pattern matches an empty separator.',
		)
		const flag = run('split("a.b", ".", "yes")')
		expect(flag.errors[0]?.message).toBe(
			'split() needs true or false for "pattern", but got text.',
		)
	})

	it('names backreferences and lookahead instead of running them', () => {
		const backref = run('replace("aa", "(a)\\\\1", "b")')
		expect(backref.errors[0]?.message).toBe(
			"Backreferences like \\1 aren't supported in formulas.",
		)
		const ahead = run('test("ab", "a(?=b)")')
		expect(ahead.errors[0]?.message).toMatch(/Lookahead/)
	})

	it('finishes a catastrophic pattern on 10,000 characters quickly', () => {
		const input = 'a'.repeat(10_000)
		const start = performance.now()
		const result = runFormula('test({{ref:input}}, "^(a+)+$")', {
			registry: builtinFormulaRegistry,
			resolveVariable: () => makeText(input),
		})
		expect(performance.now() - start).toBeLessThan(1000)
		expect(result.errors).toEqual([])
		expect(result.value).toEqual({ type: 'boolean', value: true })
	})
})

it('a replacement that copies the whole text over and over stops at the text limit', () => {
	const ran = run('replace(repeat("a", 90000) + "b", "b", repeat("$`", 45000))')
	expect(ran.errors[0]?.message).toMatch(/longer than 100,000 characters/)
})

it('a group named like something every object has stays as written', () => {
	expect(formulaLiteral(run('replace("abc", "(?P<x>a)", "$<constructor>")').value!)).toBe('"$<constructor>bc"')
})
