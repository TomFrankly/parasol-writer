// PageTabs' counts: as a view tab's (TabCount), a number in the tab and its name, and null while
// it isn't known a placeholder holding two figures' room.
import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, render, screen } from '@testing-library/svelte'
import PageTabs from './PageTabs.svelte'
import type { ShownTab } from './layout'

afterEach(cleanup)

const tabs = [
	{ id: 'content', kind: 'content', name: 'Overview' },
	{ id: 'orders', kind: 'relation', name: 'Orders' },
	{ id: 'notes', kind: 'relation', name: 'Notes' },
] as ShownTab[]

describe('PageTabs count', () => {
	it('shows a number after the name and in it; null a placeholder; undefined nothing', () => {
		const counts: Record<string, number | null | undefined> = { orders: 3, notes: null }
		render(PageTabs, { tabs, value: 'content', onchange: () => {}, count: (t: ShownTab) => counts[t.id] })
		expect(screen.getAllByRole('tab').map((t) => t.getAttribute('aria-label'))).toEqual(['Overview', 'Orders, 3', 'Notes'])
		expect(screen.getByTestId('page-tab-count-orders').textContent).toBe('3')
		const wait = screen.getByTestId('page-tab-count-notes')
		expect(wait.hasAttribute('data-wait')).toBe(true)
		expect(wait.querySelector('[data-slot="skeleton"]')).not.toBeNull()
		expect(screen.queryByTestId('page-tab-count-content')).toBeNull()
		// The same part as a view tab's count: muted, tabular figures, two figures' room.
		expect(wait.classList.contains('parasol-tab-count')).toBe(true)
	})
})
