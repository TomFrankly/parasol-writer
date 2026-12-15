// ListPane's `onopen` says how the row was opened, and its `edgeFade` reaches the list's listFade.
import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/svelte'
import Fixture from './ListPaneTriageFixture.test.svelte'
import { LIST_FADE_PX, listEdge } from '../list-fade'

describe('ListPane onopen', () => {
	it("passes 'key' for ↵ and 'click' for a click", async () => {
		const onopen = vi.fn()
		render(Fixture, { onopen })
		await fireEvent.keyDown(screen.getByRole('listbox'), { key: 'Enter' })
		expect(onopen).toHaveBeenLastCalledWith('b', 'key')
		await fireEvent.click(screen.getByText('c'))
		expect(onopen).toHaveBeenLastCalledWith('c', 'click')
		expect(onopen).toHaveBeenCalledTimes(2)
	})
})

describe('ListPane edgeFade', () => {
	it('fades by default, and takes { fade, gap } as the list inset and the picked row clearance', () => {
		const on = render(Fixture)
		expect(listEdge(screen.getByRole('listbox'))).toBe(LIST_FADE_PX)
		on.unmount()
		render(Fixture, { edgeFade: { fade: false, gap: 10 } })
		const list = screen.getByRole('listbox')
		expect(list.style.marginBlock).toBe('10px')
		expect(listEdge(list)).toBe(10)
	})
})
