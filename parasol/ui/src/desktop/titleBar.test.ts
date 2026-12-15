// A native title bar (flourish 92): DesktopShell's titleBar draws a strip that drags the window,
// keeps room for the traffic lights, and dims while the window doesn't have focus.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render } from '@testing-library/svelte'
import { createRawSnippet, flushSync } from 'svelte'
import DesktopShell from './DesktopShell.svelte'
import css from './DesktopShell.svelte?raw'

const text = (t: string) => createRawSnippet(() => ({ render: () => `<span>${t}</span>` }))

afterEach(() => {
	vi.restoreAllMocks()
	cleanup()
})

const shell = () => document.querySelector<HTMLElement>('.parasol-desktop-shell')!

describe('DesktopShell title bar', () => {
	it('has no bar unless asked', () => {
		render(DesktopShell, { children: text('page') })
		expect(document.querySelector('.parasol-titlebar')).toBeNull()
		expect(shell().hasAttribute('data-title-bar')).toBe(false)
	})

	it('draws the bar with its middle, and room for the traffic lights', () => {
		render(DesktopShell, { titleBar: text('Untitled'), children: text('page') })
		const bar = document.querySelector<HTMLElement>('.parasol-titlebar')!
		expect(bar.textContent).toBe('Untitled')
		expect(bar.hasAttribute('data-traffic-lights')).toBe(true)
		cleanup()
		render(DesktopShell, { titleBar: true, trafficLights: false, children: text('page') })
		expect(document.querySelector('.parasol-titlebar')!.hasAttribute('data-traffic-lights')).toBe(false)
	})

	it('marks the window inactive while another one has focus', () => {
		let focused = true
		vi.spyOn(document, 'hasFocus').mockImplementation(() => focused)
		render(DesktopShell, { titleBar: true, children: text('page') })
		flushSync()
		expect(shell().hasAttribute('data-inactive')).toBe(false)
		focused = false
		window.dispatchEvent(new Event('blur'))
		flushSync()
		expect(shell().hasAttribute('data-inactive')).toBe(true)
		focused = true
		window.dispatchEvent(new Event('focus'))
		flushSync()
		expect(shell().hasAttribute('data-inactive')).toBe(false)
	})

	it('drags the window from the bar, but not from what’s in it', () => {
		expect(css).toMatch(/\.parasol-titlebar \{[^}]*app-region: drag;/)
		expect(css).toMatch(/\.parasol-titlebar :global\(:is\(button[^)]*\)\) \{[^}]*app-region: no-drag;/)
	})
})
