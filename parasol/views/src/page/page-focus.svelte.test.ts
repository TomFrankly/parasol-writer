// A page takes focus once drawn when nothing else has it, so its keys work at once; with
// focusOnMount={false} (a page embedded in a larger page) focus stays where it is.
import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, render, screen } from '@testing-library/svelte'
import Fixture from './PageShellFixture.test.svelte'

afterEach(cleanup)

/** Past the frame and the timer the page waits before it takes focus. */
const drawn = () => new Promise((r) => requestAnimationFrame(() => setTimeout(() => setTimeout(r, 0), 0)))

describe('focus when a page is drawn', () => {
	it('comes to the page by default when focus is on the document', async () => {
		;(document.activeElement as HTMLElement | null)?.blur()
		render(Fixture, {})
		await drawn()
		expect(document.activeElement).toBe(screen.getByTestId('item-page'))
	})

	it('stays on the document with focusOnMount={false}', async () => {
		;(document.activeElement as HTMLElement | null)?.blur()
		render(Fixture, { focusOnMount: false })
		await drawn()
		expect(document.activeElement).toBe(document.body)
	})
})
