// Keys pressed while focus is nowhere (on the page's body) go to the view by default; a view
// embedded in a larger page passes strayKeys={false} and leaves them to the page. paneId=""
// keeps the side pane's width out of localStorage.
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import { cleanup, render } from '@testing-library/svelte'
import { flushSync, tick } from 'svelte'
import ViewHost from './ViewHost.svelte'
import { MemorySource } from './sources/memory.svelte'
import { makeView, type Field } from './core'
import { loadAll } from './load-all'

beforeAll(loadAll)
afterEach(() => {
	cleanup()
	localStorage.clear()
})

const FIELDS: Field[] = [{ id: 'name', name: 'Name', type: 'text', primary: true }]
const ROWS = ['Apple', 'Banana'].map((name, i) => ({ id: `r${i}`, values: { name } }))

async function show(props: Record<string, unknown> = {}) {
	const s = new MemorySource(structuredClone(FIELDS), structuredClone(ROWS))
	const view = $state(makeView(s.fields, { kind: 'list' }))
	const r = render(ViewHost, { props: { source: s, view, ...props } })
	flushSync()
	await tick()
	;(document.activeElement as HTMLElement | null)?.blur()
	return r
}

/** A key pressed on the page's body; true when something took it. */
function press(key: string) {
	const e = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })
	document.body.dispatchEvent(e)
	flushSync()
	return e.defaultPrevented
}

describe('keys pressed while focus is nowhere', () => {
	// `/` and F from nowhere aren't checked here: jsdom's event names a different window object as
	// currentTarget than the global one, so the view never takes them in jsdom (it does in a browser).
	it('go to the view by default: ↓ moves in it', async () => {
		const { container } = await show()
		expect(press('ArrowDown')).toBe(true)
		expect(container.contains(document.activeElement)).toBe(true)
	})

	it('stay with the page with strayKeys={false}', async () => {
		await show({ strayKeys: false })
		for (const key of ['ArrowDown', 'ArrowUp', 'Home', 'End']) expect(press(key), key).toBe(false)
		expect(document.activeElement).toBe(document.body)
	})
})

describe('the side pane’s width', () => {
	it('is remembered under paneId by default, and not at all with paneId=""', async () => {
		await show({ opened: 'r0' })
		await tick()
		expect(Object.keys(localStorage).filter((k) => k.startsWith('parasol:dock:'))).toEqual(['parasol:dock:dv-item'])
		cleanup()
		localStorage.clear()
		await show({ opened: 'r0', paneId: '' })
		await tick()
		expect(Object.keys(localStorage).filter((k) => k.startsWith('parasol:dock:'))).toEqual([])
	})
})
