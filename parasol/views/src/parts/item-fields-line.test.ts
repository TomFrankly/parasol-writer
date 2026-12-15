// ItemFields on one line (a list row of a set number of lines): every value but the last keeps its
// width, up to half the line, and the last takes the cut, so a short name before a long preview stays whole.
import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const source = readFileSync(resolve(__dirname, 'ItemFields.svelte'), 'utf8')

describe('ItemFields on one line', () => {
	it('keeps the values before the last whole, up to half the line', () => {
		expect(source).toMatch(/\.dv-fields\.line > \.dv-field \{\s*flex-shrink: 0;\s*max-width: 50%;/)
	})
	it('cuts the last value', () => {
		expect(source).toMatch(/\.dv-fields\.line > \.dv-field:last-child \{\s*flex-shrink: 1;\s*max-width: none;\s*min-width: 0;/)
	})
	it('leaves room for a leading pill that hangs past the edge, so the cut never clips it', () => {
		expect(source).toMatch(/\.dv-fields\.line \{[^}]*overflow: hidden;\s*padding-inline-start: var\(--dv-pill-hang\);\s*margin-inline-start: calc\(-1 \* var\(--dv-pill-hang\)\);/)
		expect(source).toMatch(/translate: calc\(-1 \* var\(--dv-pill-hang\)\) 0;/)
	})
})
