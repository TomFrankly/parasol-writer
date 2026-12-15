// ViewHost's viewSettings={false}: an app that sets its views up in code hides the toolbar's
// Settings, Filter and Sort, so the view stays as the app set it; search and New stay.
import '@testing-library/jest-dom/vitest'
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import { cleanup, render, screen } from '@testing-library/svelte'
import ViewHost from '../ViewHost.svelte'
import { MemorySource } from '../sources/memory.svelte'
import { makeView, type Field } from '../core'
import { loadAll } from '../load-all'

beforeAll(loadAll)
afterEach(cleanup)

const FIELDS: Field[] = [{ id: 'name', name: 'Name', type: 'text', primary: true }]
const show = (props: Record<string, unknown>) => {
	const s = new MemorySource(structuredClone(FIELDS), [{ id: 'a', values: { name: 'Alpha' } }])
	render(ViewHost, { source: s, view: makeView(s.fields, { kind: 'list', filters: [{ id: 'f', field: 'name', op: 'contains', value: 'A' }] }), onnew: () => {}, ...props })
}

describe('viewSettings', () => {
	it('shows Settings, Filter and Sort by default', async () => {
		show({})
		expect(await screen.findByTestId('settings-toggle')).toBeInTheDocument()
		expect(screen.getByTestId('panel-filter')).toBeInTheDocument()
	})

	it('off, leaves them and the filter bar out, keeping search and New', async () => {
		show({ viewSettings: false })
		expect(await screen.findByTestId('view-new')).toBeInTheDocument()
		expect(screen.getByTestId('search-button')).toBeInTheDocument()
		expect(screen.queryByTestId('settings-toggle')).toBeNull()
		expect(screen.queryByTestId('panel-filter')).toBeNull()
		expect(screen.queryByTestId('panel-sort')).toBeNull()
		expect(screen.queryByTestId('filter-chip')).toBeNull()
	})
})
