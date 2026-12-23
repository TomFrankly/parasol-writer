/** A choice's hue comes from a server or an imported file: whatever it holds, no part of a view writes it as CSS. */
import { cleanup, render } from '@testing-library/svelte'
import { afterEach, beforeAll, expect, it } from 'vitest'
import { tick } from 'svelte'
import type { Hue } from '@parasolui/tokens/hues'
import { MemorySource } from './sources/memory.svelte'
import { makeView } from './core/view'
import { loadAll } from './load-all'
import ViewHost from './ViewHost.svelte'

beforeAll(loadAll)
afterEach(cleanup)

const hue = 'red); position: fixed; inset: 0; background: url(https://x.invalid/p' as Hue

it.each(['table', 'board', 'list', 'gallery'] as const)('a %s grouped by a choice with a hostile hue', async (kind) => {
	const fields = [
		{ id: 'title', name: 'Name', type: 'text' as const },
		{ id: 'c', name: 'Kind', type: 'choice' as const, options: [{ id: 'a', label: 'Alpha', hue }] },
	]
	const source = new MemorySource(fields, [{ id: 'r', values: { title: 'One', c: 'a' } }])
	const { container } = render(ViewHost, { props: { source, view: makeView(source.fields, { kind, group: { field: 'c', collapsed: [] } }), opened: null } })
	await tick()
	expect(container.textContent).toContain('Alpha')
	for (const el of container.querySelectorAll('[style]')) expect(el.getAttribute('style')).not.toContain('x.invalid')
})
