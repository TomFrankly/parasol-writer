// Search this view (/) and Add a filter (F) on a full page (Parasol, fb-nit-15): with a row's page in
// place of the view there's no view to search, so the command bar doesn't offer them and `/` does
// nothing. With the view showing they're offered as before. With two views, `/` pressed while focus
// is nowhere goes to the one that had focus last (firstHost), never to a view beside a full page.
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import { cleanup, render } from '@testing-library/svelte'
import { createRawSnippet, flushSync, tick } from 'svelte'
import ViewHost, { firstHost } from './ViewHost.svelte'
import { MemorySource } from './sources/memory.svelte'
import { makeView, type Field } from './core'
import { loadAll } from './load-all'

beforeAll(loadAll)
afterEach(() => {
	cleanup()
	document.body.innerHTML = ''
})

const FIELDS: Field[] = [{ id: 'name', name: 'Name', type: 'text', primary: true }]
const ROWS = ['Apple', 'Banana'].map((name, i) => ({ id: `r${i}`, values: { name } }))

function host(opened: string | null) {
	const s = new MemorySource(structuredClone(FIELDS), structuredClone(ROWS))
	const view = $state(makeView(s.fields, { kind: 'list' }))
	view.openIn = 'page'
	const page = createRawSnippet(() => ({ render: () => '<div data-testid="full-page" tabindex="-1"></div>' }))
	const props = $state<{ source: MemorySource; view: typeof view; opened: string | null; page: typeof page }>({ source: s, view, opened, page })
	const r = render(ViewHost, { props })
	flushSync()
	return { props, host: r.component as unknown as { actions(): { id: string; enabled?: () => boolean }[] }, root: r.container.querySelector<HTMLElement>('[data-view-host-root]')! }
}

const enabled = (h: { actions(): { id: string; enabled?: () => boolean }[] }, id: string) => {
	const a = h.actions().find((x) => x.id === id)!
	return a.enabled ? a.enabled() : true
}

describe('Search this view on a full page', () => {
	it('is offered while the view shows, not while a full page covers it', async () => {
		const { props, host: h, root } = host(null)
		expect(enabled(h, 'view.search')).toBe(true)
		expect(enabled(h, 'view.filter')).toBe(true)
		expect(root.hasAttribute('data-view-covered')).toBe(false)
		props.opened = 'r0'
		flushSync()
		await tick()
		expect(root.hasAttribute('data-view-covered')).toBe(true)
		expect(enabled(h, 'view.search')).toBe(false)
		expect(enabled(h, 'view.filter')).toBe(false)
		props.opened = null
		flushSync()
		await tick()
		expect(enabled(h, 'view.search')).toBe(true)
	})

	it('the keys pressed with focus nowhere go to the host focused last, and none while it shows a full page', async () => {
		const page = host('r0')
		const list = host(null)
		// Nobody focused yet: the first host whose view shows (not the full page's).
		expect(firstHost()).toBe(list.root)
		// Focus in the full page: no host takes `/` (there's no view there to search).
		page.root.querySelector<HTMLElement>('[data-testid=full-page]')!.focus()
		expect(firstHost()).toBeNull()
		// Focus in the list's host: that one.
		list.root.querySelector<HTMLElement>('[data-view-host-root] [tabindex]')?.focus()
		list.root.dispatchEvent(new FocusEvent('focusin', { bubbles: true }))
		expect(firstHost()).toBe(list.root)
	})
})
