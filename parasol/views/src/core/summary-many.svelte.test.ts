// Min and max over many rows: no stack overflow past ~100k values, and the same as Math.min/max.
import { describe, expect, it } from 'vitest'
import { MemorySource } from '../sources/memory.svelte'
import { summarize, summaryValue } from './summary'
import type { Field } from './model'

const F: Field = { id: 'n', name: 'N', type: 'number' }
const source = (vals: (number | null)[]) =>
	new MemorySource([{ id: 'name', name: 'Name', type: 'text', primary: true }, F], vals.map((n, i) => ({ id: String(i), values: n === null ? {} : { n } })), { raw: true })

describe('min and max', () => {
	// More values than a spread into Math.min can take (it overflows the stack). Building a source of
	// 300,000 rows takes about a second here and has passed 5 s on a busy CI runner: a longer
	// timeout for this one test, the count it proves unchanged.
	it('take 300,000 values', { timeout: 30_000 }, () => {
		const vals = Array.from({ length: 300_000 }, (_, i) => (i * 7919) % 300_001)
		const s = source(vals)
		expect(summaryValue(s, s.rows, F, 'min')).toBe(0)
		expect(summaryValue(s, s.rows, F, 'max')).toBe(vals.reduce((a, b) => Math.max(a, b)))
		expect(summarize(s, s.rows, F, 'min')).toBe('0')
	})
	it('give what Math.min and Math.max give, empty values left out', () => {
		let seed = 3
		const rnd = (m: number) => ((seed = (seed * 16807) % 2147483647), seed % m)
		for (let k = 0; k < 50; k++) {
			const vals = Array.from({ length: 1 + rnd(30) }, () => (rnd(4) ? rnd(2000) - 1000 + rnd(100) / 100 : null))
			const s = source(vals)
			const n = vals.filter((v): v is number => v !== null)
			expect(summaryValue(s, s.rows, F, 'min')).toBe(n.length ? Math.min(...n) : null)
			expect(summaryValue(s, s.rows, F, 'max')).toBe(n.length ? Math.max(...n) : null)
		}
	})
})
