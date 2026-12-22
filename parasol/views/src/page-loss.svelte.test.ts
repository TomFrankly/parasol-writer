// A row's page open in a view, with the source's data changing under it: what's typed stays.
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { cleanup, render } from '@testing-library/svelte'
import { flushSync } from 'svelte'
import ViewHost from './ViewHost.svelte'
import { MemorySource } from './sources/memory.svelte'
import { QuerySource, type QueryTransport } from './sources/query.svelte'
import { answerFromSource, makeView, type Field } from './core'
import { loadAll } from './load-all'

beforeAll(loadAll)
afterEach(cleanup)
vi.setConfig({ testTimeout: 15_000 })

const FIELDS: Field[] = [{ id: 'name', name: 'Name', type: 'text', primary: true }]
const para = (text: string) => ({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] })
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))
const data = () => {
	const s = new MemorySource(structuredClone(FIELDS), [
		{ id: 'r0', values: { name: 'One' } },
		{ id: 'r1', values: { name: 'Two' } },
	])
	s.setBody('r0', para('First page.'))
	s.setBody('r1', para('Second page.'))
	return s
}
const editor = async (container: HTMLElement) => {
	const el = () => container.ownerDocument.querySelector<HTMLElement>('[data-testid="page-editor"] .pm-doc')
	await vi.waitFor(() => {
		if (!el()) throw new Error('no editor yet')
	}, { timeout: 5000 })
	await wait(50)
	return el()!
}
/** Types at the end of the page shown, as an input event the editor reads. */
const type = async (container: HTMLElement, text: string) => {
	const el = await editor(container)
	const p = el.querySelector('p:last-of-type')!
	const t = [...p.childNodes].find((n) => n.nodeType === 3) as Text
	t.data += text
	await wait(40) // The editor's own observer reads the change.
	flushSync()
}

describe('a row page over a QuerySource', () => {
	const open = async (sync: { delay?: number } = {}) => {
		const db = data()
		const saved: string[] = []
		const errors = { fail: false }
		const transport: QueryTransport = {
			query: async (req) => answerFromSource(db, req),
			records: async ({ ids, body }) => {
				const answer = { rows: ids.map((id) => ({ id, values: { ...db.data.find((r) => r.id === id)!.values } })), labels: {}, ...(body ? { bodies: Object.fromEntries(ids.map((id) => [id, JSON.parse(JSON.stringify(db.body(id) ?? null))])) } : {}) }
				await wait(sync.delay ?? 1)
				return answer
			},
			write: async ({ edits }) => {
				if (errors.fail) throw new Error('offline')
				db.write(edits)
				return { rows: [], labels: {} }
			},
			saveBody: async ({ row, doc }) => {
				if (errors.fail) throw new Error('offline')
				saved.push(JSON.stringify(doc))
				db.setBody(row, JSON.parse(JSON.stringify(doc)))
			},
		}
		const source = new QuerySource('app', structuredClone(FIELDS), transport)
		source.want(0, 2)
		await vi.waitFor(() => expect(source.has('r0')).toBe(true))
		const view = $state(makeView(source.fields, { kind: 'list' }))
		view.openIn = 'page'
		const r = render(ViewHost, { props: { source, view, opened: 'r0' } })
		flushSync()
		await editor(r.container)
		return { db, source, saved, errors, ...r }
	}
	it('typing works in this test at all', async () => {
		const { container, db } = await open()
		await type(container, ' typed')
		await wait(1300)
		expect(JSON.stringify(db.body('r0'))).toContain('First page. typed')
	})
	it('the page changed elsewhere while someone types here: what they typed stays on screen and is saved', async () => {
		const { container, db, source } = await open({ delay: 250 })
		db.setBody('r0', para('First page. From the phone.'))
		source.refreshBodies(['r0'])
		await wait(10)
		await type(container, ' typed') // Still in the editor's pause as the answer comes.
		await wait(1500)
		flushSync()
		const shown = (await editor(container)).textContent
		await type(container, ' more')
		await wait(1500)
		expect.soft(shown).toContain('typed')
		expect(JSON.stringify(db.body('r0'))).toContain('typed more')
	})
	it('a page that can’t be saved says so on the page', async () => {
		const { container, errors } = await open()
		errors.fail = true
		await type(container, ' typed')
		await wait(1500)
		flushSync()
		expect(container.ownerDocument.body.textContent).toContain('offline')
	})
	it('a title that can’t be saved: what was typed isn’t taken away without a word on the page', async () => {
		const { container, source, errors } = await open()
		errors.fail = true
		source.write([{ row: 'r0', field: 'name', value: 'A long new title' }])
		await wait(50)
		flushSync()
		const text = container.ownerDocument.body.textContent!
		const fieldText = [...container.ownerDocument.querySelectorAll('textarea,input')].map((e) => (e as HTMLInputElement).value).join(' ')
		expect((text + fieldText).includes('A long new title') || text.includes('offline')).toBe(true)
	})
})

describe('a row page over a MemorySource', () => {
	it('switching rows mid-typing hands the text to the row it was typed in', async () => {
		const s = data()
		const view = $state(makeView(s.fields, { kind: 'list' }))
		view.openIn = 'page'
		const r = render(ViewHost, { props: { source: s, view, opened: 'r0' } as Record<string, unknown> as never })
		flushSync()
		await type(r.container, ' typed')
		await r.rerender({ source: s, view, opened: 'r1' } as never)
		flushSync()
		await wait(600)
		expect(JSON.stringify(s.body('r0'))).toContain('First page. typed')
		expect(JSON.stringify(s.body('r1'))).toContain('Second page.')
		expect(JSON.stringify(s.body('r1'))).not.toContain('typed')
	})
	it('deleting the row mid-typing, then undo, has the text back', async () => {
		const s = data()
		const view = $state(makeView(s.fields, { kind: 'list' }))
		view.openIn = 'page'
		const r = render(ViewHost, { props: { source: s, view, opened: 'r0' } as never })
		flushSync()
		await type(r.container, ' typed')
		s.removeRows(['r0'])
		flushSync()
		await wait(600)
		s.undo()
		flushSync()
		if (!s.rows.includes('r0')) s.undo()
		await wait(100)
		expect(s.rows).toContain('r0')
		expect(JSON.stringify(s.body('r0'))).toContain('First page. typed')
	})
})
