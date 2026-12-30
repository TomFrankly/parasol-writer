// Focus mode for the window gives back only what it hid.
import { afterEach, describe, expect, it } from 'vitest'
import { flushSync } from 'svelte'
import type { SidebarMode } from '../../desktop/sidebar'
import { focusWindow, sidebarAfterFocus } from './focus-window.svelte'
import { writingModes } from './setting.svelte'

describe('sidebarAfterFocus', () => {
	it('left alone in Focus, the sidebar comes back as it was', () => {
		expect(sidebarAfterFocus('open', 'hidden')).toBe('open')
		expect(sidebarAfterFocus('rail', 'hidden')).toBe('rail')
	})
	it('opened or folded while in Focus, that choice stands', () => {
		expect(sidebarAfterFocus('rail', 'open')).toBe('open')
		expect(sidebarAfterFocus('open', 'rail')).toBe('rail')
	})
})

describe('focusWindow', () => {
	let stop = () => {}
	afterEach(() => {
		writingModes.focus = false
		flushSync()
		stop()
	})
	function start() {
		const s = $state({ mode: 'open' as SidebarMode, changes: [] as boolean[] })
		stop = $effect.root(() => focusWindow({ sidebar: { get: () => s.mode, set: (m) => (s.mode = m) }, onchange: (on) => s.changes.push(on) }))
		flushSync()
		return s
	}

	it('hides the sidebar while Focus mode is on and gives it back after', () => {
		const s = start()
		writingModes.focus = true
		flushSync()
		expect(s.mode).toBe('hidden')
		writingModes.focus = false
		flushSync()
		expect(s.mode).toBe('open')
		expect(s.changes).toEqual([true, false])
	})

	it.each(['open', 'rail'] as const)('a sidebar shown (%s) during Focus ends it, and stays as it was shown', (mode) => {
		const s = start()
		s.mode = mode === 'open' ? 'rail' : 'open'
		writingModes.focus = true
		flushSync()
		expect(s.mode).toBe('hidden')
		s.mode = mode
		flushSync()
		expect(writingModes.focus).toBe(false)
		expect(s.mode).toBe(mode)
		expect(s.changes).toEqual([true, false])
	})

	it('hiding the sidebar as Focus starts, or again after it was shown, does not end it', () => {
		const s = start()
		for (let i = 0; i < 2; i++) {
			writingModes.focus = true
			flushSync()
			expect(writingModes.focus).toBe(true)
			expect(s.mode).toBe('hidden')
			s.mode = 'open'
			flushSync()
		}
		expect(s.changes).toEqual([true, false, true, false])
	})
})
