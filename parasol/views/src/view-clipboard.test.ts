// @vitest-environment jsdom
// Copy link to view: what goes on the clipboard, read back from a paste, and the view a paste makes.
import { describe, expect, it } from 'vitest'
import { groupBy, makeView, rememberLayout, setHidden, type ViewConfig } from './core/view'
import type { Field } from './core/model'
import { decodeViewClip, encodeViewClip, makeViewClip, pastedView, readViewClip, VIEW_TYPE, viewClipHtml, viewClipLabel } from './view-clipboard'

const FIELDS: Field[] = [
	{ id: 'title', name: 'Title', type: 'text', primary: true },
	{ id: 'status', name: 'Status', type: 'choice', options: [] },
	{ id: 'owner', name: 'Owner', type: 'text' },
	{ id: 'due', name: 'Due', type: 'date' },
]

/** A board grouped by status, filtered and sorted, with Owner hidden, that has also been a table. */
function boardView(): ViewConfig {
	const v = makeView(FIELDS, { name: 'Open by status', kind: 'table' })
	rememberLayout(v, 'board')
	groupBy(v, FIELDS[1])
	setHidden(v, 'owner', true)
	v.filters = [{ id: 'f1', field: 'title', op: 'contains', value: 'a' }]
	v.match = 'all'
	v.sorts = [{ field: 'due', dir: 'desc' }]
	v.search = 'typing'
	v.page = 'page:p1'
	v.scope = [{ id: 's1', field: 'owner', op: 'is', value: 'me' }]
	return v
}

const clipOf = (view = boardView()) => makeViewClip({ workspace: 'acme', database: 'tasks', databaseName: 'Tasks', view, link: 'http://localhost:5748/?w=acme#/tasks/v1' })

/** A paste's data, as a paste event has it. */
const data = (items: Record<string, string>) => ({ getData: (t: string) => items[t] ?? '' })

describe('Copy link to view: the clipboard', () => {
	it('carries the workspace, the database and the whole saved view, never what was being typed or where it sat', () => {
		const view = boardView()
		const clip = clipOf(view)
		expect(clip).toMatchObject({ v: 1, workspace: 'acme', database: 'tasks', databaseName: 'Tasks', link: 'http://localhost:5748/?w=acme#/tasks/v1' })
		const saved = JSON.parse(JSON.stringify(view)) as ViewConfig
		expect(clip.view).toMatchObject({ id: view.id, name: 'Open by status', kind: 'board', filters: saved.filters, sorts: saved.sorts, group: saved.group, fields: saved.fields, layouts: saved.layouts })
		expect(clip.view.layouts?.table).toBeDefined()
		expect(clip.view.search).toBe('')
		expect(clip.view.page).toBeUndefined()
		expect(clip.view.scope).toBeUndefined()
		// A copy: the view itself is left as it was.
		expect(view.search).toBe('typing')
	})

	it('reads back the same from its own type', () => {
		const clip = clipOf()
		expect(decodeViewClip(encodeViewClip(clip))).toEqual(clip)
		expect(readViewClip(data({ [VIEW_TYPE]: encodeViewClip(clip), 'text/plain': clip.link }))).toEqual(clip)
	})

	it('reads back the same from its HTML (a copy the async clipboard made), whose link is the view’s', () => {
		const clip = clipOf()
		const html = viewClipHtml(clip)
		const a = new DOMParser().parseFromString(html, 'text/html').querySelector('a')!
		expect(a.getAttribute('href')).toBe(clip.link)
		expect(a.textContent).toBe('Tasks › Open by status')
		expect(viewClipLabel(clip)).toBe('Tasks › Open by status')
		expect(readViewClip(data({ 'text/html': `<meta charset="utf-8">${html}`, 'text/plain': clip.link }))).toEqual(clip)
	})

	it('is nothing for any other paste, or a broken one', () => {
		expect(readViewClip(data({ 'text/plain': 'http://localhost:5748/#/tasks/v1' }))).toBeNull()
		expect(readViewClip(data({ 'text/html': '<a href="x">x</a>' }))).toBeNull()
		expect(readViewClip(data({ [VIEW_TYPE]: '{"v":2}' }))).toBeNull()
		expect(readViewClip(data({ [VIEW_TYPE]: 'not json' }))).toBeNull()
		expect(decodeViewClip(JSON.stringify({ v: 1, database: 'tasks', link: 'x', view: { id: 'v' } }))).toBeNull()
		expect(readViewClip(null)).toBeNull()
	})
})

describe('a pasted view', () => {
	it('is a copy with a new id and everything else the same: layout, filters, sorts, grouping, properties, name', () => {
		const clip = clipOf()
		const pasted = pastedView(clip)
		expect(pasted.id).not.toBe(clip.view.id)
		expect(pasted.id).toMatch(/^view/)
		const { id: _a, ...rest } = pasted
		const { id: _b, ...was } = clip.view
		expect(rest).toEqual(was)
	})

	it('is its own: changing it leaves the copied view (and the clip) alone', () => {
		const clip = clipOf()
		const before = JSON.stringify(clip.view)
		const pasted = pastedView(clip)
		pasted.filters.push({ id: 'f2', field: 'status', op: 'is', value: 'Done' })
		pasted.sorts[0].dir = 'asc'
		pasted.name = 'Mine'
		expect(JSON.stringify(clip.view)).toBe(before)
		expect(pastedView(clip).filters).toHaveLength(1)
	})
})
