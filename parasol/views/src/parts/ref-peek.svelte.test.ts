// Hover peek on ref values (flourish 57): resting the pointer on a ref chip shows a card of
// what it points at, from the app's resolver; a pass over it shows nothing.
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { cleanup, render } from '@testing-library/svelte'
import { flushSync, tick } from 'svelte'
import { PEEK_DELAY_MS } from '@parasolui/ui/value'
import { trackPointer } from '@parasolui/ui/pointer'
import ViewHost from '../ViewHost.svelte'
import { MemorySource } from '../sources/memory.svelte'
import { makeView } from '../core'
import { setRefResolver } from '../core/refs'
import type { Field } from '../core/model'
import { loadAll } from '../load-all'

// The layouts, the page's editor and the rich text field load on first use; these tests draw them at once.
beforeAll(loadAll)

trackPointer(window)

afterEach(() => {
	cleanup()
	setRefResolver(null)
	vi.useRealTimers()
})

let spot = 9000
const move = (el: Element) => {
	spot += 300
	el.dispatchEvent(new MouseEvent('pointermove', { bubbles: true, screenX: spot, screenY: spot, clientX: spot, clientY: spot }))
}
const settle = async () => {
	for (let i = 0; i < 4; i++) await tick()
	flushSync()
}

function setup(peek = true) {
	setRefResolver({
		resolve: (id) => ({ name: id === 'project:launch' ? 'Launch plan' : id, kind: 'project' }),
		open: () => {},
		...(peek ? { peek: () => ({ kind: 'Project', lines: [{ name: 'Tasks', value: '4' }], text: 'Everything for the November launch.' }) } : {}),
	})
	const fields: Field[] = [
		{ id: 'name', name: 'Name', type: 'text', primary: true },
		{ id: 'project', name: 'Project', type: 'ref' },
	]
	const source = new MemorySource(fields, [{ id: 'a', values: { name: 'A', project: 'project:launch' } }])
	const view = $state(makeView(fields, { kind: 'table' }))
	render(ViewHost, { source, view })
	return document.querySelector('[data-cell][data-row="a"][data-field="project"] .parasol-ref-chip') as HTMLElement
}

describe('ref hover peek', () => {
	it('shows what the ref points at once the pointer rests on it', async () => {
		vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
		const chip = setup()
		expect(chip.textContent).toBe('Launch plan')
		move(chip)
		vi.advanceTimersByTime(PEEK_DELAY_MS - 100)
		await settle()
		expect(document.querySelector('[data-testid="ref-peek"]')).toBeNull()
		vi.advanceTimersByTime(100)
		await settle()
		const card = document.querySelector('[data-testid="ref-peek"]')
		expect(card?.textContent).toContain('Launch plan')
		expect(card?.textContent).toContain('Project')
		expect(card?.textContent).toContain('Everything for the November launch.')
		expect(document.activeElement).not.toBe(card?.closest('[data-slot="hover-peek"]'))
	})

	it('shows no card when the resolver has no peek', async () => {
		vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
		const chip = setup(false)
		move(chip)
		vi.advanceTimersByTime(PEEK_DELAY_MS)
		await settle()
		expect(document.querySelector('[data-slot="hover-peek"]')).toBeNull()
	})
})
