/**
 * Every formula regex goes through here, compiled by the regex engine in use: re2js by default
 * (`./re2.ts`, linear time, so a pattern cannot hang a page or a server), or one the host passes
 * (`FormulaEvalOptions.regex`). Lookbehind stays off. With no engine at all (the `/core` entry
 * alone), the pattern functions say they aren't available.
 */
import type { FormulaCallContext, FormulaMatcher, FormulaPattern, FormulaRegexEngine, FormulaValue } from './types'

import { sliceRuns } from './marked'
import { FORMULA_LIMITS, makeBoolean, makeList, makeRichText, makeText, textOf, textRuns } from './values'

let fallback: FormulaRegexEngine | null = null

/** The engine used when a run passes none. `@parasolui/formula` sets re2js; `@parasolui/formula/core` leaves none. */
export function setDefaultRegexEngine(engine: FormulaRegexEngine | null): void {
	fallback = engine
}

const compiled = new WeakMap<FormulaRegexEngine, Map<string, FormulaPattern>>()

export function compileFormulaPattern(
	pattern: string,
	ctx: FormulaCallContext,
): FormulaPattern {
	if (pattern.length > FORMULA_LIMITS.regexPattern) {
		ctx.fail('Patterns are limited to 1,000 characters.')
	}
	const engine = ctx.regex ?? fallback
	if (!engine) ctx.fail("Pattern matching isn't available here.")
	let cache = compiled.get(engine)
	if (!cache) compiled.set(engine, (cache = new Map()))
	const cached = cache.get(pattern)
	if (cached) return cached
	try {
		const expression = engine.compile(pattern)
		cache.set(pattern, expression)
		return expression
	} catch (error) {
		ctx.fail(plainPatternError(pattern, error))
	}
}

function plainPatternError(pattern: string, error: unknown): string {
	const raw = error instanceof Error ? error.message : String(error)
	if (/\\[1-9]/.test(pattern) || /\\k</.test(pattern)) {
		return "Backreferences like \\1 aren't supported in formulas."
	}
	if (/\(\?=/.test(pattern) || /\(\?!/.test(pattern)) {
		return "Lookahead isn't supported in formulas."
	}
	if (/\(\?<=/.test(pattern) || /\(\?<!/.test(pattern)) {
		return "Lookbehind isn't supported in formulas."
	}
	const detail = raw
		.replace(/^error parsing regexp:\s*/i, '')
		.replace(/:\s*`[\s\S]*`$/, '')
		.trim()
	const sentence = detail
		? detail.charAt(0).toUpperCase() + detail.slice(1)
		: 'It could not be read'
	return `"${pattern}" isn't a valid pattern. ${sentence}.`
}

function regexInput(input: string, ctx: FormulaCallContext): string {
	if (input.length > FORMULA_LIMITS.regexInput) {
		ctx.fail('Pattern matching is limited to 100,000 characters of text.')
	}
	ctx.charge(input.length)
	return input
}

function expandReplacement(
	replacement: string,
	matcher: FormulaMatcher,
	input: string,
	ctx: FormulaCallContext,
): string {
	let out = ''
	for (let i = 0; i < replacement.length; i++) {
		// Each $` or $' can add the whole input: stop at the limit, not once it's all built.
		if (out.length > FORMULA_LIMITS.text) return grow('', out, ctx)
		if (replacement[i] !== '$' || i + 1 >= replacement.length) {
			out += replacement[i]
			continue
		}
		const next = replacement[i + 1]
		if (next === '$') {
			out += '$'
			i += 1
			continue
		}
		if (next === '&') {
			out += matcher.group(0) ?? ''
			i += 1
			continue
		}
		if (next === '`') {
			out += input.slice(0, matcher.start())
			i += 1
			continue
		}
		if (next === "'") {
			out += input.slice(matcher.end())
			i += 1
			continue
		}
		// A group the pattern doesn't have stays as written, like $5 in JavaScript.
		if (next === '<') {
			const end = replacement.indexOf('>', i + 2)
			const name = end === -1 ? '' : replacement.slice(i + 2, end)
			if (name && Object.hasOwn(matcher.namedGroups, name)) {
				out += matcher.group(name) ?? ''
				i = end
				continue
			}
		}
		const digits = /^\d+/.exec(replacement.slice(i + 1))
		if (digits) {
			const groups = matcher.groupCount()
			const raw = digits[0]
			const taken =
				Number(raw) <= groups ? raw
				: raw.length > 1 && Number(raw.slice(0, 1)) <= groups ? raw.slice(0, 1)
				: ''
			if (taken) {
				out += matcher.group(Number(taken)) ?? ''
				i += taken.length
				continue
			}
		}
		out += '$'
	}
	return out
}

function grow(out: string, piece: string, ctx: FormulaCallContext): string {
	if (out.length + piece.length > FORMULA_LIMITS.text) {
		ctx.fail('This text is longer than 100,000 characters.')
	}
	return out + piece
}

export function regexReplace(
	value: FormulaValue,
	pattern: FormulaValue,
	replacement: FormulaValue,
	all: boolean,
	ctx: FormulaCallContext,
): FormulaValue {
	const input = regexInput(textOf(value), ctx)
	const expression = compileFormulaPattern(textOf(pattern), ctx)
	const repl = textOf(replacement)
	const matcher = expression.matcher(input)
	let out = ''
	let last = 0
	let replaced = 0
	while (matcher.find()) {
		const start = matcher.start()
		const end = matcher.end()
		if (start < last) break
		out = grow(out, input.slice(last, start), ctx)
		out = grow(out, expandReplacement(repl, matcher, input, ctx), ctx)
		last = Math.max(end, start)
		replaced += 1
		if (!all) break
		if (end === start && last >= input.length) break
		if (replaced > input.length + 1) break
	}
	out = grow(out, input.slice(last), ctx)
	return makeText(out, ctx)
}

export function regexTest(
	value: FormulaValue,
	pattern: FormulaValue,
	ctx: FormulaCallContext,
): FormulaValue {
	const input = regexInput(textOf(value), ctx)
	const expression = compileFormulaPattern(textOf(pattern), ctx)
	return makeBoolean(expression.test(input))
}

export function regexMatch(
	value: FormulaValue,
	pattern: FormulaValue,
	ctx: FormulaCallContext,
): FormulaValue {
	const runs = textRuns(value)
	const input = regexInput(runs.map((run) => run.text).join(''), ctx)
	const expression = compileFormulaPattern(textOf(pattern), ctx)
	const matcher = expression.matcher(input)
	const found: FormulaValue[] = []
	let previous = -1
	while (matcher.find()) {
		const start = matcher.start()
		const end = matcher.end()
		if (start < previous) break
		if (end === start && start === previous) break
		found.push(makeRichText(sliceRuns(runs, start, end), ctx))
		previous = end === start ? start + 1 : end
		if (found.length > FORMULA_LIMITS.list) {
			ctx.fail('This list has more than 10,000 items.')
		}
	}
	return makeList(found)
}

/**
 * Split on a pattern. A capturing group is kept as its own item.
 * A match that consumes nothing is refused, so `*` cannot walk the string forever.
 */
export function regexSplit(
	value: FormulaValue,
	pattern: FormulaValue,
	ctx: FormulaCallContext,
): FormulaValue {
	const runs = textRuns(value)
	const input = regexInput(runs.map((run) => run.text).join(''), ctx)
	const expression = compileFormulaPattern(textOf(pattern), ctx)
	const matcher = expression.matcher(input)
	const parts: FormulaValue[] = []
	const push = (start: number, end: number) => {
		parts.push(makeRichText(sliceRuns(runs, start, end), ctx))
		if (parts.length > FORMULA_LIMITS.list) {
			ctx.fail('This list has more than 10,000 items.')
		}
	}
	let last = 0
	while (matcher.find()) {
		const start = matcher.start()
		const end = matcher.end()
		if (start < last) break
		if (end === start) {
			ctx.fail('This pattern matches an empty separator.')
		}
		push(last, start)
		for (let group = 1; group <= matcher.groupCount(); group++) {
			const groupStart = matcher.start(group)
			const groupEnd = matcher.end(group)
			if (groupStart < 0 || groupEnd < 0) push(0, 0)
			else push(groupStart, groupEnd)
		}
		last = end
	}
	push(last, input.length)
	return makeList(parts)
}
