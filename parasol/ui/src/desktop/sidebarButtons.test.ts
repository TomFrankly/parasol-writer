/** A Sidebar's header `buttons` (Parasol's Search workspace beside the workspace switcher). */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/svelte'
import Fixture from './SidebarButtonsFixture.test.svelte'

class StubObserver {
	observe() {}
	unobserve() {}
	disconnect() {}
}

beforeEach(() => {
	vi.stubGlobal('ResizeObserver', StubObserver)
	vi.stubGlobal('IntersectionObserver', StubObserver)
})
afterEach(() => {
	vi.unstubAllGlobals()
	cleanup()
	document.body.innerHTML = ''
})

describe('Sidebar header buttons', () => {
	it('sit in the header before the collapse button, in its look, and run on click', async () => {
		const onclick = vi.fn()
		render(Fixture, { buttons: [{ icon: 'lucide:search', label: 'Search workspace', keys: 'Mod+Shift+F', onclick, testid: 'sidebar-search' }] })
		const search = screen.getByRole('button', { name: 'Search workspace' })
		const head = search.closest('.parasol-sidebar-head')!
		const buttons = [...head.querySelectorAll('button')]
		expect(buttons.map((b) => b.getAttribute('aria-label'))).toEqual(['Search workspace', 'Collapse sidebar'])
		// The collapse button's look, under a class of its own (`.parasol-sidebar-toggle` is the collapse button).
		expect(search.classList.contains('parasol-sidebar-button')).toBe(true)
		expect(search.hasAttribute('title')).toBe(false)
		await fireEvent.click(search)
		expect(onclick).toHaveBeenCalledOnce()
	})

	it('a rail hides them', () => {
		render(Fixture, { mode: 'rail', buttons: [{ icon: 'lucide:search', label: 'Search workspace', onclick: () => {} }] })
		expect(screen.queryByRole('button', { name: 'Search workspace' })).toBeNull()
		expect(screen.getByRole('button', { name: 'Expand sidebar' })).toBeTruthy()
	})
})
