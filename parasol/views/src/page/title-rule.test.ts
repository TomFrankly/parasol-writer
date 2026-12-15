// No line between a page's title and its text (design rule 114): not under the properties (ItemPage's
// text), not under the tabs (PageTabsBody), with the column's one gap as the room above the text.
import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const styleOf = (file: string) => readFileSync(resolve(__dirname, file), 'utf8').split('<style>')[1] ?? ''
/** The declarations of one selector's rule (the first rule that is exactly it). */
const rule = (css: string, selector: string) => css.match(new RegExp(`(?:^|\\n)\\s*${selector.replace(/[.[\]()]/g, '\\$&')} \\{([^}]*)\\}`))?.[1]

const page = styleOf('ItemPage.svelte')
const tabs = styleOf('PageTabsBody.svelte')
const shell = styleOf('PageShell.svelte')

describe('a page has no line under its title', () => {
	it('the text has no border and no room of its own above it', () => {
		const body = rule(page, '.dv-body')
		expect(body).toBeDefined()
		expect(body).not.toMatch(/border/)
		expect(body).not.toMatch(/padding-top/)
		expect(page).not.toMatch(/\.dv-body[^{]*\{[^}]*border-(top|block)/)
	})
	it('the tabs row has no underline', () => {
		const row = rule(tabs, '.dv-tabs-row')
		expect(row).toBeDefined()
		expect(row).not.toMatch(/border/)
	})
	it('the Content tab’s text starts one column gap under the tabs (their padding and its own)', () => {
		expect(rule(tabs, '.dv-tabs-row')).toMatch(/padding-bottom: var\(--parasol-space-2\);/)
		expect(rule(tabs, '.dv-tab-content')).toMatch(/padding-top: var\(--parasol-space-3\);/)
		expect(rule(shell, '.dv-inner')).toMatch(/gap: var\(--parasol-space-5\);/)
	})
	it('nothing in the page’s column draws a horizontal line', () => {
		for (const [name, css] of [['ItemPage', page], ['PageTabsBody', tabs]] as const)
			expect(css.match(/border-(top|bottom|block)[^;]*;/g) ?? [], name).toEqual([])
	})
})
