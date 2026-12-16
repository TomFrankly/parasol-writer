/**
 * Where the time goes: a CPU profile of each slow first open (PERF_PROFILE=slow, PERF_SOURCEMAP=1),
 * its self time summed by source file through the build's source maps. Writes results/profile-<step>.txt.
 */
import { test, type Page } from '@playwright/test'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { SourceMapConsumer } from 'source-map-js'
import { INIT, mod, row, seed, throttle } from './harness'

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

async function profileStep(page: Page, name: string, act: () => Promise<unknown>, settle = 600) {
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

test('profile', async ({ browser }) => {
	const context = await browser.newContext()
	const page = await context.newPage()
	await page.addInitScript(INIT)
	await throttle(context, page)
	await page.goto('/')
	await page.getByTestId('welcome-private').click()
	await page.locator('[data-testid="page"] .ProseMirror').waitFor()
	await seed(page)
	await page.waitForTimeout(1000)
	await page.reload()
	await page.locator('[data-testid="page"] .ProseMirror').waitFor()
	await page.waitForTimeout(4000)
	await profileStep(page, 'open-long-note', () => row(page, 'Long note').click())
	await profileStep(page, 'settings', () => page.getByTestId('settings').click())
	await page.keyboard.press('Escape')
	await page.waitForTimeout(400)
	await profileStep(page, 'command-bar', () => page.keyboard.press(`${mod}+k`))
	await page.keyboard.press('Escape')
	await page.waitForTimeout(400)
	await profileStep(page, 'theme', () => page.getByText('Theme', { exact: true }).click())
	await page.keyboard.press('Escape')
	await page.waitForTimeout(400)
	await profileStep(page, 'theme-again', () => page.getByText('Theme', { exact: true }).click())
	await page.keyboard.press('Escape')
	await page.waitForTimeout(400)
	await profileStep(page, 'history', () => page.getByTestId('side-tabs').getByRole('tab', { name: 'Edit History' }).click())
	await profileStep(page, 'plain-text', () => page.keyboard.press(`${mod}+Alt+s`))
	await page.keyboard.press(`${mod}+Alt+s`)
	await page.waitForTimeout(400)
	await profileStep(page, 'new-note', () => page.keyboard.press(`${mod}+Alt+n`))
	await page.waitForTimeout(600)
	await page.locator('[data-tree-node]:not([data-tree-node^="special:"])').first().click({ button: 'right' })
	await profileStep(page, 'icon-picker', () => page.getByTestId('folder-menu-icon').click(), 1200)
	await context.close()
})
