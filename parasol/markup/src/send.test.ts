/** Markup's Send: the note each mark becomes, and the queue moving to the Sent list. */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { checkAgent, notePayload, sendMarks, titleOf } from './send.svelte'
import { configureMarkup, markup, pickNote, type Mark } from './state.svelte'

const page = { url: 'http://localhost:5727/?w=spike', theme: 'dark' as const, viewport: { width: 1280, height: 800, dpr: 2 } }

const note = (id: string, text: string, extra: Partial<Mark> = {}): Mark => ({
	id,
	kind: 'note',
	note: text,
	element: 'the “Save” button',
	at: 'apps/web/src/Form.svelte:12:4',
	usedFrom: ['apps/web/src/App.svelte:3'],
	created: '2026-12-07T10:00:00.000Z',
	...extra
})

afterEach(() => {
	localStorage.clear()
	configureMarkup({ storageKey: 'parasol-markup', send: undefined })
	markup.marks = []
	markup.sent = []
	markup.settings = {}
})

describe('titleOf', () => {
	it('takes the first line', () => {
		expect(titleOf('\n  Make this bigger  \nIt is hard to read')).toBe('Make this bigger')
	})
	it('cuts a long line at a word', () => {
		const t = titleOf('The save button should sit on the right of the form footer and use the primary color like other dialogs do')
		expect(t.length).toBeLessThanOrEqual(81)
		expect(t.endsWith('…')).toBe(true)
		expect(t).not.toMatch(/\s…$/)
	})
})

describe('notePayload', () => {
	it('carries a picked note’s source, chain, selector and box', () => {
		const m = note('a1', 'Too much padding\nHalve it', {
			pick: {
				source: 'apps/web/src/Form.svelte:12',
				chain: ['apps/web/src/App.svelte:3', 'apps/web/src/Form.svelte:12'],
				selector: 'main > form > button:nth-of-type(2)',
				box: { x: 10, y: 20, width: 80, height: 32 },
				viewport: { width: 1024, height: 700, dpr: 1 }
			},
			shot: true
		})
		const shot = new Blob(['png'], { type: 'image/png' })
		const p = notePayload(m, shot, page)
		expect(p).toMatchObject({
			id: 'a1',
			title: 'Too much padding',
			text: 'Too much padding\nHalve it',
			source: 'apps/web/src/Form.svelte:12',
			chain: ['apps/web/src/App.svelte:3', 'apps/web/src/Form.svelte:12'],
			selector: 'main > form > button:nth-of-type(2)',
			box: { x: 10, y: 20, width: 80, height: 32 },
			viewport: { width: 1024, height: 700, dpr: 1 },
			url: page.url,
			theme: 'dark',
			shot
		})
		expect(p.report).toContain('- Selector: `main > form > button:nth-of-type(2)`')
	})
	it('falls back to Svelte’s tags for a note that wasn’t picked', () => {
		const p = notePayload(note('b2', 'Reword'), null, page)
		expect(p).toMatchObject({ source: 'apps/web/src/Form.svelte:12:4', chain: ['apps/web/src/App.svelte:3'], selector: null, box: null, viewport: page.viewport, shot: null })
	})
	it('words an edit mark as a change', () => {
		const p = notePayload({ ...note('c3', ''), kind: 'edit', note: undefined, from: 'Colour', to: 'Color' }, null, page)
		expect(p.title).toBe('Change “Colour” to “Color”')
	})
})

describe('sendMarks', () => {
	it('moves the notes that went to Sent and keeps the rest queued', async () => {
		const onsend = vi.fn(async (notes: { id: string }[], _settings: Record<string, boolean | string>) =>
			notes.map((n) => (n.id === 'a' ? { id: 'a', ok: true, task: { id: 'task:1', label: 'Fix it' }, agent: true } : { id: n.id, ok: false, error: 'No project' }))
		)
		const status = vi.fn(async () => ({ a: { state: 'fixing' as const, message: 'On it' } }))
		configureMarkup({ send: { onsend, status, options: [{ id: 'tasks', label: 'Add as tasks', type: 'switch', default: true }] } })
		markup.marks = [note('a', 'One'), note('b', 'Two')]
		const r = await sendMarks()
		expect(r).toEqual({ sent: 1, failed: 1, error: 'No project' })
		expect(onsend.mock.calls[0][1]).toEqual({ tasks: true })
		expect(markup.marks.map((m) => m.id)).toEqual(['b'])
		expect(markup.sent).toMatchObject([{ id: 'a', task: { id: 'task:1' }, agent: true, state: 'queued' }])
		await checkAgent()
		expect(status).toHaveBeenCalledWith(['a'])
		expect(markup.sent[0]).toMatchObject({ state: 'fixing', message: 'On it' })
		expect(JSON.parse(localStorage.getItem('parasol-markup') ?? '{}').sent[0].state).toBe('fixing')
	})
	it('keeps a note changed while it was on its way, and puts what went in Sent', async () => {
		configureMarkup({
			send: {
				onsend: async (notes) => {
					markup.marks[0].note = 'One, and the other button too'
					return notes.map((n) => ({ id: n.id, ok: true }))
				}
			}
		})
		markup.marks = [note('a', 'One'), note('b', 'Two')]
		await sendMarks()
		expect(markup.marks.map((m) => m.note)).toEqual(['One, and the other button too'])
		expect(markup.sent.map((m) => m.note)).toEqual(['One', 'Two'])
		await sendMarks()
		expect(markup.sent.map((m) => m.id)).toEqual(['b', 'a'])
	})
	it('keeps everything queued when the app throws', async () => {
		configureMarkup({ send: { onsend: async () => Promise.reject(new Error('offline')) } })
		markup.marks = [note('a', 'One')]
		expect(await sendMarks()).toEqual({ sent: 0, failed: 1, error: 'offline' })
		expect(markup.marks).toHaveLength(1)
	})
})

describe('pickNote', () => {
	it('turns markup on with the Note tool for one pick', () => {
		pickNote()
		expect(markup).toMatchObject({ on: true, tool: 'note', once: true })
	})
})
