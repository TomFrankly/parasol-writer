import './index'
import type { FormulaValue } from './types'
import { describe, expect, it } from 'vitest'
import { runFormula } from './evaluator'
import { builtinFormulaFunctions, builtinFormulaRegistry } from './registry'
import { parseISODate } from './functions/date'
import { EMPTY, formulaLiteral } from './values'
import { rgbaHasTransparency, sniffDataUrl, sniffImageBytes, sniffSvg } from './image'

const PARSE_DATE_CASES: [string, string | null][] = [
	['2023-07-29', '2023-07-29T00:00:00.000Z'],
	['20151021T1608', '2015-10-21T16:08:00.000Z'],
	['2020-W01-1', '2019-12-30T00:00:00.000Z'],
	['2020-W53-7', '2021-01-03T00:00:00.000Z'],
	['1981-095', '1981-04-05T00:00:00.000Z'],
	['2015-294T04:08', '2015-10-21T04:08:00.000Z'],
	['2024-03-12T09:30:45Z', '2024-03-12T09:30:00.000Z'],
	['2024-03-12T09:30-04:00', '2024-03-12T13:30:00.000Z'],
	['2024029', '2024-01-29T00:00:00.000Z'],
	['2023-366', null],
	['2024-13-01', null],
	['2024-02-30', null],
	['not a date', null],
]

const fixedNow = new Date(Date.UTC(2025, 2, 21, 15, 0))

describe('formula functions', () => {
	it('has no duplicate names or aliases', () => {
		const names = new Set<string>()
		for (const spec of builtinFormulaFunctions) {
			for (const name of [spec.name, ...(spec.aliases ?? [])]) {
				const key = name.toLowerCase()
				expect(names.has(key), name).toBe(false)
				names.add(key)
			}
		}
	})

	it('runs every registry example', () => {
		for (const spec of builtinFormulaFunctions) {
			expect(spec.examples.length, spec.name).toBeGreaterThan(0)
			for (const example of spec.examples) {
				const result = runFormula(example.formula, {
					registry: builtinFormulaRegistry,
					resolveVariable: () => EMPTY,
					now: () => fixedNow,
				})
				if (example.error) {
					expect(result.errors[0]?.message, `${spec.name}: ${example.formula}`).toBe(
						example.result,
					)
					continue
				}
				expect(result.errors, `${spec.name}: ${example.formula}`).toEqual([])
				if (example.result === 'date') {
					expect(result.value?.type).toBe('date')
				} else {
					expect(
						formulaLiteral(result.value!),
						`${spec.name}: ${example.formula}`,
					).toBe(example.result)
				}
			}
		}
	})

	it('tells a missing value from a blank one', () => {
		const run = (
			source: string,
			resolveVariable: (key: string) => FormulaValue,
		) =>
			runFormula(source, {
				registry: builtinFormulaRegistry,
				resolveVariable,
			})
		const absent = run('missing({{ref:author}})', () => ({ type: 'empty' }))
		expect(absent.errors).toEqual([])
		expect(formulaLiteral(absent.value!)).toBe('true')
		const blank = run('missing({{ref:title}})', () => ({
			type: 'text',
			value: '',
		}))
		expect(blank.errors).toEqual([])
		expect(formulaLiteral(blank.value!)).toBe('false')
		const present = (source: string) =>
			formulaLiteral(run(source, () => EMPTY).value!)
		expect(present('missing("")')).toBe('false')
		expect(present('missing(0)')).toBe('false')
		expect(present('missing(false)')).toBe('false')
		expect(present('missing("Ada")')).toBe('false')
		expect(present('missing(if(false, "Ada"))')).toBe('true')
		expect(present('missing(if(false, "Ada", ""))')).toBe('false')
	})

	it('rejects math that is not a real number, and unknown text styles', () => {
		const sqrt = runFormula('sqrt(-1)', {
			registry: builtinFormulaRegistry,
			resolveVariable: () => EMPTY,
		})
		expect(sqrt.errors[0]?.kind).toBe('runtime')
		const styled = runFormula('style("Hi", "sparkle")', {
			registry: builtinFormulaRegistry,
			resolveVariable: () => EMPTY,
		})
		expect(styled.errors[0]?.message).toContain("isn't a text style")
	})

	it('keeps formatting when rich text is joined, and strips it for plain text functions', () => {
		const joined = runFormula('bold("Hello") + " " + italic("there")', {
			registry: builtinFormulaRegistry,
			resolveVariable: () => EMPTY,
		})
		expect(formulaLiteral(joined.value!)).toBe('"Hello" {b}" ""there" {i}')
		const kept = runFormula('upper(bold("hi"))', {
			registry: builtinFormulaRegistry,
			resolveVariable: () => EMPTY,
		})
		expect(formulaLiteral(kept.value!)).toBe('"HI" {b}')
		const plain = runFormula('encodeUrl(bold("a b"))', {
			registry: builtinFormulaRegistry,
			resolveVariable: () => EMPTY,
		})
		expect(formulaLiteral(plain.value!)).toBe('"a%20b"')
	})

	it('extracts the first email and URL, and lists repeated query parameters', () => {
		const email = runFormula('email("a@b.co, then tom@example.com.")', {
			registry: builtinFormulaRegistry,
			resolveVariable: () => EMPTY,
		})
		expect(formulaLiteral(email.value!)).toBe('"a@b.co"')
		const url = runFormula('url("Go to https://example.com/path).")', {
			registry: builtinFormulaRegistry,
			resolveVariable: () => EMPTY,
		})
		expect(formulaLiteral(url.value!)).toBe('"https://example.com/path"')
		const params = runFormula(
			'queryParams("https://example.com/a?x=1&x=2&q=a%20b")',
			{
				registry: builtinFormulaRegistry,
				resolveVariable: () => EMPTY,
			},
		)
		expect(formulaLiteral(params.value!)).toBe(
			'[["x", "1"], ["x", "2"], ["q", "a b"]]',
		)
	})

	it('binds names with let and lets, and keeps them off page references', () => {
		const run = (source: string) =>
			runFormula(source, {
				registry: builtinFormulaRegistry,
				resolveVariable: (key) =>
					key === 'title' ? { type: 'text', value: 'Page' } : EMPTY,
			})
		expect(formulaLiteral(run('let(length, 1, length)').value!)).toBe('1')
		expect(formulaLiteral(run('let(length, 1, length("ab"))').value!)).toBe('2')
		expect(formulaLiteral(run('let(a, 1, let(a, a + 1, a) + a)').value!)).toBe('3')
		expect(formulaLiteral(run('let(title, "Ada", title)').value!)).toBe('"Ada"')
		expect(formulaLiteral(run('let(title, "Ada", {{ref:title}})').value!)).toBe(
			'"Page"',
		)
		const quoted = run('let("a", 1, 1)')
		expect(quoted.errors[0]?.message).toContain('needs a name')
		const pairs = run('lets(a, 1)')
		expect(pairs.errors[0]?.message).toContain('name and value pairs')
	})

	it('runs list expressions with current and index, and restores them when nested', () => {
		const run = (source: string) =>
			runFormula(source, {
				registry: builtinFormulaRegistry,
				resolveVariable: () => EMPTY,
			})
		expect(formulaLiteral(run('map([1, 2], map([10, 20], current))').value!)).toBe(
			'[[10, 20], [10, 20]]',
		)
		expect(formulaLiteral(run('map([1, 2], let(current, 10, current))').value!)).toBe(
			'[10, 10]',
		)
		expect(formulaLiteral(run('map([1, 2], let(doubled, current * 2, doubled))').value!)).toBe(
			'[2, 4]',
		)
		expect(formulaLiteral(run('some([1, "a"], current > 0)').value!)).toBe('true')
		expect(run('some([1, "a"], current > 0)').errors).toEqual([])
		expect(formulaLiteral(run('every([0, "a"], current > 0)').value!)).toBe('false')
		expect(run('every([0, "a"], current > 0)').errors).toEqual([])
		expect(run('filter([1, 2], current)').errors[0]?.message).toContain('true or false')
		expect(run('map(1, current)').errors[0]?.message).toContain('needs a list')
		expect(run('current').errors[0]?.message).toContain('has no value here')
		expect(run('length').errors[0]?.message).toContain('Call it with length()')
		const chainable = builtinFormulaRegistry.chainableFor('list').map((spec) => spec.name)
		expect(chainable).toEqual(expect.arrayContaining(['map', 'filter', 'count']))
		expect(builtinFormulaRegistry.chainableFor('number').some((spec) => spec.name === 'let')).toBe(
			false,
		)
	})

	it('parses the ISO dates Notion accepts, and rejects the ones it does not', () => {
		for (const [input, expected] of PARSE_DATE_CASES) {
			const date = parseISODate(input, fixedNow)
			expect(date ? date.toISOString() : null, input).toBe(expected)
		}
		expect(parseISODate('00', fixedNow)?.toISOString()).toBe(
			'2025-03-21T00:00:00.000Z',
		)
		expect(parseISODate('24', fixedNow)?.toISOString()).toBe(
			'2025-03-22T00:00:00.000Z',
		)
		expect(parseISODate('10', fixedNow)?.toISOString()).toBe(
			'2025-03-21T10:00:00.000Z',
		)
	})

	it('now() is the supplied instant and today() is the local calendar day', () => {
		const now = () => fixedNow
		const clock = runFormula('now()', {
			registry: builtinFormulaRegistry,
			resolveVariable: () => EMPTY,
			now,
		})
		const day = runFormula('today()', {
			registry: builtinFormulaRegistry,
			resolveVariable: () => EMPTY,
			now,
		})
		const localDay = `${fixedNow.getFullYear()}-${String(fixedNow.getMonth() + 1).padStart(2, '0')}-${String(fixedNow.getDate()).padStart(2, '0')}`
		expect(formulaLiteral(clock.value!)).toBe('2025-03-21T15:00:00.000Z')
		expect(formulaLiteral(day.value!)).toBe(localDay)
	})

	it('formats a date with Unicode fields', () => {
		const run = (source: string) =>
			runFormula(source, {
				registry: builtinFormulaRegistry,
				resolveVariable: () => EMPTY,
			})
		expect(
			formulaLiteral(run('formatDate(parseDate("2023-07-29"), "yyyy/MM/dd")').value!),
		).toBe('"2023/07/29"')
		expect(
			formulaLiteral(
				run('parseDate("2023-07-29").formatDate("MMMM d, yyyy")').value!,
			),
		).toBe('"July 29, 2023"')
		expect(
			formulaLiteral(run('formatDate(parseDate("2023-07-29"), "EEEE")').value!),
		).toBe('"Saturday"')
		expect(
			formulaLiteral(
				run('formatDate(parseDate("2024-03-12T15:05:00Z"), "h:mm a", "UTC")').value!,
			),
		).toBe('"3:05 PM"')
		expect(
			formulaLiteral(
				run('formatDate(parseDate("2024-03-12T00:30:00Z"), "h:mm a", "UTC")').value!,
			),
		).toBe('"12:30 AM"')
		expect(
			formulaLiteral(run('formatDate(parseDate("2021-01-01"), "yyyy")').value!),
		).toBe('"2021"')
		expect(
			formulaLiteral(run('formatDate(parseDate("2021-01-01"), "YYYY")').value!),
		).toBe('"2020"')
		expect(
			formulaLiteral(
				run('formatDate(parseDate("2023-07-29"), "\'Day\' d")').value!,
			),
		).toBe('"Day 29"')
		expect(
			formulaLiteral(
				run(
					'formatDate(parseDate("2023-07-29"), "yyyy-MM-dd HH:mm", "America/New_York")',
				).value!,
			),
		).toBe('"2023-07-29 00:00"')
		expect(
			formulaLiteral(
				run(
					'formatDate(parseDate("2023-07-29T18:00Z"), "yyyy-MM-dd HH:mm", "America/New_York")',
				).value!,
			),
		).toBe('"2023-07-29 14:00"')
		expect(
			formulaLiteral(
				run(
					'formatDate(parseDate("2023-07-29T18:00Z"), "HH:mm ZZZZZ", "UTC+5")',
				).value!,
			),
		).toBe('"23:00 +05:00"')
		const bad = run('formatDate(parseDate("2023-07-29"), "yyyy", "Not/AZone")')
		expect(bad.errors[0]?.message).toContain('Not/AZone')
	})

	it('adds, subtracts, and reads each date unit', () => {
		const run = (source: string) =>
			runFormula(source, {
				registry: builtinFormulaRegistry,
				resolveVariable: () => EMPTY,
			})
		const start = (source: string) => {
			const result = run(source)
			expect(result.errors, source).toEqual([])
			expect(result.value?.type, source).toBe('date')
			return result.value?.type === 'date' ? result.value.value.start : ''
		}
		expect(start('dateAdd(parseDate("2023-07-29"), 1, "years")')).toBe(
			'2024-07-29T00:00:00.000Z',
		)
		expect(start('dateAdd(parseDate("2023-07-29"), 1, "months")')).toBe(
			'2023-08-29T00:00:00.000Z',
		)
		expect(start('dateAdd(parseDate("2023-01-31"), 1, "months")')).toBe(
			'2023-02-28T00:00:00.000Z',
		)
		expect(start('dateAdd(parseDate("2023-07-29"), 1, "weeks")')).toBe(
			'2023-08-05T00:00:00.000Z',
		)
		expect(start('dateAdd(parseDate("2023-07-29"), 1, "days")')).toBe(
			'2023-07-30T00:00:00.000Z',
		)
		expect(start('dateAdd(parseDate("2023-07-29T15:04Z"), 2, "hours")')).toBe(
			'2023-07-29T17:04:00.000Z',
		)
		expect(start('dateAdd(parseDate("2023-07-29T15:04Z"), 30, "minutes")')).toBe(
			'2023-07-29T15:34:00.000Z',
		)
		expect(start('dateSubtract(parseDate("2023-07-29"), 1, "years")')).toBe(
			'2022-07-29T00:00:00.000Z',
		)
		expect(start('dateSubtract(parseDate("2023-07-29"), 1, "months")')).toBe(
			'2023-06-29T00:00:00.000Z',
		)
		expect(start('dateSubtract(parseDate("2023-07-29"), 2, "weeks")')).toBe(
			'2023-07-15T00:00:00.000Z',
		)
		expect(start('dateSubtract(parseDate("2023-07-29"), 1, "days")')).toBe(
			'2023-07-28T00:00:00.000Z',
		)
		expect(start('dateSubtract(parseDate("2023-07-29T15:04Z"), 3, "hours")')).toBe(
			'2023-07-29T12:04:00.000Z',
		)
		expect(start('dateSubtract(parseDate("2023-07-29T15:04Z"), 4, "minutes")')).toBe(
			'2023-07-29T15:00:00.000Z',
		)
		const between = (source: string) => {
			const result = run(source)
			expect(result.errors, source).toEqual([])
			return formulaLiteral(result.value!)
		}
		expect(
			between(
				'dateBetween(parseDate("2023-07-29"), parseDate("2025-07-29"), "years")',
			),
		).toBe('2')
		expect(
			between(
				'dateBetween(parseDate("2023-07-29"), parseDate("2023-09-29"), "months")',
			),
		).toBe('2')
		expect(
			between(
				'dateBetween(parseDate("2023-07-29"), parseDate("2023-08-12"), "weeks")',
			),
		).toBe('2')
		expect(
			between(
				'dateBetween(parseDate("2023-07-29"), parseDate("2023-08-01"), "days")',
			),
		).toBe('3')
		expect(
			between(
				'dateBetween(parseDate("2023-07-29T15:04Z"), parseDate("2023-07-29T18:04Z"), "hours")',
			),
		).toBe('3')
		expect(
			between(
				'dateBetween(parseDate("2023-07-29T15:04Z"), parseDate("2023-07-29T15:09Z"), "minutes")',
			),
		).toBe('5')
		expect(
			between(
				'dateBetween(parseDate("2023-08-01"), parseDate("2023-07-29"), "days")',
			),
		).toBe('-3')
		expect(between('year(parseDate("2023-07-29"))')).toBe('2023')
		expect(between('month(parseDate("2023-07-29"))')).toBe('7')
		expect(between('date(parseDate("2023-07-29"))')).toBe('29')
		expect(between('day(parseDate("2023-07-10"))')).toBe('1')
		expect(between('day(parseDate("2023-07-29"))')).toBe('6')
		expect(between('day(parseDate("2023-07-30"))')).toBe('7')
		expect(between('hour(parseDate("2023-07-29"))')).toBe('0')
		expect(between('minute(parseDate("2023-07-29"))')).toBe('0')
		expect(between('hour(parseDate("2023-07-29T15:04Z"))')).toBe('15')
		expect(between('minute(parseDate("2023-07-29T15:04Z"))')).toBe('4')
	})

	it('builds a date range and reads each end', () => {
		const run = (source: string) =>
			runFormula(source, {
				registry: builtinFormulaRegistry,
				resolveVariable: () => EMPTY,
			})
		const ends = (source: string) => {
			const result = run(source)
			expect(result.errors, source).toEqual([])
			expect(result.value?.type, source).toBe('date')
			return result.value?.type === 'date' ? result.value.value : { start: '', end: '' }
		}
		expect(ends('dateRange(parseDate("2023-07-29"), parseDate("2023-07-30"))')).toEqual({
			start: '2023-07-29T00:00:00.000Z',
			end: '2023-07-30T00:00:00.000Z',
		})
		expect(
			ends('dateStart(dateRange(parseDate("2023-07-29"), parseDate("2023-07-30")))'),
		).toEqual({
			start: '2023-07-29T00:00:00.000Z',
			end: null,
		})
		expect(
			ends('dateEnd(dateRange(parseDate("2023-07-29"), parseDate("2023-07-30")))'),
		).toEqual({
			start: '2023-07-30T00:00:00.000Z',
			end: null,
		})
		expect(ends('dateEnd(parseDate("2023-07-29"))')).toEqual({
			start: '2023-07-29T00:00:00.000Z',
			end: null,
		})
		expect(ends('dateStart("2023-07-29/2023-07-30")')).toEqual({
			start: '2023-07-29T00:00:00.000Z',
			end: null,
		})
		expect(ends('dateEnd("2023/07/29 – 2023/07/30")')).toEqual({
			start: '2023-07-30T00:00:00.000Z',
			end: null,
		})
		expect(run('dateStart("nope")').errors[0]?.message).toBe('dateStart() needs a date.')
		expect(run('dateStart("")').value?.type).toBe('empty')
	})

	it('keeps marks when text is cut or rearranged', () => {
		const run = (source: string) =>
			runFormula(source, {
				registry: builtinFormulaRegistry,
				resolveVariable: () => EMPTY,
			})
		const linked = 'link("a-b", "https://example.com")'
		expect(formulaLiteral(run(`split(${linked}, "-")`).value!)).toBe(
			'["a" {link:https://example.com}, "b" {link:https://example.com}]',
		)
		expect(formulaLiteral(run(`join(split(${linked}, "-"), "")`).value!)).toBe(
			'"ab" {link:https://example.com}',
		)
		expect(formulaLiteral(run(`upper(${linked})`).value!)).toBe(
			'"A-B" {link:https://example.com}',
		)
		expect(formulaLiteral(run(`lower(upper(${linked}))`).value!)).toBe(
			'"a-b" {link:https://example.com}',
		)
		expect(formulaLiteral(run(`capitalize(link("ada", "https://example.com"))`).value!)).toBe(
			'"Ada" {link:https://example.com}',
		)
		expect(formulaLiteral(run(`slice(${linked}, 0, 1)`).value!)).toBe(
			'"a" {link:https://example.com}',
		)
		expect(formulaLiteral(run(`substring(${linked}, 2)`).value!)).toBe(
			'"b" {link:https://example.com}',
		)
		expect(formulaLiteral(run(`trim(link("  hi  ", "https://example.com"))`).value!)).toBe(
			'"hi" {link:https://example.com}',
		)
		expect(formulaLiteral(run(`match(${linked}, "[ab]")`).value!)).toBe(
			'["a" {link:https://example.com}, "b" {link:https://example.com}]',
		)
		expect(formulaLiteral(run(`at(${linked}, 2)`).value!)).toBe(
			'"b" {link:https://example.com}',
		)
		expect(formulaLiteral(run(`(${linked})[0]`).value!)).toBe(
			'"a" {link:https://example.com}',
		)
		expect(formulaLiteral(run(`repeat(link("ab", "https://example.com"), 2)`).value!)).toBe(
			'"abab" {link:https://example.com}',
		)
		expect(formulaLiteral(run(`padStart(link("7", "https://example.com"), 3, "0")`).value!)).toBe(
			'"00""7" {link:https://example.com}',
		)
		expect(formulaLiteral(run('format(link("Hi", "https://example.com"))').value!)).toBe(
			'"Hi"',
		)
		expect(
			formulaLiteral(run('replace(link("a-b", "https://example.com"), "-", "/")').value!),
		).toBe('"a/b"')
		expect(formulaLiteral(run('split("a,b", ",")').value!)).toBe('["a", "b"]')
	})

	it('cuts at whichever separator appears first', () => {
		const run = (source: string) =>
			runFormula(source, {
				registry: builtinFormulaRegistry,
				resolveVariable: () => EMPTY,
			})
		const seps = '[" | ", " - ", " – "]'
		expect(formulaLiteral(run(`textBefore("How I Take Notes - Notion", ${seps})`).value!)).toBe(
			'"How I Take Notes"',
		)
		expect(
			formulaLiteral(run('textAfter("How I Take Notes – Notion", " | ", " - ", " – ")').value!),
		).toBe('"Notion"')
		expect(formulaLiteral(run('textBefore("a-b - c", [" - ", "-"])').value!)).toBe('"a"')
		expect(formulaLiteral(run('textAfter("a--b", ["-", "--"])').value!)).toBe('"b"')
		expect(formulaLiteral(run('textBefore("Ada", [" | ", " - "])').value!)).toBe('empty')
		expect(
			formulaLiteral(
				run('textBefore(link("How I Take Notes | Notion", "https://example.com"), " | ")')
					.value!,
			),
		).toBe('"How I Take Notes" {link:https://example.com}')
	})

	it('removes the marks named in unstyle', () => {
		const run = (source: string) =>
			runFormula(source, {
				registry: builtinFormulaRegistry,
				resolveVariable: () => EMPTY,
			})
		const rich =
			'style(link("Hi", "https://example.com"), "b", "i", "u", "s", "c", "blue")'
		expect(formulaLiteral(run(`unstyle(${rich}, "bold")`).value!)).toBe(
			'"Hi" {i s u c blue link:https://example.com}',
		)
		expect(formulaLiteral(run(`unstyle(${rich}, "italic")`).value!)).toBe(
			'"Hi" {b s u c blue link:https://example.com}',
		)
		expect(formulaLiteral(run(`unstyle(${rich}, "underline")`).value!)).toBe(
			'"Hi" {b i s c blue link:https://example.com}',
		)
		expect(formulaLiteral(run(`unstyle(${rich}, "strikethrough")`).value!)).toBe(
			'"Hi" {b i u c blue link:https://example.com}',
		)
		expect(formulaLiteral(run(`unstyle(${rich}, "code")`).value!)).toBe(
			'"Hi" {b i s u blue link:https://example.com}',
		)
		expect(formulaLiteral(run(`unstyle(${rich}, "link")`).value!)).toBe(
			'"Hi" {b i s u c blue}',
		)
		expect(formulaLiteral(run(`unstyle(${rich}, "blue")`).value!)).toBe(
			'"Hi" {b i s u c link:https://example.com}',
		)
		expect(formulaLiteral(run(`unstyle(${rich}, "b", "i")`).value!)).toBe(
			'"Hi" {s u c blue link:https://example.com}',
		)
		expect(formulaLiteral(run(`unstyle(${rich})`).value!)).toBe('"Hi"')
		const unknown = run('unstyle(bold("Hi"), "bols")')
		expect(unknown.errors[0]?.message).toBe('"bols" isn\'t a text style.')
		expect(unknown.value).toBeNull()
	})
})

describe('formula image functions', () => {
	it('reads sizes from SVG attributes and viewBox', () => {
		expect(sniffSvg("<svg width='64px' height='32'/>")).toEqual({ format: 'svg', width: 64, height: 32 })
		expect(sniffSvg('<svg viewBox="0 0 24 12">')).toEqual({ format: 'svg', width: 24, height: 12 })
		expect(sniffSvg('<svg width="48" viewBox="0 0 24 12">')).toEqual({ format: 'svg', width: 48, height: 24 })
		expect(sniffSvg('<div>')).toBeNull()
	})

	it('reads GIF, WebP and ICO headers', () => {
		const gif = new Uint8Array([0x47, 0x49, 0x46, 0x38, 0x39, 0x61, 40, 0, 20, 0])
		expect(sniffImageBytes(gif)).toEqual({ format: 'gif', width: 40, height: 20 })
		const webp = new Uint8Array(30)
		webp.set([...'RIFF'].map((c) => c.charCodeAt(0)), 0)
		webp.set([...'WEBPVP8X'].map((c) => c.charCodeAt(0)), 8)
		webp[20] = 0x10
		webp.set([99, 0, 0, 49, 0, 0], 24)
		expect(sniffImageBytes(webp)).toEqual({ format: 'webp', width: 100, height: 50 })
		const ico = new Uint8Array(38)
		ico.set([0, 0, 1, 0, 2, 0, 16, 16], 0)
		ico.set([0, 0], 22)
		expect(sniffImageBytes(ico)).toEqual({ format: 'ico', width: 256, height: 256 })
	})

	it('reads data: addresses without loading them', () => {
		expect(sniffDataUrl("data:image/svg+xml,%3Csvg width='10' height='5'/%3E")).toEqual({
			format: 'svg',
			width: 10,
			height: 5,
		})
		expect(sniffDataUrl('data:text/plain,hello')).toBeNull()
	})

	it('finds see-through pixels', () => {
		expect(rgbaHasTransparency([0, 0, 0, 255, 9, 9, 9, 255])).toBe(false)
		expect(rgbaHasTransparency([0, 0, 0, 255, 9, 9, 9, 0])).toBe(true)
	})

	it('needs the image to be loaded for transparency', () => {
		const result = runFormula(`isTransparent(image("data:image/svg+xml,<svg width='4' height='4'/>"))`, {
			registry: builtinFormulaRegistry,
			resolveVariable: () => EMPTY,
		})
		expect(result.pending?.url).toContain('data:image/svg+xml')
		const known = runFormula(`isTransparent(image("data:image/svg+xml,<svg width='4' height='4'/>"))`, {
			registry: builtinFormulaRegistry,
			resolveVariable: () => EMPTY,
			imageInfo: () => ({ format: 'svg', width: 4, height: 4, transparent: true }),
		})
		expect(known.value).toEqual({ type: 'boolean', value: true })
	})
})
