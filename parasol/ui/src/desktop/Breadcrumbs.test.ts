// Breadcrumbs: the places above something as links, then itself (not a link).
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render } from '@testing-library/svelte'
import Breadcrumbs from './Breadcrumbs.svelte'

afterEach(cleanup)

const items = [
	{ id: 'home', label: 'Home', icon: 'lucide:house' as const },
	{ id: 'notes', label: 'Notes' },
	{ id: 'reading', label: 'Reading' },
]

describe('Breadcrumbs', () => {
	it('goes to a place above, and the last is where you are', async () => {
		const onnavigate = vi.fn()
		const { getAllByTestId, getByRole } = render(Breadcrumbs, { items, onnavigate })
		const crumbs = getAllByTestId('breadcrumbs-item') as HTMLButtonElement[]
		expect(crumbs.map((c) => c.textContent?.trim())).toEqual(['Home', 'Notes', 'Reading'])
		expect(getByRole('navigation', { name: 'Breadcrumbs' })).toBeTruthy()
		await fireEvent.click(crumbs[1])
		expect(onnavigate.mock.calls.map((c) => c[0])).toEqual(['notes'])
		expect(crumbs[2].disabled).toBe(true)
		expect(crumbs[2].getAttribute('aria-current')).toBe('location')
	})

	it('passes a middle-click on, for a new tab', async () => {
		const onnavigate = vi.fn()
		const { getAllByTestId } = render(Breadcrumbs, { items, onnavigate })
		await fireEvent(getAllByTestId('breadcrumbs-item')[0], new MouseEvent('auxclick', { button: 1, bubbles: true }))
		expect(onnavigate).toHaveBeenCalledWith('home', expect.any(MouseEvent))
	})

	it('draws nothing with no items', () => {
		const { queryByTestId } = render(Breadcrumbs, { items: [], onnavigate: () => {} })
		expect(queryByTestId('breadcrumbs')).toBeNull()
	})
})
