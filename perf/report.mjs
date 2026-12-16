// node perf/report.mjs before after [profile]: a Markdown table of two runs' medians.
import { readFileSync } from 'node:fs'
const [a, b, profile = 'fast'] = process.argv.slice(2)
const read = (l) => JSON.parse(readFileSync(new URL(`results/${l}-${profile}.json`, import.meta.url)))
const A = read(a)
const B = read(b)
console.log(`| Interaction (${profile}) | Before | After | Longest task before → after |`)
console.log('| --- | ---: | ---: | ---: |')
for (const k of Object.keys(A)) {
	const x = A[k]
	const y = B[k] ?? { ms: NaN, longest: NaN }
	console.log(`| ${k} | ${x.ms} ms | ${y.ms} ms | ${x.longest} → ${y.longest} ms |`)
}
