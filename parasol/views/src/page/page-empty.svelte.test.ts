// `empty` in the page's place (a file's own viewer) fills the pane edge to edge: its scroll keeps
// no scrollbar room and no start padding, which left gaps on both sides of a PDF viewer.
import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, render } from '@testing-library/svelte'
import { createRawSnippet } from 'svelte'
import PageShell from './PageShell.svelte'

afterEach(cleanup)

const bar = createRawSnippet(() => ({ render: () => '<span>bar</span>' }))
const viewer = createRawSnippet(() => ({ render: () => '<div data-testid="viewer">PDF</div>' }))

describe('PageShell with empty', () => {
	it('marks its scroll (the stylesheet drops the gutter and start padding there); a page’s scroll keeps them', () => {
		const { container, unmount } = render(PageShell, { props: { title: 'Lease.pdf', bar, empty: viewer } })
		const scroll = container.querySelector<HTMLElement>('.dv-scroll')!
		expect(container.querySelector('[data-testid=viewer]')).not.toBeNull()
		expect(scroll.hasAttribute('data-empty')).toBe(true)
		unmount()
		const page = render(PageShell, { props: { title: 'A page', bar } })
		expect(page.container.querySelector('.dv-scroll')!.hasAttribute('data-empty')).toBe(false)
	})
})
