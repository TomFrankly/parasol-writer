// PageShell follows the app's text settings (writingSetting.text), shows indent guides
// (writingSetting.view.indentGuides) and hides its bar outside Focus mode (`barHidden`).
// jsdom has no layout: the widths themselves are checked in the catalog (pages-text.spec.ts).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/svelte'
import { flushSync } from 'svelte'
import { writingSetting } from '@parasolui/ui/writing'
import Fixture from './PageTextFixture.test.svelte'

const frames = (n = 3) => new Promise((r) => setTimeout(r, 20 * n))
const scroll = () => screen.getByTestId('item-page').querySelector<HTMLElement>('.dv-scroll')!

describe('PageShell text settings', () => {
	beforeEach(() => {
		writingSetting.reset()
		// jsdom has no canvas: Paper's desk asks for WebGL.
		vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
	})
	afterEach(() => {
		writingSetting.reset()
		vi.restoreAllMocks()
	})

	it('sets nothing at the defaults, so the page is as it was', () => {
		render(Fixture)
		expect(scroll().getAttribute('style') ?? '').toBe('')
	})

	it('the text width sets the column outside Paper and the sheet (text + 120) in Paper', () => {
		writingSetting.text.width = 700
		const { rerender } = render(Fixture)
		expect(scroll().style.getPropertyValue('--dv-column-max')).toBe('calc(700px + 2 * var(--dv-column-pad))')
		rerender({ paper: true })
		flushSync()
		expect(scroll().style.getPropertyValue('--parasol-paper-width')).toBe('820px')
		expect(scroll().style.getPropertyValue('--dv-column-max')).toBe('')
	})

	it('Paper at the page’s own width keeps the 850 px sheet', () => {
		render(Fixture, { paper: true })
		expect(scroll().style.getPropertyValue('--parasol-paper-width')).toBe('850px')
	})

	it('hands the editor its size, font, line spacing and weight', () => {
		writingSetting.text.size = 20
		writingSetting.text.font = 'georgia'
		writingSetting.text.lineHeight = 1.65
		writingSetting.text.weight = 300
		render(Fixture)
		const s = scroll().style
		expect(s.getPropertyValue('--parasol-editor-scale')).toBe('1.25')
		expect(s.getPropertyValue('--parasol-editor-line')).toBe('calc(var(--parasol-type-page-body) * 1.25 * 1.65)')
		expect(s.getPropertyValue('--parasol-editor-font')).toContain('Georgia')
		expect(s.getPropertyValue('--parasol-editor-weight')).toBe('300')
	})

	it('indent guides are a class on the page', () => {
		render(Fixture)
		const page = screen.getByTestId('item-page')
		expect(page.classList.contains('pm-indent-guides')).toBe(false)
		writingSetting.view.indentGuides = true
		flushSync()
		expect(page.classList.contains('pm-indent-guides')).toBe(true)
	})
})

describe('PageShell barHidden', () => {
	it('hides the bar outside Focus mode the way Focus does, and keeps it hidden after Focus', async () => {
		const { rerender } = render(Fixture)
		const page = screen.getByTestId('item-page')
		await frames()
		expect(page.hasAttribute('data-focus-hidden')).toBe(false)
		await rerender({ barHidden: true })
		await frames()
		expect(page.hasAttribute('data-focus-lifted')).toBe(true)
		expect(page.hasAttribute('data-focus-hidden')).toBe(true)
		// Not Focus mode: no fade, the table of contents stays.
		expect(page.classList.contains('focus')).toBe(false)
		await rerender({ barHidden: true, focus: true })
		await frames()
		await rerender({ barHidden: true, focus: false })
		await frames()
		expect(page.hasAttribute('data-focus-hidden')).toBe(true)
		await rerender({ barHidden: false, focus: false })
		await frames(30)
		expect(page.hasAttribute('data-focus-lifted')).toBe(false)
	})
})
