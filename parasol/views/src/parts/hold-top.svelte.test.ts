// windowWhileFilling: a layout draws near the screen while rows come in parts, then lets the rest
// out a step a frame, each step sized from what a frame costs with no step and what each px adds, so
// no frame of it is long on a slow machine (where a frame costs much before any row) and a fast one
// is done in a few frames.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { flushSync } from 'svelte'
import { windowWhileFilling } from './hold-top.svelte'
import type { ViewModel } from '../view-model.svelte'

afterEach(() => vi.unstubAllGlobals())

/**
 * Lets a layout out on a machine where a frame costs `fixed` ms before any row (the layout's own
 * style, layout and paint) and drawing each px past the screen `perPx` more, a frame at least 16.7
 * ms apart: how long each frame that drew a step took, and how far past the screen it drew at the
 * end (null: the window's own overscan again).
 */
function letOut(fixed: number, perPx: number, win: { count: number; threshold: number; overscan: number; all?: (margin: number) => boolean; cost?: (from: number, to: number) => number }) {
	let pending: FrameRequestCallback | null = null
	vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => ((pending = cb), 1))
	vi.stubGlobal('cancelAnimationFrame', (): void => void (pending = null))
	let filling = $state(true)
	const vm = { get filling() { return filling } } as ViewModel
	let margin = 200
	const frames: number[] = []
	let over: { windowed: () => boolean; overscan: () => number | null } | null = null
	const stop = $effect.root(() => {
		over = windowWhileFilling(() => vm, () => ({
			count: win.count,
			threshold: win.threshold,
			overscan: win.overscan,
			get range() {
				return win.all?.(margin) ? { start: 0, end: win.count, top: 0, bottom: 0 } : { start: 10, end: 40, top: 0, bottom: 0 }
			},
		}))
	})
	flushSync()
	expect(over!.overscan()).toBe(200)
	filling = false
	flushSync()
	let now = 1000
	for (let i = 0; pending && i < 200; i++) {
		const cb: FrameRequestCallback = pending
		pending = null
		cb(now)
		flushSync()
		const drawn = over!.overscan() ?? win.overscan
		// This frame drew the px past the screen it added, on each side, past what any frame costs.
		const added = win.cost ? win.cost(margin, drawn) : 2 * Math.max(0, drawn - margin) * perPx
		const took = Math.max(16.7, fixed + added)
		margin = drawn
		if (added > 0) frames.push(took)
		now += took
	}
	const end = { frames, overscan: over!.overscan(), windowed: over!.windowed() }
	stop()
	return end
}

describe('windowWhileFilling', () => {
	it('draws 200 px past the screen while rows come, then lets the rest out in frames of about 30 ms on a slow machine', () => {
		const { frames, overscan, windowed } = letOut(10, 0.2, { count: 5000, threshold: 150, overscan: 600 })
		expect(overscan).toBeNull()
		expect(windowed).toBe(false)
		// The first step (40 px) is sized before any frame says what a px costs: 26 ms. Every one after
		// to about 30 ms, the frame's own 10 ms with it. (A frame with no step takes the 16.7 ms between
		// frames, not 10, so the steps after it run a little over.)
		expect(frames[0]).toBeCloseTo(26, 0)
		for (const f of frames.slice(1)) expect(f).toBeLessThanOrEqual(34)
		// 400 px on each side at 0.2 ms a px: 160 ms of steps, at most 20 a frame.
		expect(frames.length).toBeGreaterThanOrEqual(7)
	})

	it('adds about 12 ms a frame where a frame costs the budget before any row, and so stays under a long task', () => {
		const { frames, overscan } = letOut(35, 0.05, { count: 5000, threshold: 150, overscan: 600 })
		expect(overscan).toBeNull()
		// 35 ms, and steps of 120 px on each side at 0.05 ms a px: 47 ms (the last step may be less).
		for (const f of frames.slice(1)) expect(f).toBeLessThanOrEqual(47)
		for (const f of frames) expect(f).toBeLessThan(50)
	})

	it('stays under a long task where items cost a lot and come in whole cards (a board on a slow CPU)', () => {
		// Six columns of 120 px cards, each 8 ms to make, the columns' edges 20 px apart; 25 ms a frame
		// before any card. A step crosses no card's edge, or several.
		const edges = (m: number) => Array.from({ length: 6 }, (_, c) => Math.floor((m + c * 20) / 120)).reduce((a, b) => a + b, 0)
		const { frames, overscan } = letOut(25, 0, {
			count: 5000,
			threshold: 150,
			overscan: 600,
			cost: (from, to) => 2 * 8 * (edges(to) - edges(from)),
		})
		expect(overscan).toBeNull()
		for (const f of frames) expect(f).toBeLessThan(75)
		// Most frames add no more than a card or two on each side.
		expect(frames.filter((f) => f >= 50).length).toBeLessThanOrEqual(Math.ceil(frames.length / 4))
	})

	it('takes big steps where a px costs little, whatever a frame costs', () => {
		const { frames } = letOut(27, 0.001, { count: 5000, threshold: 150, overscan: 600 })
		// Past the first step (40 px), each is as many px as fit in the 12 ms a step may add, at most
		// four times the last: 160, then the 200 px left. (Timed by the whole frame alone, 27 ms of it before any row,
		// each step was a tenth more than the last: four frames.)
		expect(frames.length).toBeLessThanOrEqual(3)
		for (const f of frames) expect(f).toBeLessThanOrEqual(32)
	})

	it('is done in a few frames on a fast machine', () => {
		const { frames, overscan } = letOut(0, 0.01, { count: 5000, threshold: 150, overscan: 600 })
		expect(overscan).toBeNull()
		expect(frames.length).toBeLessThanOrEqual(3)
	})

	it('lets a short layout out until it draws every item, then stops being windowed', () => {
		const { frames, overscan, windowed } = letOut(10, 0.2, { count: 50, threshold: 150, overscan: 600, all: (m) => m >= 1500 })
		expect(windowed).toBe(false)
		expect(overscan).toBeNull()
		for (const f of frames.slice(1)) expect(f).toBeLessThanOrEqual(34)
	})
})
