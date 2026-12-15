// A page's edges. jsdom has no layout, so the rules are read from the styles and the markup; an
// app's end-to-end tests measure them in a browser.
// - The room above the title doesn't follow the pane's width (Paper mode's grew with it, in cqi).
// - Add icon's glyph starts at the title's left edge: its row is pulled out by a small button's inset.
// - A body that doesn't flow (a relation tab's data view) is the column's last part: the text's
//   width, and on the sheet in Paper mode.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/svelte'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { writingSetting } from '@parasolui/ui/writing'
import { buttonVariants } from '@parasolui/ui/button'
import Fixture from './PageHostedFixture.test.svelte'

const shell = readFileSync(resolve(__dirname, 'PageShell.svelte'), 'utf8').split('<style>')[1] ?? ''
/** The declarations of one selector's rule (the first rule that is exactly it). */
const rule = (selector: string) => shell.match(new RegExp(`(?:^|\\n)\\s*${selector.replace(/[.[\]()]/g, '\\$&')} \\{([^}]*)\\}`))?.[1] ?? ''
const decl = (body: string, prop: string) => body.match(new RegExp(`(?:^|[\\s;])${prop}:\\s*([^;]+);`))?.[1]?.trim()

describe('the room above a page’s title', () => {
	it('is fixed in Paper mode: the desk above the sheet and the sheet’s top margin use no pane-relative unit', () => {
		const paper = rule('.paper')
		const top = decl(paper, '--dv-desk-top')
		const pad = decl(paper, '--dv-paper-top')
		expect(top).toBe('var(--parasol-space-10)')
		expect(pad).toBe('var(--parasol-space-12)')
		const sheet = rule('.paper .dv-inner')
		expect(decl(sheet, 'margin')).toMatch(/^var\(--dv-desk-top\) /)
		expect(decl(sheet, 'padding')).toMatch(/^var\(--dv-paper-top\) /)
		// A cover on paper sits on the sheet's top edge with the same desk above it.
		expect(decl(rule('.paper .dv-scroll > :global(.dv-hero)'), 'margin')).toMatch(/^var\(--dv-desk-top\) auto calc\(-1 \* var\(--dv-desk-top\)\)$/)
	})
	it('is fixed outside Paper mode', () => {
		expect(decl(rule('.dv-inner'), 'padding')).toMatch(/^var\(--parasol-space-8\) /)
		expect(decl(rule('.full .dv-inner'), 'padding-top')).toBe('var(--parasol-space-10)')
	})
	it('no top room anywhere in the shell follows the width (cqi, vw or %)', () => {
		for (const sel of ['.dv-inner', '.full .dv-inner', '.paper .dv-inner']) {
			const body = rule(sel)
			const padTop = decl(body, 'padding-top') ?? decl(body, 'padding')?.split(/\s+(?![^(]*\))/)[0]
			const marginTop = decl(body, 'margin')?.split(/\s+(?![^(]*\))/)[0]
			for (const v of [padTop, marginTop]) expect(v ?? '', sel).not.toMatch(/cqi|vw|%|--dv-desk-gap|--dv-paper-pad/)
		}
	})
})

describe('Add icon and Add cover line up with the title', () => {
	it('their row is pulled out by a small button’s padding and border, so the glyph starts at the title', () => {
		const sm = buttonVariants({ variant: 'ghost', size: 'sm' })
		// The small button's inset: px 2.5 (10px) inside a 1px border.
		expect(sm).toMatch(/px-\[calc\(--spacing\(2\.5\)/)
		expect(sm).toMatch(/(^|\s)border(\s|$)/)
		expect(decl(rule('.dv-page-add'), 'margin')).toBe('calc(-1 * var(--parasol-space-6)) 0 calc(-1 * var(--parasol-space-2)) calc(-1 * (var(--parasol-space-2-5) + 1px))')
	})
})

describe('a body that doesn’t flow (a relation tab’s view)', () => {
	beforeEach(() => {
		writingSetting.reset()
		// jsdom has no canvas: Paper's desk asks for WebGL.
		vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
	})
	afterEach(() => {
		writingSetting.reset()
		vi.restoreAllMocks()
	})

	it('is the column’s last part, so it has the text’s width', () => {
		render(Fixture)
		const view = screen.getByTestId('hosted-view')
		const column = view.closest('.dv-inner')
		expect(column).not.toBeNull()
		expect(column!.lastElementChild).toBe(view.parentElement)
		expect(view.parentElement!.classList.contains('dv-host-body')).toBe(true)
	})

	it('spans the pane at its side room with the page’s Full width views, but not on paper', () => {
		render(Fixture)
		expect(screen.getByTestId('hosted-view').parentElement!.classList.contains('wide')).toBe(false)
		// The tab's view widens, not its tabs (PageTabsBody's rule).
		const tabs = readFileSync(resolve(__dirname, 'PageTabsBody.svelte'), 'utf8').split('<style>')[1] ?? ''
		const wide = tabs.match(/:global\(\.dv-host-body\.wide\) > \.dv-tab-view \{([^}]*)\}/)?.[1] ?? ''
		expect(decl(wide, 'width')).toBe('max(100%, calc(100cqi - 2 * var(--dv-column-pad)))')
		expect(decl(wide, 'align-self')).toBe('center')
	})
	it('has the wide class when asked, and not in Paper mode', async () => {
		const r = render(Fixture, { wide: true })
		expect(screen.getByTestId('hosted-view').parentElement!.classList.contains('wide')).toBe(true)
		r.unmount()
		render(Fixture, { wide: true, paper: true })
		expect(screen.getByTestId('hosted-view').parentElement!.classList.contains('wide')).toBe(false)
	})

	it('sits on the paper sheet in Paper mode, with the title', () => {
		render(Fixture, { paper: true })
		const sheet = screen.getByTestId('hosted-view').closest('[data-parasol-paper-sheet]')
		expect(sheet).not.toBeNull()
		expect(sheet!.contains(screen.getByTestId('page-title'))).toBe(true)
	})
})
