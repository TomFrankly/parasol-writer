// The format bar's visible area is read on first use, not as the bar mounts: reading
// the visual viewport then forces the first layout of a long page early.
import { afterEach, describe, expect, it } from 'vitest'
import { flushSync } from 'svelte'
import { visibleArea } from './touch-dock.svelte'

const original = Object.getOwnPropertyDescriptor(window, 'visualViewport')
afterEach(() => {
	if (original) Object.defineProperty(window, 'visualViewport', original)
	else delete (window as { visualViewport?: unknown }).visualViewport
})

describe('visibleArea', () => {
	it('reads the visual viewport only when asked, and follows it after that', () => {
		let reads = 0
		const vv = Object.assign(new EventTarget(), { offsetLeft: 0, offsetTop: 0, width: 400, height: 800 })
		for (const key of ['width', 'height'] as const) {
			let v = vv[key]
			Object.defineProperty(vv, key, {
				get: () => (reads++, v),
				set: (n: number) => (v = n),
			})
		}
		Object.defineProperty(window, 'visualViewport', { configurable: true, value: vv })
		let area: ReturnType<typeof visibleArea> | undefined
		const stop = $effect.root(() => {
			area = visibleArea()
		})
		flushSync()
		expect(reads).toBe(0)
		expect(area!.current.height).toBe(800)
		expect(reads).toBeGreaterThan(0)
		vv.height = 500
		vv.dispatchEvent(new Event('resize'))
		expect(area!.current.height).toBe(500)
		stop()
	})

	it('follows the window only while `active` says so, and starts when it turns on', () => {
		const vv = Object.assign(new EventTarget(), { offsetLeft: 0, offsetTop: 0, width: 400, height: 800 })
		const added: string[] = []
		const add = vv.addEventListener.bind(vv)
		vv.addEventListener = (type: string, ...rest: [EventListenerOrEventListenerObject | null, (boolean | AddEventListenerOptions)?]) => (added.push(type), add(type, ...rest))
		Object.defineProperty(window, 'visualViewport', { configurable: true, value: vv })
		let docked = $state(false)
		const stop = $effect.root(() => {
			visibleArea(() => docked)
		})
		flushSync()
		expect(added).toEqual([])
		docked = true
		flushSync()
		expect(added).toEqual(['resize', 'scroll'])
		stop()
	})
})
