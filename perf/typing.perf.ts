/**
 * Typing in a big workspace (40 folders, 500 notes): what each save costs outside the editor.
 * Counts the storage calls made (folders listed, files read) and the DOM changes outside the
 * editor while typing, with the long tasks and the slowest key-to-frame. A save should touch the
 * one note it writes and its row, whatever the size of the workspace.
 * PERF_NOTES / PERF_FOLDERS change the size. Writes results/typing-<label>-<profile>.json.
 */
import { test } from '@playwright/test'
import { mkdirSync, writeFileSync } from 'node:fs'
import { profileStep } from './cpu'
import { INIT, LABEL, PROFILE, throttle } from './harness'

const FOLDERS = Number(process.env.PERF_FOLDERS ?? 40)
const NOTES = Number(process.env.PERF_NOTES ?? 500)

test('typing in a big workspace', async ({ browser }) => {
	const context = await browser.newContext()
	const page = await context.newPage()
	await page.addInitScript(INIT)
	await page.addInitScript(() => {
		const calls: Record<string, number> = {}
		;(globalThis as unknown as { __calls: Record<string, number> }).__calls = calls
		const count = (proto: object, name: string) => {
			const was = (proto as Record<string, unknown>)[name] as (...a: unknown[]) => unknown
			if (typeof was !== 'function') return
			;(proto as Record<string, unknown>)[name] = function (this: unknown, ...a: unknown[]) {
				calls[name] = (calls[name] ?? 0) + 1
				return was.apply(this, a)
			}
		}
		const D = globalThis.FileSystemDirectoryHandle?.prototype
		const F = globalThis.FileSystemFileHandle?.prototype
		if (D) for (const n of ['values', 'entries', 'keys', 'getDirectoryHandle', 'getFileHandle', 'removeEntry']) count(D, n)
		if (F) for (const n of ['getFile', 'createWritable']) count(F, n)
	})
	await throttle(context, page)
	await page.goto('/')
	await page.getByTestId('welcome-private').click()
	await page.locator('[data-testid="page"] .ProseMirror').waitFor()
	await page.evaluate(
		async ([folders, notes]) => {
			const root = await (await navigator.storage.getDirectory()).getDirectoryHandle('Notes', { create: true })
			const put = async (dir: FileSystemDirectoryHandle, name: string, data: string) => {
				const w = await (await dir.getFileHandle(name, { create: true })).createWritable()
				await w.write(data)
				await w.close()
			}
			const dirs: FileSystemDirectoryHandle[] = []
			for (let f = 0; f < folders; f++) dirs.push(await root.getDirectoryHandle(`Folder ${f + 1}`, { create: true }))
			for (let i = 0; i < notes; i++) {
				const body = Array.from({ length: 8 }, (_, k) => `Line ${k + 1} of note ${i + 1}, with a few words to make it a real paragraph.`).join('\n\n')
				await put(dirs[i % folders], `Note ${i + 1}.md`, `---\ntags: [t${i % 7}]\n---\n${body}\n`)
			}
			await put(root, 'Typing here.md', 'Start.\n')
		},
		[FOLDERS, NOTES] as const,
	)
	await page.reload()
	await page.locator('[data-testid="page"] .ProseMirror').waitFor()
	await page.waitForTimeout(4000)
	await page.getByTestId('note').filter({ hasText: 'Typing here' }).first().click()
	await page.locator('[data-testid="page"] .ProseMirror').filter({ hasText: 'Start.' }).waitFor()
	await page.waitForTimeout(3000)
	await page.locator('[data-testid="page"] .ProseMirror p').last().click()
	await page.keyboard.press('End')
	await page.waitForTimeout(1500)

	await page.evaluate(() => {
		const g = globalThis as unknown as { __calls: Record<string, number>; __mut: number; __mutNodes: Record<string, number>; __lt: number[]; __keys: number[]; __mo: MutationObserver }
		for (const k of Object.keys(g.__calls)) delete g.__calls[k]
		g.__mut = 0
		g.__mutNodes = {}
		g.__lt = []
		g.__keys = []
		const editor = document.querySelector('[data-testid="page"] .ProseMirror')!
		g.__mo = new MutationObserver((list) => {
			for (const m of list) {
				const t = m.target as Element
				if (editor.contains(t)) continue
				g.__mut++
				const where = (t.closest?.('[data-testid]') ?? t.parentElement?.closest('[data-testid]'))?.getAttribute('data-testid') ?? t.nodeName
				g.__mutNodes[where] = (g.__mutNodes[where] ?? 0) + 1
			}
		})
		g.__mo.observe(document.body, { subtree: true, childList: true, attributes: true, characterData: true })
		new PerformanceObserver((l) => {
			for (const e of l.getEntries()) g.__lt.push(e.duration)
		}).observe({ type: 'longtask' })
		document.addEventListener(
			'keydown',
			() => {
				const t = performance.now()
				requestAnimationFrame(() => setTimeout(() => g.__keys.push(performance.now() - t)))
			},
			true,
		)
	})
	const text = 'The quick brown fox jumps over the lazy dog, again and again. '
	for (const ch of text) {
		await page.keyboard.type(ch)
		await page.waitForTimeout(90)
	}
	await page.waitForTimeout(3000)
	const out = await page.evaluate(() => {
		const g = globalThis as unknown as { __calls: Record<string, number>; __mut: number; __mutNodes: Record<string, number>; __lt: number[]; __keys: number[]; __mo: MutationObserver }
		g.__mo.disconnect()
		const keys = [...g.__keys].sort((a, b) => a - b)
		return {
			keys: keys.length,
			calls: { ...g.__calls },
			mutationsOutsideEditor: g.__mut,
			where: Object.fromEntries(Object.entries(g.__mutNodes).sort((a, b) => b[1] - a[1]).slice(0, 8)),
			longTasks: g.__lt.length,
			longTaskMs: Math.round(g.__lt.reduce((a, b) => a + b, 0)),
			longestTask: Math.round(Math.max(0, ...g.__lt)),
			keyMedian: Math.round(keys[Math.floor(keys.length / 2)]),
			keyP95: Math.round(keys[Math.floor(keys.length * 0.95)]),
			keyMax: Math.round(keys[keys.length - 1]),
		}
	})
	// A file action (New Note) and coming back to the window: what each reads, and how long until
	// the list has settled (no storage call for 500 ms).
	const settle = async (act: () => Promise<unknown>) => {
		await page.evaluate(() => {
			const g = globalThis as unknown as { __calls: Record<string, number>; __lt: number[] }
			for (const k of Object.keys(g.__calls)) delete g.__calls[k]
			g.__lt = []
		})
		const t0 = Date.now()
		await act()
		let last = -1
		let quietSince = Date.now()
		for (;;) {
			const n = await page.evaluate(() => Object.values((globalThis as unknown as { __calls: Record<string, number> }).__calls).reduce((a, b) => a + b, 0))
			if (n !== last) {
				last = n
				quietSince = Date.now()
			} else if (Date.now() - quietSince > 500) break
			await page.waitForTimeout(50)
		}
		return page.evaluate((ms) => {
			const g = globalThis as unknown as { __calls: Record<string, number>; __lt: number[] }
			return { settledMs: ms, calls: { ...g.__calls }, longTaskMs: Math.round(g.__lt.reduce((a, b) => a + b, 0)), longestTask: Math.round(Math.max(0, ...g.__lt)) }
		}, quietSince - t0)
	}
	if (process.env.PERF_SOURCEMAP) {
		await profileStep(page, 'typing-new-note', () => page.keyboard.press(`${process.platform === 'darwin' ? 'Meta' : 'Control'}+Alt+n`), 1500)
		await page.waitForTimeout(500)
	}
	const newNote = await settle(() => page.keyboard.press(`${process.platform === 'darwin' ? 'Meta' : 'Control'}+Alt+n`))
	await page.waitForTimeout(500)
	const comeBack = await settle(() => page.evaluate(() => window.dispatchEvent(new Event('focus'))))
	Object.assign(out, { newNote, comeBack })
	console.log(JSON.stringify(out, null, 1))
	mkdirSync(new URL('./results', import.meta.url), { recursive: true })
	writeFileSync(new URL(`./results/typing-${LABEL}-${PROFILE}.json`, import.meta.url), JSON.stringify({ folders: FOLDERS, notes: NOTES, ...out }, null, 1))
	await context.close()
})
