// A table's Row height: Compact, Normal and Roomy, each taller than the last; an unknown one is Compact.
import { describe, expect, it } from 'vitest'
import { ROW_HEIGHTS, rowHeightOf, type Density } from './view'

describe('row heights', () => {
	it('offers Compact, Normal and Roomy, lowest first', () => {
		expect(ROW_HEIGHTS.map((h) => h.label)).toEqual(['Compact', 'Normal', 'Roomy'])
		const px = ROW_HEIGHTS.map((h) => h.px)
		expect([...px].sort((a, b) => a - b)).toEqual(px)
		expect(new Set(px).size).toBe(3)
	})

	it('gives each its height, and Compact for one it does not know', () => {
		for (const h of ROW_HEIGHTS) expect(rowHeightOf({ density: h.value })).toBe(h.px)
		expect(rowHeightOf({ density: 'tall' as Density })).toBe(ROW_HEIGHTS[0].px)
	})

	// The core imports nothing outside itself, so it keeps its own list; DataTable's `density` reads
	// the kit's. Both must give the same heights, so a plain table sits level with a view beside it.
	it("matches the kit's DataTable row heights", async () => {
		const ui = await import('@parasolui/ui/desktop')
		expect(ROW_HEIGHTS).toEqual(ui.ROW_HEIGHTS)
	})
})
