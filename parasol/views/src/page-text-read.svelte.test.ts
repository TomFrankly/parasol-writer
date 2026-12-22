// A row page's text that can't be changed (ViewHost's `pageText="read"`, and `readOnly`): the row's
// text shows, not editable and with no "Write, or type / for blocks" line, and a row with no text
// draws no editor at all. With `pageText="read"` the properties stay editable.
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { cleanup, render } from '@testing-library/svelte'
import { flushSync } from 'svelte'
import ViewHost from './ViewHost.svelte'
import { MemorySource } from './sources/memory.svelte'
import { makeView, type Field } from './core'
import { ViewModel } from './view-model.svelte'
import { blankText } from './page/page-editor'
import { QuerySource } from './sources/query.svelte'
import { answerFromSource } from './core'
import { loadAll } from './load-all'

beforeAll(loadAll)
afterEach(cleanup)

const FIELDS: Field[] = [
	{ id: 'name', name: 'Name', type: 'text', primary: true },
	{ id: 'seen', name: 'Seen', type: 'checkbox' },
]
const para = (text: string) => ({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] })

function source() {
	const s = new MemorySource(structuredClone(FIELDS), [
		{ id: 'r0', values: { name: 'Glimmerfox', seen: false } },
		{ id: 'r1', values: { name: 'Bramblehog', seen: false } },
	])
	s.setBody('r0', para('It hides in tall grass.'))
	return s
}

/** Opens a row as a full page and waits for the editor to load (or for its page to draw without one). */
async function open(row: string, props: { pageText?: 'edit' | 'read'; readOnly?: boolean } = {}) {
	const s = source()
	const view = $state(makeView(s.fields, { kind: 'list' }))
	view.openIn = 'page'
	const setBody = vi.spyOn(s, 'setBody')
	const r = render(ViewHost, { props: { source: s, view, opened: row, ...props } })
	flushSync()
	const doc = r.container.ownerDocument
	// The editor's chunk is loaded once the page is drawn; wait for the properties, then a moment more for the text.
	await vi.waitFor(() => {
		if (!doc.querySelector('[data-testid="page-properties"]')) throw new Error('no page yet')
	}, { timeout: 5000 })
	await vi.waitFor(() => {
		if (row === 'r0' || !props.pageText && !props.readOnly) {
			if (!doc.querySelector('[data-testid="page-editor"] .pm-doc')) throw new Error('no editor yet')
		}
	}, { timeout: 5000 })
	await new Promise((r) => setTimeout(r, 50))
	return { s, doc, setBody, editor: () => doc.querySelector<HTMLElement>('[data-testid="page-editor"] .pm-doc') }
}

describe('blankText', () => {
	it('is true for no page, no blocks or one empty paragraph, and false for any text', () => {
		expect(blankText(null)).toBe(true)
		expect(blankText(undefined)).toBe(true)
		expect(blankText({ type: 'doc' })).toBe(true)
		expect(blankText({ type: 'doc', content: [] })).toBe(true)
		expect(blankText({ type: 'doc', content: [{ type: 'paragraph' }] })).toBe(true)
		expect(blankText(para('Hi'))).toBe(false)
		expect(blankText({ type: 'doc', content: [{ type: 'paragraph' }, { type: 'paragraph' }] })).toBe(false)
		expect(blankText({ type: 'doc', content: [{ type: 'heading', attrs: { level: 1 } }] })).toBe(false)
	})
})

describe('the view model', () => {
	it('locks the text for pageText="read" and for a read-only view, not otherwise', () => {
		const s = source()
		const vm = new ViewModel(s, makeView(s.fields))
		expect(vm.textLocked).toBe(false)
		vm.pageText = 'read'
		expect(vm.textLocked).toBe(true)
		expect(vm.source.can.edit).toBe(true)
		expect(new ViewModel(s, makeView(s.fields), { readOnly: true }).textLocked).toBe(true)
	})
})

describe("a row page's text", () => {
	it('is the editor, with its empty line, by default', async () => {
		const { editor } = await open('r1')
		expect(editor()?.getAttribute('contenteditable')).toBe('true')
		expect(editor()?.querySelector('[data-placeholder="Write, or type / for blocks"]')).not.toBeNull()
	})

	it('pageText="read" shows the row\'s text, not editable, and keeps the properties editable', async () => {
		const { doc, editor, setBody } = await open('r0', { pageText: 'read' })
		expect(editor()?.textContent).toBe('It hides in tall grass.')
		expect(editor()?.getAttribute('contenteditable')).toBe('false')
		expect(editor()?.getAttribute('aria-readonly')).toBe('true')
		expect(doc.querySelector('[data-placeholder="Write, or type / for blocks"]')).toBeNull()
		expect(setBody).not.toHaveBeenCalled()
		// The properties are still the person's: their names open Edit property, as in any editable view.
		expect(doc.querySelector('[data-testid="page-prop-name-seen"]')).not.toBeNull()
	})

	it('pageText="read" draws no editor for a row with no text', async () => {
		const { doc, editor } = await open('r1', { pageText: 'read' })
		expect(editor()).toBeNull()
		expect(doc.querySelector('[data-testid="page-editor"]')).toBeNull()
		expect(doc.querySelector('[data-placeholder="Write, or type / for blocks"]')).toBeNull()
	})

	it('readOnly does the same: the text without its empty line, and no editor for none', async () => {
		const shown = await open('r0', { readOnly: true })
		expect(shown.editor()?.getAttribute('contenteditable')).toBe('false')
		expect(shown.doc.querySelector('[data-placeholder="Write, or type / for blocks"]')).toBeNull()
		cleanup()
		const empty = await open('r1', { readOnly: true })
		expect(empty.doc.querySelector('[data-testid="page-editor"]')).toBeNull()
	})
})

describe('a row page whose text can’t be read', () => {
	it('shows the error in place of an editor, and the text once a try works', async () => {
		const rows = source()
		let broken = true
		const s = new QuerySource('x', structuredClone(FIELDS), {
			query: async (req) => answerFromSource(rows, req),
			records: async (req) => {
				if (broken && req.body) throw new Error('The database is busy.')
				return { rows: [], labels: {}, bodies: { r0: rows.body('r0') } }
			},
			saveBody: async () => {},
		})
		s.want(0, 2)
		await vi.waitFor(() => expect(s.has('r0')).toBe(true))
		const view = $state(makeView(s.fields, { kind: 'list' }))
		view.openIn = 'page'
		const { container } = render(ViewHost, { props: { source: s, view, opened: 'r0' } })
		const doc = container.ownerDocument
		const card = () => doc.querySelector<HTMLElement>('[data-testid="error-card"]')
		await vi.waitFor(() => expect(card()?.textContent).toContain('The database is busy.'), { timeout: 5000 })
		// Nothing to type in: a page typed here would replace the text that wasn't read.
		await new Promise((r) => setTimeout(r, 50))
		expect(doc.querySelector('[data-testid="page-editor"]')).toBeNull()
		broken = false
		card()!.querySelector<HTMLElement>('[data-testid="error-retry"]')!.click()
		await vi.waitFor(() => expect(doc.querySelector('[data-testid="page-editor"] .pm-doc')?.textContent).toContain('It hides in tall grass.'), { timeout: 5000 })
		expect(card()).toBeNull()
	})
})
