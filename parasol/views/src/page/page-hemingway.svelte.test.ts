// Hemingway mode's room above the text goes above PageShell's whole page (cover, title), not
// between the title and the text: the page's scroll is the element the editor looks for.
import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, render, screen } from '@testing-library/svelte'
import { HEMINGWAY_PAGE_ATTR } from '@parasolui/editor'
import Fixture from './PageShellFixture.test.svelte'

afterEach(cleanup)

describe('PageShell and Hemingway mode', () => {
	it('marks the scroll that holds the title and the text as the page', () => {
		render(Fixture, {})
		const title = screen.getByTestId('page-title')
		const pageEl = title.closest(`[${HEMINGWAY_PAGE_ATTR}]`)
		expect(pageEl).not.toBeNull()
		expect(pageEl!.classList.contains('dv-scroll')).toBe(true)
	})
})
