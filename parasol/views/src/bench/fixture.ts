/**
 * The rows the pipeline benches run over: the catalog's `#/perf` fixture (apps/catalog/src/Perf.svelte),
 * a name, a number, two choice fields, six stats, a date and a box, made the same on every run.
 */
import type { Field } from '../core/model'
import type { Hue } from '@parasolui/tokens/hues'
import type { MemoryRow } from '../sources/memory.svelte'

const TYPES = ['grass', 'fire', 'water', 'bug', 'normal', 'poison', 'electric', 'ground', 'fairy', 'fighting', 'psychic', 'rock', 'ghost', 'ice', 'dragon', 'dark', 'steel', 'flying']
const HUES: Hue[] = ['green', 'orange', 'blue', 'lime', 'gray', 'violet', 'yellow', 'brown', 'pink', 'red', 'purple', 'slate', 'indigo', 'cyan', 'teal', 'gray', 'slate', 'sky']
const STATS = ['HP', 'Attack', 'Defense', 'Sp. Atk', 'Sp. Def', 'Speed']

export const FIELDS: Field[] = [
	{ id: 'name', name: 'Name', type: 'text', primary: true },
	{ id: 'no', name: 'No.', type: 'number' },
	{ id: 'type', name: 'Type', type: 'multi', options: TYPES.map((t, i) => ({ id: t, label: t[0].toUpperCase() + t.slice(1), hue: HUES[i] })) },
	{ id: 'gen', name: 'Generation', type: 'choice', options: [1, 2, 3, 4, 5].map((g) => ({ id: `g${g}`, label: `Gen ${g}` })) },
	...STATS.map((s, i): Field => ({ id: `s${i}`, name: s, type: 'number' })),
	{ id: 'seen', name: 'Seen', type: 'date' },
	{ id: 'caught', name: 'Caught', type: 'checkbox' },
]

export function makeRows(n: number): MemoryRow[] {
	let seed = 7
	const rnd = (m: number) => ((seed = (seed * 16807) % 2147483647), seed % m)
	return Array.from({ length: n }, (_, i) => ({
		id: `p${i + 1}`,
		values: {
			name: `Mon ${i + 1}`,
			no: i + 1,
			type: [TYPES[rnd(18)], ...(rnd(2) ? [TYPES[rnd(18)]] : [])].filter((t, j, a) => a.indexOf(t) === j),
			gen: `g${1 + Math.floor((i * 5) / n)}`,
			...Object.fromEntries(STATS.map((_, j) => [`s${j}`, 20 + rnd(130)])),
			seen: `2026-${String(1 + rnd(12)).padStart(2, '0')}-${String(1 + rnd(28)).padStart(2, '0')}`,
			caught: rnd(3) === 0,
		},
	}))
}
