/** What the browser restyles and lays out on one interaction (PERF_STEP): its trace's style and layout passes. */
import { test } from '@playwright/test'
import { writeFileSync } from 'node:fs'
import { INIT, mod, row, seed, throttle } from './harness'

type Ev = { name: string; ph: string; dur?: number; ts: number; args?: { elementCount?: number; beginData?: { dirtyObjects?: number; totalObjects?: number; stackTrace?: { url: string; functionName: string; lineNumber: number }[] }; data?: { stackTrace?: unknown } } }

test('trace', async ({ browser }) => {
	const context = await browser.newContext()
	const page = await context.newPage()
	await page.addInitScript(INIT)
	await throttle(context, page)
	await page.goto('/')
	await page.getByTestId('welcome-private').click()
	await page.locator('[data-testid="page"] .ProseMirror').waitFor()
	await seed(page)
	await page.waitForTimeout(800)
	await page.reload()
	await page.locator('[data-testid="page"] .ProseMirror').waitFor()
	await page.waitForTimeout(4000)
	const steps: Record<string, () => Promise<unknown>> = {
		'command-bar': () => page.keyboard.press(`${mod}+k`),
		settings: () => page.getByTestId('settings').click(),
		theme: () => page.getByText('Theme', { exact: true }).click(),
		'long-note': () => row(page, 'Long note').click(),
	}
	const step = process.env.PERF_STEP ?? 'command-bar'
	await browser.startTracing(page, { categories: ['devtools.timeline', 'disabled-by-default-devtools.timeline', 'disabled-by-default-devtools.timeline.stack'] })
	await steps[step]()
	await page.waitForTimeout(600)
	const buf = await browser.stopTracing()
	const events = (JSON.parse(buf.toString()).traceEvents as Ev[]).filter((e) => e.ph === 'X' && e.dur && e.dur > 2000 && ['UpdateLayoutTree', 'Layout', 'Paint', 'PrePaint', 'Layerize', 'FunctionCall', 'EvaluateScript', 'RunTask', 'ParseHTML', 'ScheduleStyleRecalculation'].includes(e.name))
	const t0 = events[0]?.ts ?? 0
	const lines = events
		.filter((e) => e.name !== 'RunTask')
		.map((e) => {
			const a = e.args ?? {}
			const extra = e.name === 'UpdateLayoutTree' ? `elements ${a.elementCount}` : e.name === 'Layout' ? `dirty ${a.beginData?.dirtyObjects}/${a.beginData?.totalObjects}` : ''
			const st = (a.beginData?.stackTrace ?? [])[0]
			return `${((e.ts - t0) / 1000).toFixed(1).padStart(7)}  ${(e.dur! / 1000).toFixed(1).padStart(6)} ms  ${e.name.padEnd(18)} ${extra} ${st ? `← ${st.functionName}@${st.url.replace(/.*\//, '')}:${st.lineNumber}` : ''}`
		})
	writeFileSync(`results/trace-${step}.txt`, lines.join('\n'))
	console.log(lines.join('\n'))
	await context.close()
})
