// SidebarSection's `collapsible`: the label is a button that folds the section's rows away and back.
import '@testing-library/jest-dom/vitest'
import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/svelte'
import Fixture from './SidebarFoldFixture.test.svelte'

afterEach(cleanup)

describe('a collapsible sidebar section', () => {
	it('folds its rows away and back from its label, and says which it is', async () => {
		render(Fixture)
		const fold = screen.getByTestId('sidebar-fold')
		expect(fold).toHaveTextContent('Folders')
		expect(fold).toHaveAttribute('aria-expanded', 'true')
		expect(screen.getByText('Work')).toBeInTheDocument()
		await fireEvent.click(fold)
		expect(fold).toHaveAttribute('aria-expanded', 'false')
		expect(screen.queryByText('Work')).toBeNull()
		expect(screen.getByText('Ideas')).toBeInTheDocument()
		await fireEvent.click(fold)
		expect(screen.getByText('Work')).toBeInTheDocument()
	})

	it('starts folded when bound closed, and leaves a plain section a heading', () => {
		render(Fixture, { open: false })
		expect(screen.queryByText('Home')).toBeNull()
		expect(screen.getAllByTestId('sidebar-fold')).toHaveLength(1)
		expect(screen.getByText('Tags').tagName).toBe('DIV')
	})
})
