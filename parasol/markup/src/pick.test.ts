/** The element picker's facts about a part: source tag, component chain, selector. */
import { afterEach, describe, expect, it } from 'vitest'
import { chainLabel, chainOf, componentName, pickOf, selectorOf, srcOf } from './pick'

afterEach(() => {
	document.body.innerHTML = ''
})

describe('source tags', () => {
	it('reads the nearest tag and builds the chain from the tags above', () => {
		document.body.innerHTML = `
			<main data-parasol-src="apps/web/src/App.svelte:4">
				<section data-parasol-src="apps/web/src/Form.svelte:10">
					<div data-parasol-src="apps/web/src/Form.svelte:12"><span id="x">Save</span></div>
				</section>
			</main>`
		const el = document.getElementById('x')!
		expect(srcOf(el)).toBe('apps/web/src/Form.svelte:12')
		expect(chainOf(el)).toEqual(['apps/web/src/App.svelte:4', 'apps/web/src/Form.svelte:12'])
		expect(chainLabel(chainOf(el))).toBe('App › Form')
		expect(pickOf(el)).toMatchObject({ source: 'apps/web/src/Form.svelte:12', selector: '#x' })
	})
	it('leaves shared building blocks out of the chain’s label', () => {
		const chain = ['apps/web/src/App.svelte:4', 'packages/ui/src/components/menu.svelte:3', 'node_modules/bits-ui/menu.svelte:9', 'apps/web/src/App.svelte:9', 'packages/ui/src/desktop/SidebarItem.svelte:161']
		expect(chainLabel(chain)).toBe('App › SidebarItem')
	})
	it('names a component by its file', () => {
		expect(componentName('packages/ui/src/components/button/button.svelte:44')).toBe('button')
	})
})

describe('selectorOf', () => {
	it('steps up until the selector finds only the part', () => {
		document.body.innerHTML = '<ul><li>a</li><li><b>b</b></li></ul><ul><li><b>c</b></li></ul>'
		const b = document.querySelectorAll('b')[0]
		const sel = selectorOf(b)
		expect(document.querySelectorAll(sel)).toHaveLength(1)
		expect(document.querySelector(sel)).toBe(b)
	})
	it('uses test ids and ids above it', () => {
		document.body.innerHTML = '<div id="panel"><p>a</p><p><i>x</i></p></div><div><p>a</p><p><i>z</i></p></div><div data-testid="side"><p><i>y</i></p></div>'
		expect(selectorOf(document.querySelectorAll('i')[0])).toBe('#panel > p:nth-of-type(2) > i')
		expect(selectorOf(document.querySelectorAll('i')[2])).toBe('[data-testid="side"] > p > i')
	})
})
