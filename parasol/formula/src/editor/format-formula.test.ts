import { describe, expect, it } from 'vitest'
import { formatFormula } from './formatFormula'

const names: Record<string, string> = { thumb: 'Thumbnail', shot: 'Screenshot (viewport)', title: 'Title' }
const fmt = (s: string) => formatFormula(s, (k) => names[k])

describe('formatFormula', () => {
	it('breaks a call whose arguments hold calls onto indented lines', () => {
		expect(fmt('if(width({{ref:thumb}}) >= 1000, {{ref:thumb}}, {{ref:shot}})')).toBe(
			'if(\n\twidth({{ref:thumb}}) >= 1000,\n\t{{ref:thumb}},\n\t{{ref:shot}}\n)',
		)
	})

	it('nests', () => {
		expect(fmt('if(!missing({{ref:thumb}}) and width({{ref:thumb}})>=1000,{{ref:thumb}},if(empty({{ref:title}}),"a",upper({{ref:title}})))')).toBe(
			'if(\n\t!missing({{ref:thumb}}) and width({{ref:thumb}}) >= 1000,\n\t{{ref:thumb}},\n\tif(\n\t\tempty({{ref:title}}),\n\t\t"a",\n\t\tupper({{ref:title}})\n\t)\n)',
		)
	})

	it('keeps short formulas on one line with plain spacing', () => {
		expect(fmt('upper({{ref:title}})')).toBe('upper({{ref:title}})')
		expect(fmt('upper(trim({{ref:title}}))')).toBe('upper(trim({{ref:title}}))')
		expect(fmt('[1,2].map(current*2)')).toBe('[1, 2].map(current * 2)')
		expect(fmt('a?-1:not b')).toBe('a ? -1 : not b')
		expect(fmt('x.y( )')).toBe('x.y()')
		expect(fmt('1 - (2+3)')).toBe('1 - (2 + 3)')
	})

	it('breaks a long call by width', () => {
		const out = fmt('replaceAll({{ref:title}}, "some long pattern here", "some long replacement")')
		expect(out).toBe('replaceAll(\n\t{{ref:title}},\n\t"some long pattern here",\n\t"some long replacement"\n)')
	})

	it('leaves formulas with comments or errors alone', () => {
		expect(fmt('upper( "a" ) /* note */')).toBe('upper( "a" ) /* note */')
		expect(fmt('upper( "a"')).toBe('upper( "a"')
	})

	it('reformats an already broken formula the same way', () => {
		const once = fmt('if(width({{ref:thumb}}) >= 1000, {{ref:thumb}}, {{ref:shot}})')
		expect(fmt(once)).toBe(once)
	})
})
