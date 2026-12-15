import { flushSync } from 'svelte'
import { describe, expect, it } from 'vitest'
import { ReactiveTree } from './tree.svelte'

describe('the reactive tree in Svelte', () => {
	it('re-runs deriveds and effects that read it when it changes', () => {
		const t = new ReactiveTree([{ id: 'a', parent: null, order: 'V', kind: 'page', title: 'A' }])
		const seen: string[] = []
		const stop = $effect.root(() => {
			const kids = $derived(t.children(null).map((n) => n.title).join(','))
			const title = $derived(t.get('a')?.title)
			$effect(() => void seen.push(`${kids}|${title}`))
		})
		flushSync()
		t.rename('a', 'Apple')
		flushSync()
		t.create({ id: 'b', kind: 'page', title: 'B' })
		flushSync()
		t.trash('a')
		flushSync()
		expect(seen).toEqual(['A|A', 'Apple|Apple', 'Apple,B|Apple', 'B|Apple'])
		stop()
	})

	it('loads lazily inside a derived without writing state there, and re-runs when the load lands', async () => {
		const t = new ReactiveTree([], {
			fetch: (parent) => (parent === null ? [{ id: 'a', parent: null, order: 'a0', kind: 'page', title: 'A' }] : []),
			fetchNode: (id) => Promise.resolve(id === 'b' ? [{ id: 'b', parent: 'a', order: 'a0', kind: 'page', title: 'B' }] : []),
		})
		const seen: string[] = []
		const stop = $effect.root(() => {
			const kids = $derived(t.children(null).map((n) => n.title).join(','))
			const b = $derived(t.get('b')?.title ?? '-')
			$effect(() => void seen.push(`${kids}|${b}`))
		})
		flushSync()
		await new Promise((r) => setTimeout(r, 0))
		flushSync()
		expect(seen.at(0)).toBe('A|-')
		expect(seen.at(-1)).toBe('A|B')
		stop()
	})

	it('re-runs only the reads a change touches', () => {
		const n = (id: string, parent: string | null, title = id) => ({ id, parent, order: 'V', kind: 'page', title })
		const t = new ReactiveTree([n('a', null), n('b', null), n('a1', 'a'), n('b1', 'b')])
		const runs = { top: 0, a: 0, b: 0, path: 0 }
		const stop = $effect.root(() => {
			$effect(() => void (t.children(null), runs.top++))
			$effect(() => void (t.children('a'), runs.a++))
			$effect(() => void (t.children('b'), runs.b++))
			$effect(() => void (t.path('a1'), runs.path++))
		})
		flushSync()
		expect(runs).toEqual({ top: 1, a: 1, b: 1, path: 1 })
		// A rename inside B touches B's children only.
		t.rename('b1', 'B one')
		flushSync()
		expect(runs).toEqual({ top: 1, a: 1, b: 2, path: 1 })
		// A move from B to A touches both, not the top level.
		t.move('b1', 'a')
		flushSync()
		expect(runs).toEqual({ top: 1, a: 2, b: 3, path: 1 })
		// Renaming A changes the path to a1 (and A's own list, which reads A).
		t.rename('a', 'Apple')
		flushSync()
		expect(runs.path).toBe(2)
		expect(runs.top).toBe(2)
		// A sync's remove leaves what was inside where it was.
		t.remove(['a'])
		flushSync()
		expect(t.children(null).map((x) => x.id)).toEqual(['b'])
		expect(t.get('a1')?.parent).toBe('a')
		// load re-runs everything.
		t.load([n('c', null)])
		flushSync()
		expect(runs.b).toBe(4)
		expect(t.children(null).map((x) => x.id)).toEqual(['c'])
		stop()
	})
})
