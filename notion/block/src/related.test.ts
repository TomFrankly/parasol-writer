import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { StoredPage } from '../../../src/lib/blocks/page-store'
import { Cache } from './cache'
import { everyRow, type Chunk } from './every-row'
import { fakeNotion } from './fake'
import { PLAIN, type Layout } from './layout'
import { NotionVault } from './notion-vault'
import { relate, type RawNote, type RawState } from './related'

const later = (ms = 0) => vi.advanceTimersByTimeAsync(ms)
beforeEach(() => void vi.useFakeTimers({ now: new Date('2026-12-22T12:00:00Z') }))
afterEach(() => void vi.useRealTimers())

/** Two databases beside the notes, and one of both (folders are the tags that are Areas). */
const TWO: Layout = { ...PLAIN, folders: 'database', tags: 'database', parents: true }
const ONE: Layout = { ...PLAIN, folders: 'tags', tags: 'database', folderTypes: ['Area'], tagType: 'Resource', parents: true }

type Row = { id: string; values: Record<string, unknown> }
type Db = { fields: { id: string; options?: { id: string; label: string; hue?: string }[] }[]; rows: Row[] }
async function writer(layout: Layout, notion = fakeNotion(layout), kept = new Map<string, string>()) {
	const news: string[] = []
	const said: string[] = []
	const storage = { getItem: (k: string): string | null => kept.get(k) ?? null, setItem: (k: string, v: string): void => void kept.set(k, v), removeItem: (k: string): void => void kept.delete(k) }
	const vault = new NotionVault(Promise.resolve(notion), new Cache('test'), storage, (keys) => news.push(...keys), (m) => said.push(m), undefined, layout)
	const call = async <T,>(op: string, ...args: unknown[]): Promise<T> => {
		const done = vault.call<T>(op, ...args)
		done.catch(() => {})
		await later(3000)
		return done
	}
	void vault.open()
	await later(1000)
	const folders = async () => (await call<StoredPage[]>('pages')).filter((p) => p.kind === 'database')
	const folder = async (title: string) => (await folders()).find((p) => p.title === title)!
	const open = async (title: string) => call<Db>('openDb', (await folder(title)).id)
	const tags = (db: Db) => db.fields.find((f) => f.id === 'tags')!.options!
	let raw!: RawState
	notion.tables.watch((s) => (raw = s))
	await later(500)
	const note = (id: string) => raw.notes.find((n) => n.id === id)!
	news.length = 0
	return { notion, news, said, kept, call, folders, folder, open, tags, note, notes: () => raw.notes }
}

for (const [name, layout] of [['databases of their own', TWO], ['one database for both', ONE]] as const) {
	const linksOf = (n: RawNote) => (layout === ONE ? n.tagLinks : n.folderLinks)!.ids
	const where = layout === ONE ? 'tags' : 'folders'

	it(`shows folders and tags from ${name}`, async () => {
		const w = await writer(layout)
		expect((await w.folders()).map((f) => f.title).sort()).toEqual(['No Folder', 'Notes', 'Projects'])
		const db = await w.open('Notes')
		expect(db.rows.map((r) => [r.values.name, r.values.tags])).toEqual([['Everyday formatting', ['page-test']], ['Notion-only blocks', ['page-test', 'page-notion']]])
		expect(w.tags(db).map((t) => t.label).sort()).toEqual(['notion', 'test', 'travel'])
	})

	it(`makes, renames and nests folders as pages, with ${name}`, async () => {
		const w = await writer(layout)
		const parent = (await w.folder('Projects')).id
		const id = crypto.randomUUID()
		await w.call('put', [{ id, parent, order: 'z', kind: 'database', title: 'Ideas', folder: true }])
		const page = w.notion.pages[where].find((p) => p.title === 'Ideas')!
		// Writer starts a new folder off with no tags, and is given the ones there are.
		w.news.length = 0
		await w.call('change', id, { fields: [{ id: 'tags', name: 'Tags', type: 'multi', options: [] }] })
		expect(w.said).toEqual([])
		expect(w.news).toContain(`db:${id}`)
		expect(w.tags(await w.open('Ideas'))).toHaveLength(3)
		expect(page.parent).toBe('page-projects')
		if (layout === ONE) expect(page.type).toBe('Area')
		expect((await w.folders()).filter((f) => f.title === 'Ideas').map((f) => f.id)).toEqual([id])
		await w.call('change', id, { rows: [{ id: 'r1', values: { name: 'First' } }] })
		expect(linksOf(w.notes().find((n) => n.title === 'First')!)).toEqual([page.id])
		await w.call('put', [{ ...(await w.folder('Ideas')), title: 'Plans, big', parent: null }])
		expect(w.notion.pages[where].find((p) => p.id === page.id)).toMatchObject({ title: 'Plans, big', parent: null })
		// The next visit has the same folder.
		const again = await writer(layout, w.notion, w.kept)
		expect((await again.folder('Plans, big')).id).toBe(id)
	})

	it(`makes and renames tags as pages, with ${name}`, async () => {
		const w = await writer(layout)
		const [db, at] = [await w.open('Projects'), (await w.folder('Projects')).id]
		const values = db.rows[0].values
		await w.call('change', at, { fields: db.fields.map((f) => (f.id === 'tags' ? { ...f, options: [...f.options!, { id: 'x1', label: 'fresh, new', hue: 'red' }] } : f)), rows: [{ id: 'fake-2', values: { ...values, tags: ['page-travel', 'x1'] } }] })
		const page = w.notion.pages.tags.find((p) => p.title === 'fresh, new')!
		if (layout === ONE) expect(page.type).toBe('Resource')
		expect(w.note('fake-2').tagLinks!.ids.filter((x) => x !== 'page-projects').sort()).toEqual(['page-travel', page.id].sort())
		expect(linksOf(w.note('fake-2'))).toContain('page-projects')
		const now = await w.open('Projects')
		expect(now.rows[0].values.tags).toEqual(['page-travel', 'x1'])
		expect(w.tags(now).filter((t) => t.label === 'fresh, new')).toEqual([{ id: 'x1', key: page.id, label: 'fresh, new', hue: 'red' }])
		await w.call('change', at, { fields: now.fields.map((f) => (f.id === 'tags' ? { ...f, options: f.options!.map((o) => (o.id === 'x1' ? { ...o, label: 'older' } : o)) } : f)) })
		expect(w.notion.pages.tags.find((p) => p.id === page.id)!.title).toBe('older')
	})

	it(`moves a note between folders and keeps what else it's related to, with ${name}`, async () => {
		const w = await writer(layout)
		const key = layout === ONE ? 'tagLinks' : 'folderLinks'
		// Something Writer doesn't show, such as a page the viewer can't see.
		await Promise.all([w.notion.tables.update('fake-0', { [key]: [...w.note('fake-0')[key]!.ids, 'unseen'] }), later(500)])
		const row = (await w.open('Notes')).rows[0]
		await w.call('change', (await w.folder('Projects')).id, { rows: [{ id: 'fake-0', values: row.values }] })
		const ids = w.note('fake-0')[key]!.ids
		expect(ids).toContain('unseen')
		expect(ids).toContain('page-projects')
		expect(ids).not.toContain('page-notes')
		expect((await w.open('Projects')).rows.map((r) => r.id)).toContain('fake-0')
	})

	it(`takes in a folder and a tag made, renamed and removed in Notion, with ${name}`, async () => {
		const w = await writer(layout)
		const { tables } = w.notion
		await Promise.all([tables.createPage(where, { title: 'Made there', type: 'Area', parent: 'page-notes' }), tables.updatePage('tags', 'page-test', { title: 'tested' }), tables.updatePage(where, 'page-notes', { title: 'Journal' }), later(500)])
		const made = await w.folder('Made there')
		expect(made.parent).toBe((await w.folder('Journal')).id)
		expect(w.news).toContain(`page:${made.id}`)
		expect(w.tags(await w.open('Journal')).map((t) => t.label)).toContain('tested')
		await Promise.all([tables.archivePage(where, w.notion.pages[where].find((p) => p.title === 'Made there')!.id), later(500)])
		expect(await w.folder('Made there')).toBeUndefined()
	})

	it(`deletes a folder for good, but not a note that's in another too, with ${name}`, async () => {
		const w = await writer(layout)
		const key = layout === ONE ? 'tagLinks' : 'folderLinks'
		await Promise.all([w.notion.tables.update('fake-1', { [key]: ['page-notes', 'page-projects'] }), later(500)])
		await w.call('drop', [(await w.folder('Notes')).id])
		expect(w.notes().map((n) => n.id)).toEqual(['fake-1', 'fake-2', 'fake-3'])
		expect((await w.open('Projects')).rows.map((r) => r.id).sort()).toEqual(['fake-1', 'fake-2'])
		expect(w.notion.pages[where].find((p) => p.id === 'page-notes')!.archived).toBe(true)
		expect(await w.folder('Notes')).toBeUndefined()
	})
}

it('keeps a tag’s page when the tag is deleted in Writer, and says so', async () => {
	const w = await writer(TWO)
	const db = await w.open('Notes')
	await w.call('change', (await w.folder('Notes')).id, { fields: db.fields.map((f) => (f.id === 'tags' ? { ...f, options: f.options!.filter((o) => o.id !== 'page-travel') } : f)) })
	expect(w.notion.pages.tags.map((p) => p.title)).toContain('travel')
	expect(w.said[0]).toContain('“travel” is still in your tags database')
	expect(w.tags(await w.open('Notes')).map((t) => t.label)).toContain('travel')
})

it('won’t write back a list of related pages that Notion cut short', async () => {
	const w = await writer(TWO)
	const raw = w.note('fake-0')
	raw.folderLinks = { ids: ['page-notes'], cut: true }
	await Promise.all([w.notion.tables.update('fake-3', { title: 'x' }), later(500)])
	const row = (await w.open('Notes')).rows[0]
	await expect(w.call('change', (await w.folder('Projects')).id, { rows: [{ id: 'fake-0', values: row.values }] })).rejects.toThrow('more pages than Notion lists')
})

it('starts folders over when an earlier build kept them as options', async () => {
	const plain = await writer(PLAIN)
	expect((await plain.folders()).map((f) => f.title)).toContain('Notes')
	const w = await writer(TWO, undefined, plain.kept)
	expect((await w.folders()).filter((f) => f.title === 'Notes')).toHaveLength(1)
	expect(w.tags(await w.open('Notes')).map((t) => t.label).sort()).toEqual(['notion', 'test', 'travel'])
})

it('tells apart two tags with one name', () => {
	const { tags } = relate({ notes: [], folders: [], tags: [{ id: 'b', title: 'Work' }, { id: 'a', title: 'work' }] }, TWO)
	expect(tags).toEqual([{ key: 'b', title: 'Work (2)' }, { key: 'a', title: 'work' }])
})

it('reads every row of a database with more than one query gives, and follows it', () => {
	type R = { id: string; created: string }
	const MOST = 999
	const at = (i: number) => new Date(Date.parse('2026-01-01T00:00:00Z') + i * 60_000).toISOString()
	let all: R[] = Array.from({ length: 2500 }, (_, i) => ({ id: `r${i}`, created: at(i) }))
	const live = new Set<() => void>()
	const got: Chunk<R>[] = []
	const stop = everyRow<R>(
		(before, onchange) => {
			const run = () => {
				const match = all.filter((r) => !before || r.created <= before).sort((a, b) => b.created.localeCompare(a.created))
				onchange({ status: 'ready', more: match.length > MOST, rows: match.slice(0, MOST) })
			}
			live.add(run)
			run()
			return () => void live.delete(run)
		},
		(c) => got.push(c),
	)
	expect(got.every((c) => c.rows.length === 2500)).toBe(true)
	expect(got.at(-1)!.more).toBe(false)
	// Enough new ones to push the first query past where the second starts.
	for (let n = 0; n < 150; n++) {
		all = [{ id: `new${n}`, created: at(3000 + n) }, ...all]
		;[...live].forEach((run) => run())
		expect(got.at(-1)!.rows).toHaveLength(2501 + n)
	}
	all = all.slice(0, 500)
	;[...live].forEach((run) => run())
	expect(got.at(-1)!.rows).toHaveLength(500)
	stop()
	expect(live.size).toBe(0)
})
