// The settings panel's edges: beside a view it keeps its own (6px gutter, 6px in each row); when it
// takes the view's place (stacked), it takes the list's (16px gutter, 12px in each row), so its title
// and rows start where the list's titles did. Every page keeps them: view-settings.spec.ts measures
// each page's edges against the first page's, docked and stacked.
import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const panel = readFileSync(resolve(__dirname, 'ViewSettings.svelte'), 'utf8')
const body = readFileSync(resolve(__dirname, '../ViewBody.svelte'), 'utf8')

describe('the settings panel’s edges', () => {
	it('default to its own gutter and row padding', () => {
		expect(panel).toMatch(/--g: var\(--dv-settings-gutter, var\(--parasol-space-1-5\)\);/)
		expect(panel).toMatch(/--p: var\(--dv-settings-pad, var\(--parasol-space-1-5\)\);/)
	})
	it('place the title, rows and name field on them', () => {
		expect(panel).toMatch(/--dv-settings-inset: calc\(var\(--g\) \+ var\(--p\)\);/)
		expect(panel).toMatch(/padding: 0 calc\(var\(--dv-settings-end\) - var\(--parasol-bar-hang-end, 0px\)\) 0 calc\(var\(--dv-settings-inset\) - var\(--parasol-bar-hang-start, 0px\)\);/)
		expect(panel).toMatch(/\.dv-settings-rows \{[^}]*padding: 0 var\(--g\) var\(--parasol-space-2\);/)
		expect(panel).toMatch(/\.dv-settings-row \{[^}]*padding: 0 var\(--p\);/)
		expect(panel).toMatch(/\.dv-settings-name \{[^}]*padding: var\(--parasol-space-1\) var\(--dv-settings-inset\) var\(--parasol-space-2\);/)
		expect(panel).not.toMatch(/--dv-settings-field-inset/)
	})
	it('take the list’s when stacked in place of the view', () => {
		expect(body).toMatch(/\[data-stacked\]\) \.dv-body > :global\(\.dv-settings\) \{[^}]*--dv-settings-gutter: var\(--parasol-space-4\);\s*--dv-settings-pad: var\(--parasol-space-3\);/)
		expect(body).not.toMatch(/--dv-settings-field-inset/)
	})
})
