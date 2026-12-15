// PageOutline: a click goes to a heading; the drill-in button (and ⌘-click into a section) is
// there only when the host offers sections with `ondrill`.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/svelte'
import PageOutline from './PageOutline.svelte'

afterEach(cleanup)

const headings = [
	{ level: 1, text: 'One' },
	{ level: 2, text: 'Two' },
]

describe('PageOutline', () => {
	it('with ondrill, each heading has a drill-in button that shows its section', async () => {
		const onjump = vi.fn()
		const ondrill = vi.fn()
		render(PageOutline, { headings, onjump, ondrill })
		const drills = screen.getAllByTestId('page-outline-drill')
		expect(drills).toHaveLength(2)
		await fireEvent.click(drills[1])
		expect(ondrill).toHaveBeenCalledWith(1)
		await fireEvent.click(screen.getAllByTestId('page-outline-item')[0], { metaKey: true })
		expect(ondrill).toHaveBeenLastCalledWith(0)
		expect(onjump).not.toHaveBeenCalled()
	})

	it('without ondrill, there is no drill-in button and every click goes to the heading', async () => {
		const onjump = vi.fn()
		render(PageOutline, { headings, onjump })
		expect(screen.queryAllByTestId('page-outline-drill')).toHaveLength(0)
		const items = screen.getAllByTestId('page-outline-item')
		await fireEvent.click(items[1])
		await fireEvent.click(items[0], { metaKey: true })
		expect(onjump.mock.calls).toEqual([[1], [0]])
	})
})
