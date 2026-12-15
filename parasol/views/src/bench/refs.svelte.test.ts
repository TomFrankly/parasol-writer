// Ref lookup at a big collection's size: 1,351 artworks and 920 exhibitions joined by 387,803 loans.
// What a label costs (refInfo through a resolver that keeps a name map per kind), what a record's
// copy text costs, and what drawing its longest relation costs with the ref limit (the first 100
// and "Show N more") and without it. Off in the normal run; run it with
//   BENCH=1 npx vitest run packages/views/src/bench/refs.svelte.test.ts
import { describe, it } from 'vitest'
import { render, cleanup } from '@testing-library/svelte'
import CellValue from '../parts/CellValue.svelte'
import { refInfo, setRefLimit, setRefResolver } from '../core/refs'
import { copyValueText } from '../core/commands'
import type { Field } from '../core/model'

function time(label: string, fn: () => void, runs = 5) {
	const out: number[] = []
	for (let i = 0; i < runs; i++) {
		const t = performance.now()
		fn()
		out.push(performance.now() - t)
		cleanup()
	}
	out.sort((a, b) => a - b)
	console.log(`${label.padEnd(52)} median ${out[out.length >> 1].toFixed(2)}ms  [${out.map((x) => x.toFixed(1)).join(' ')}]`)
}

describe.skipIf(!process.env.BENCH)('refs at 1,351 × 920 with 387,803 links', () => {
	it('lookup and drawing', { timeout: 300_000 }, () => {
		const ARTWORKS = 1351
		const EXHIBITIONS = 920
		const LINKS = 387_803
		const names = new Map<string, Map<string, string>>([
			['artwork', new Map(Array.from({ length: ARTWORKS }, (_, i) => [String(i + 1), `Artwork ${i + 1}`]))],
			['exhibition', new Map(Array.from({ length: EXHIBITIONS }, (_, i) => [String(i + 1), `Exhibition ${i + 1}`]))],
			['loan', new Map()],
		])
		// Loans: each an artwork and an exhibition; exhibition 182 gets 7,033 of them.
		const byShow = new Map<number, string[]>()
		let seed = 7
		const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31), seed / 2 ** 31)
		for (let i = 0; i < LINKS; i++) {
			const m = i < 7033 ? 182 : 1 + Math.floor(rnd() * EXHIBITIONS)
			const p = 1 + Math.floor(rnd() * ARTWORKS)
			const id = `loan:${i + 1}`
			names.get('loan')!.set(String(i + 1), `Artwork ${p} · Exhibition ${m}`)
			;(byShow.get(m) ?? byShow.set(m, []).get(m)!).push(id)
		}
		const kindOf = (id: string) => id.slice(0, id.indexOf(':'))
		const rowOf = (id: string) => id.slice(id.indexOf(':') + 1)
		setRefResolver({
			resolve: (id) => {
				const n = names.get(kindOf(id))?.get(rowOf(id))
				return n == null ? null : { name: n, kind: kindOf(id) }
			},
			open: () => {},
			peek: () => ({ kind: 'Loan' }),
		})
		const all = [...byShow.values()].flat()
		time(`refInfo for all ${all.length.toLocaleString()} links`, () => {
			for (const id of all) refInfo(id)
		})
		const biggest = byShow.get(182)!
		const field: Field = { id: 'loans', name: 'Loans', type: 'ref', many: true }
		time(`copy text of exhibition 182's ${biggest.length.toLocaleString()} loans`, () => void copyValueText(biggest, field))
		time(`draw exhibition 182's loans, limit 100`, () => void render(CellValue, { field, value: biggest, wrap: true, row: '182' }))
		setRefLimit(Infinity)
		time(`draw exhibition 182's loans, no limit`, () => void render(CellValue, { field, value: biggest, wrap: true, row: '182' }), 3)
		setRefLimit(100)
		setRefResolver(null)
	})
})
