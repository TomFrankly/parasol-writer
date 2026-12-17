/** CPU profiles mapped through the build's source maps (PERF_SOURCEMAP=1): self time by source file and function. */
import type { Page } from '@playwright/test'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { SourceMapConsumer } from 'source-map-js'

type Frame = { url: string; lineNumber: number; columnNumber: number; functionName: string }
type ProfileNode = { id: number; callFrame: Frame }
type Profile = { nodes: ProfileNode[]; samples: number[]; timeDeltas: number[] }

const maps = new Map<string, SourceMapConsumer | null>()
function mapFor(url: string) {
	if (!maps.has(url)) {
		const m = url.match(/\/assets\/([^/?#]+\.js)/)
		try {
			maps.set(url, m ? new SourceMapConsumer(JSON.parse(readFileSync(`../dist-perf/assets/${m[1]}.map`, 'utf8'))) : null)
		} catch {
			maps.set(url, null)
		}
	}
	return maps.get(url)
}
function where(f: Frame): string {
	if (!f.url) return f.functionName || '(native)'
	const m = mapFor(f.url)
	if (!m) return f.url.replace(/.*\//, '')
	const pos = m.originalPositionFor({ line: f.lineNumber + 1, column: f.columnNumber })
	const src = (pos.source ?? '?').replace(/.*worktrees\/perf\//, '').replace(/^(\.\.\/)+/, '').replace(/.*node_modules\//, '')
	return `${src}${pos.name ? ` ${pos.name}` : ''}`
}

function summarize(p: Profile, byName = false): string {
	const nodes = new Map(p.nodes.map((n) => [n.id, n]))
	const self = new Map<string, number>()
	p.samples.forEach((id, i) => {
		const n = nodes.get(id)!
		let key = where(n.callFrame)
		if (!byName) key = key.split(' ')[0]
		self.set(key, (self.get(key) ?? 0) + p.timeDeltas[i] / 1000)
	})
	const total = [...self.values()].reduce((a, b) => a + b, 0)
	return [`total ${total.toFixed(0)} ms`, ...[...self.entries()].sort((a, b) => b[1] - a[1]).slice(0, 30).map(([k, v]) => `${v.toFixed(1).padStart(7)} ms  ${k}`)].join('\n')
}

export async function profileStep(page: Page, name: string, act: () => Promise<unknown>, settle = 600) {
	const cdp = await page.context().newCDPSession(page)
	await cdp.send('Profiler.enable')
	await cdp.send('Profiler.setSamplingInterval', { interval: 100 })
	await cdp.send('Profiler.start')
	await act()
	await page.waitForTimeout(settle)
	const { profile } = (await cdp.send('Profiler.stop')) as { profile: Profile }
	mkdirSync('results', { recursive: true })
	writeFileSync(`results/profile-${name}.txt`, `${summarize(profile)}\n\n--- by function ---\n${summarize(profile, true)}\n`)
	await cdp.detach()
}
