// A page opening in a side pane is drawn in steps (a side peek opened at a low frame
// rate): the shell and the top of its list at once, the rest once the pane's width has
// eased, then the text. At rest everything is drawn, as before.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushSync } from 'svelte'
import { Staged } from './staged.svelte'

const frame = () => new Promise((r) => setTimeout(r, 5))
async function until(ok: () => boolean, max = 200) {
	for (let i = 0; i < max && !ok(); i++) await frame()
}

beforeEach(() => {
	vi.stubGlobal('requestAnimationFrame', (f: FrameRequestCallback) => setTimeout(() => f(performance.now()), 1) as unknown as number)
	vi.stubGlobal('cancelAnimationFrame', (n: number) => clearTimeout(n))
})
afterEach(() => vi.unstubAllGlobals())

function make(weights: number[], o: { easing?: boolean; first?: number } = {}) {
	let key = $state('a')
	let list = $state(weights)
	let easing = $state(!!o.easing)
	let staged!: Staged
	const stop = $effect.root(() => {
		staged = new Staged(() => key, () => list, { first: o.first ?? 60, lead: 10, wait: () => easing })
	})
	flushSync()
	return {
		staged,
		stop,
		setKey: (k: string) => ((key = k), flushSync()),
		setList: (l: number[]) => ((list = l), flushSync()),
		setEasing: (e: boolean) => ((easing = e), flushSync()),
	}
}

describe('Staged', () => {
	it('draws a short list and its text at once, as without steps', () => {
		const s = make([1, 2, 3])
		expect(s.staged.count).toBe(3)
		expect(s.staged.done).toBe(true)
		s.stop()
	})

	it('draws the top of a long list at once and the rest in later steps, then the text', async () => {
		const s = make([3, 3, 3, 50, 50, 50])
		expect(s.staged.count).toBe(3)
		expect(s.staged.done).toBe(false)
		await until(() => s.staged.done)
		expect(s.staged.count).toBe(6)
		expect(s.staged.done).toBe(true)
		s.stop()
	})

	it('finish() draws everything at once, mid-ease too (Enter in the title needs the text there)', () => {
		const s = make([3, 3, 3, 50, 50, 50], { easing: true })
		expect(s.staged.done).toBe(false)
		s.staged.finish()
		expect(s.staged.count).toBe(6)
		expect(s.staged.done).toBe(true)
		s.stop()
	})

	it('draws a short page whole while the pane eases', () => {
		const s = make([1, 1, 1], { easing: true })
		expect(s.staged.count).toBe(3)
		expect(s.staged.done).toBe(true)
		s.stop()
	})

	it('holds the steps of a long list until the ease ends', async () => {
		const s = make([5, 5, 50, 50], { easing: true })
		expect(s.staged.count).toBe(2)
		await frame()
		await frame()
		expect(s.staged.count).toBe(2)
		s.setEasing(false)
		await until(() => s.staged.done)
		expect(s.staged.count).toBe(4)
		s.stop()
	})

	it('starts over for another key, and shows items added after it finished', async () => {
		const s = make([5, 5, 50, 50])
		await until(() => s.staged.done)
		s.setList([5, 5, 50, 50, 1])
		expect(s.staged.count).toBe(5)
		s.setKey('b')
		expect(s.staged.count).toBe(2)
		expect(s.staged.done).toBe(false)
		await until(() => s.staged.done)
		expect(s.staged.count).toBe(5)
		s.stop()
	})
})
