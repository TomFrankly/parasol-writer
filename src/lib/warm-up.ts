/**
 * The parts Writer loads on first use, fetched and run a moment after the first note has drawn,
 * one at a time while the browser is idle, so the first Settings, side pane tab, icon picker or
 * Plain Text Mode opens at once instead of waiting on the network (and the code's first run).
 *
 * Not from the Welcome screen: running a part takes the main thread for a moment, and the first
 * click there shouldn't wait on it. The pause before the first part and between parts leaves room
 * for what someone does as a note opens.
 *
 * In the order someone is likely to reach for them. Each import is the same module the app opens
 * later, so the later import finds it loaded. One that fails is left for its first use to retry.
 */

const PARTS: (() => Promise<unknown>)[] = [
	() => import('../Settings.svelte'),
	() => import('../plugins/info/InfoTab.svelte'),
	() => import('../plugins/history/HistoryTab.svelte'),
	() => import('@iconify-json/lucide/icons.json'),
	() => import('@parasolui/ui/paper'),
	() => import('@parasolui/editor/source'),
]

type IdleWindow = Window & { requestIdleCallback?: (run: () => void, o?: { timeout: number }) => number }
const idle = (run: () => void) => {
	const w = window as IdleWindow
	if (w.requestIdleCallback) w.requestIdleCallback(run, { timeout: 2000 })
	else setTimeout(run, 50)
}

/** After the first note draws, before the first part (ms); and between parts. */
const START_MS = 1500
const GAP_MS = 200

let started = false

/**
 * Starts the warm-up once, as the first note draws (later calls do nothing). Only in the built app: in dev each import
 * makes the dev server compile it, which slows the page it was meant to help. Data Saver skips it
 * too: each part loads on first use.
 */
export function warmUp(): void {
	if (started || typeof window === 'undefined' || import.meta.env.DEV) return
	started = true
	if ((navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData) return
	const next = (i: number) => {
		if (i >= PARTS.length) return
		idle(() => void PARTS[i]().catch(() => {}).finally(() => setTimeout(() => next(i + 1), GAP_MS)))
	}
	setTimeout(() => next(0), START_MS)
}
