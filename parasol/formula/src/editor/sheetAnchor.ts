/**
 * Where the formula editor's docs and type-note popovers hang from: the top centre of the
 * sheet, read fresh each time the popover places itself (screen pixels, which is what the
 * kit Popover's floating layer expects, at any popup scale).
 */
export function sheetAnchor(sheet: () => HTMLElement | null) {
	return {
		getBoundingClientRect(): DOMRect {
			const rect = sheet()?.getBoundingClientRect()
			const x = rect ? rect.left + rect.width / 2 : 0
			const y = rect ? rect.top : 0
			return new DOMRect(x, y, 0, 0)
		},
	}
}
