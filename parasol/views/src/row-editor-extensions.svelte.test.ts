// A source can give one row's page its own editor extensions (`editorExtensionsFor`), over the
// source-wide `editorExtensions`: a collaborative page binds its editor to that page's document.
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { cleanup, render } from '@testing-library/svelte'
import { flushSync } from 'svelte'
import type { Extension } from '@parasolui/editor'
import ViewHost from './ViewHost.svelte'
import { MemorySource } from './sources/memory.svelte'
import { makeView, type Field } from './core'
import { loadAll } from './load-all'

beforeAll(loadAll)
afterEach(cleanup)

const FIELDS: Field[] = [{ id: 'name', name: 'Name', type: 'text', primary: true }]
const ROWS = ['Apple', 'Banana'].map((name, i) => ({ id: `r${i}`, values: { name } }))

/** An extension that opens the editor with its own text (`Extension.doc`). */
const saying = (text: string): Extension => ({
	name: `says-${text}`,
	doc: (ctx) => ctx.schema.node('doc', null, [ctx.schema.node('paragraph', null, [ctx.schema.text(text)])]),
})

class RowSource extends MemorySource {
	editorExtensions = [saying('every row')]
	asked: string[] = []
	editorExtensionsFor(row: string) {
		this.asked.push(row)
		return row === 'r0' ? [saying(`only ${row}`)] : undefined
	}
}

async function open(row: string) {
	const s = new RowSource(structuredClone(FIELDS), structuredClone(ROWS))
	const view = $state(makeView(s.fields, { kind: 'list' }))
	view.openIn = 'page'
	const r = render(ViewHost, { props: { source: s, view, opened: row } })
	flushSync()
	const editor = await vi.waitFor(() => {
		const el = r.container.ownerDocument.querySelector('[data-testid="page-editor"] .pm-doc')
		if (!el?.textContent) throw new Error('no editor yet')
		return el
	}, { timeout: 5000 })
	return { s, text: editor.textContent }
}

describe('DataSource.editorExtensionsFor', () => {
	it("gives a row's page its own extensions", async () => {
		const { s, text } = await open('r0')
		expect(text).toBe('only r0')
		expect(s.asked).toContain('r0')
	})

	it('falls back on the source-wide ones when it gives none', async () => {
		const { text } = await open('r1')
		expect(text).toBe('every row')
	})
})
