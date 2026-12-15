import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

/**
 * Flourish 136, scrollbars that don't shift: every pane-sized scroller keeps its scrollbar's room
 * while the bar is away (`scrollbar-gutter`), so rows, cards and pictures don't move sideways when a
 * filter or a fold makes the content scroll. Menus and the sidebar are left out on purpose: they
 * scroll as a whole with the same inset at both edges (design rules 10 and 35).
 */
const scrollers: [file: string, selector: string][] = [
	['../../ui/src/desktop/ListPane.svelte', '.parasol-list'],
	['../../ui/src/desktop/DetailPanel.svelte', ''],
	['../../ui/src/chat/ChatPane.svelte', ''],
	['../../ui/src/desktop/SettingsDialog.svelte', '.parasol-settings-body'],
	['./list/List.svelte', '.dv-list'],
	['./board/Cards.svelte', '.dv-cards'],
	['./gallery/Gallery.svelte', '.dv-gallery'],
	['./calendar/Calendar.svelte', '.dv-cal-scroll'],
	['./page/PageShell.svelte', '.dv-scroll'],
]

describe('scrollbar gutter (flourish 136)', () => {
	for (const [file, selector] of scrollers) {
		it(`${file.split('/').pop()} keeps the scrollbar's room${selector ? ` on ${selector}` : ''}`, () => {
			const css = readFileSync(new URL(file, import.meta.url), 'utf8')
			if (!selector) return expect(css).toMatch(/scrollbar-gutter:\s*stable/)
			const esc = selector.replace(/[.]/g, '\\.')
			const blocks = [...css.matchAll(new RegExp(`${esc}\\s*\\{([^}]*)\\}`, 'g'))].map((m) => m[1]).join('\n')
			expect(blocks).toMatch(/scrollbar-gutter:\s*stable/)
		})
	}

	it('gives the gutter back from the end padding, so with no scrollbar a pane looks as it did', () => {
		for (const [file, selector] of [['./gallery/Gallery.svelte', '.dv-gallery'], ['../../ui/src/desktop/SettingsDialog.svelte', '.parasol-settings-body'], ['./calendar/Calendar.svelte', '.dv-cal-scroll']]) {
			const css = readFileSync(new URL(file, import.meta.url), 'utf8')
			const esc = selector.replace(/[.]/g, '\\.')
			const blocks = [...css.matchAll(new RegExp(`${esc}\\s*\\{([^}]*)\\}`, 'g'))].map((m) => m[1]).join('\n')
			expect(blocks).toMatch(/padding-inline-end:\s*calc\([^;]*- var\(--parasol-scrollbar-gutter\)\)/)
		}
	})

	// The page's one scroll keeps the room on its end side and pads its start side by as much
	// (gutterVariable), so its column and Paper mode's sheet sit centered in the pane; its cover takes
	// that padding back and reaches the pane's start edge, which a gutter on both sides wouldn't let it.
	it('keeps the room on the end side and as much padding on the start side, so the page sits centered', () => {
		// A path in a variable: a literal `new URL('./…', import.meta.url)` is rewritten by Vite as an asset.
		const file = './page/PageShell.svelte'
		const css = readFileSync(new URL(file, import.meta.url), 'utf8')
		const blocks = [...css.matchAll(/\.dv-scroll\s*\{([^}]*)\}/g)].map((m) => m[1]).join('\n')
		expect(blocks).toMatch(/scrollbar-gutter:\s*stable;/)
		expect(blocks).toMatch(/padding-inline-start:\s*var\(--parasol-end-gutter, 0px\)/)
		expect(css).toMatch(/\{@attach gutterVariable\(/)
		const hero = [...css.matchAll(/\.dv-scroll > :global\(\.dv-hero\)\s*\{([^}]*)\}/g)].map((m) => m[1]).join('\n')
		expect(hero).toMatch(/margin-inline-start:\s*calc\(-1 \* var\(--parasol-end-gutter, 0px\)\)/)
	})

	// A scroller clips to its padding box, and the gutter is outside it: with no side padding a
	// selected card's ring (1px past its border) is cut off by the scrollbar. A board column keeps a
	// ring's width of padding inside its gutter on both sides.
	it("leaves a board column's cards room for their ring inside the gutter", () => {
		const file = './board/Cards.svelte'
		const css = readFileSync(new URL(file, import.meta.url), 'utf8')
		const blocks = [...css.matchAll(/\.dv-cards\s*\{([^}]*)\}/g)].map((m) => m[1])
		const gutter = blocks.find((b) => /scrollbar-gutter:\s*stable/.test(b))
		expect(gutter).toBeDefined()
		expect(gutter).toMatch(/padding-inline:\s*var\(--parasol-focus-ring-width\)/)
		expect(gutter).not.toMatch(/padding-inline:\s*0\b/)
	})
})
