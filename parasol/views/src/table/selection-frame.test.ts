// The borders of selected cells had uneven widths: the right and bottom edges were thicker than
// the top and left. The frame reached 1px out over the rules above and to its
// left, where the sticky header (on the first row) and the frozen title column covered that pixel:
// 1px top and left, 2px right and bottom. Measured in Chrome at DPR 1 and 2 it is now 2px on every
// side, for one cell and a range. jsdom draws nothing, so
// this holds the rule in the stylesheet: the frame stays inside its cells, its four edges alike.
import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const css = readFileSync(resolve(__dirname, 'Table.svelte'), 'utf8')
const rule = (sel: string) => css.match(new RegExp(`\\n\\t${sel.replace(/[.:]/g, '\\$&')} \\{([^}]*)\\}`))?.[1] ?? ''

describe('the selection frame', () => {
	it('lies inside its cells, where nothing sticky covers an edge of it', () => {
		expect(rule('.dv-cell.in::after')).toMatch(/\binset: 0;/)
	})
	it('draws its four edges the same width', () => {
		const widths = ['t', 'b', 'l', 'r'].map((e) => rule(`.dv-cell.${e}::after`).match(/border-\w+-width: ([^;]+);/)?.[1])
		expect(widths).toEqual(['2px', '2px', '2px', '2px'])
	})
})
