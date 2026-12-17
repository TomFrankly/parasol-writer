// PageShell's `titleHidden` and `margins`: a page that is only its text (a file's whole text, as a
// code editor shows it), named by its label, close to the pane's edges.
import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, render, screen } from '@testing-library/svelte'
import { createRawSnippet } from 'svelte'
import PageShell from './PageShell.svelte'

afterEach(cleanup)

const bar = createRawSnippet(() => ({ render: () => '<span>bar</span>' }))
const text = createRawSnippet(() => ({ render: () => '<pre data-testid="text">const a = 1</pre>' }))

describe('PageShell without a title or margins', () => {
	it('draws the text with no title, still named by its label', () => {
		render(PageShell, { props: { title: 'notes.ts', label: 'notes.ts', bar, children: text, titleHidden: true, titleBadge: 'TS' } })
		expect(screen.queryByTestId('page-title')).toBeNull()
		expect(screen.queryByTestId('page-title-badge')).toBeNull()
		expect(screen.getByTestId('text')).toBeTruthy()
		expect(screen.getByRole('article', { name: 'notes.ts' })).toBeTruthy()
	})

	it('marks a page without margins (the stylesheet narrows its inset); a page keeps them by default', () => {
		const { container, unmount } = render(PageShell, { props: { title: 'notes.ts', bar, margins: false } })
		expect(container.querySelector('.dv-page')!.classList.contains('bare')).toBe(true)
		expect(screen.getByTestId('page-title')).toBeTruthy()
		unmount()
		const page = render(PageShell, { props: { title: 'A page', bar } })
		expect(page.container.querySelector('.dv-page')!.classList.contains('bare')).toBe(false)
	})
})
