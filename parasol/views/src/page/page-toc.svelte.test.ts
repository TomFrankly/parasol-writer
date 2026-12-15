// Every page (PageShell) shows its table of contents on the side the app's setting says: Left by
// default, Right, or Off; `toc={false}` leaves it out.
import '@testing-library/jest-dom/vitest'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/svelte'
import { tick } from 'svelte'
import { tocSetting } from '@parasolui/ui/table-of-contents'
import Fixture from './PageTocFixture.test.svelte'
import ContentFixture from './PageTocContentFixture.test.svelte'

afterEach(() => {
	vi.restoreAllMocks()
	cleanup()
	tocSetting.placement = 'left'
})

describe("a page's table of contents", () => {
	it("lists the page's headings on the left by default", async () => {
		render(Fixture)
		await tick()
		const nav = screen.getByRole('navigation', { name: 'Table of contents' })
		expect(nav).toHaveAttribute('data-side', 'left')
		expect(screen.getAllByRole('button', { name: /Goal|Where it stands|Decisions/ })).toHaveLength(3)
	})

	it('moves to the right, and goes with Off', async () => {
		tocSetting.placement = 'right'
		render(Fixture)
		await tick()
		expect(screen.getByRole('navigation', { name: 'Table of contents' })).toHaveAttribute('data-side', 'right')
		tocSetting.placement = 'off'
		await tick()
		expect(screen.queryByRole('navigation', { name: 'Table of contents' })).toBeNull()
	})

	it('is left out with toc={false}', async () => {
		render(Fixture, { toc: false })
		await tick()
		expect(screen.queryByRole('navigation', { name: 'Table of contents' })).toBeNull()
	})

	it("stays away while the page's text is below the rail, and comes back once the text fills its height", async () => {
		// The pane is 0–600px tall; the closed rail starts at 280 (its marks under it). Where the text starts is `top`.
		let top = 400
		vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
			if (this.matches('[data-toc-content]')) return new DOMRect(0, top, 600, 2000)
			if (this.matches('nav.parasol-toc')) return new DOMRect(10, 280, 40, 280)
			// The page's column leaves the rail room at its side.
			if (this.matches('.dv-inner')) return new DOMRect(150, 0, 500, 600)
			return new DOMRect(0, 0, 800, 600)
		})
		render(ContentFixture)
		await tick()
		const settle = async () => {
			window.dispatchEvent(new Event('resize'))
			await new Promise((r) => requestAnimationFrame(r))
			await tick()
		}
		await settle()
		const nav = screen.getByRole('navigation', { name: 'Table of contents', hidden: true })
		expect(nav).toHaveClass('parasol-page-toc-away')
		top = 100
		await settle()
		expect(nav).not.toHaveClass('parasol-page-toc-away')
	})

	it('shows throughout on a page that marks no text box', async () => {
		render(Fixture)
		await tick()
		expect(screen.getByRole('navigation', { name: 'Table of contents' })).not.toHaveClass('parasol-page-toc-away')
	})
})
