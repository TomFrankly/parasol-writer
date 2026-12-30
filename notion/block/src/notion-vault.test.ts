import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { Databases } from '../../../src/lib/blocks/databases.svelte'
import type { StoredPage, TrashedRecord } from '../../../src/lib/blocks/page-store'
import { Cache } from './cache'
import { fakeNotion } from './fake'
import type { NotionBlock as Json } from '@parasolui/editor/notion'
import { idFor, NotionVault } from './notion-vault'
import { PLAIN } from './layout'
import { SETTINGS } from './settings-sync'
import type { NoteRow } from './types'

const p = (text: string): Json => ({ type: 'paragraph', content: [{ type: 'text', text }] })
const doc = (...content: Json[]) => ({ type: 'doc', content })
const later = (ms = 0) => vi.advanceTimersByTimeAsync(ms)

beforeEach(() => void vi.useFakeTimers({ now: new Date('2026-12-22T12:00:00Z') }))
afterEach(() => void vi.useRealTimers())

/** Writer's own databases over the vault, over a stand-in for Notion. */
async function writer(notion = fakeNotion(PLAIN), kept = new Map<string, string>(), layout = PLAIN) {
	const told: string[] = []
	const said: string[] = []
	const calls: string[] = []
	for (const [name, api] of [['rows', notion.rows], ['bodies', notion.bodies]] as const)
		for (const [op, run] of Object.entries(api)) (api as unknown as Record<string, unknown>)[op] = (...args: unknown[]) => (calls.push(`${name}.${op} ${JSON.stringify(args).slice(0, 300)}`), (run as (...a: unknown[]) => unknown)(...args))
	let dbs!: Databases
	const storage = { getItem: (k: string): string | null => kept.get(k) ?? null, setItem: (k: string, v: string): void => void kept.set(k, v), removeItem: (k: string): void => void kept.delete(k) }
	const vault = new NotionVault(Promise.resolve(notion), new Cache('test'), storage, (keys) => {
		told.push(...keys)
		const rows = new Map<string, string[]>()
		for (const k of keys) {
			const m = /^(rec|text|db):([^/]+)(?:\/(.+))?$/.exec(k)
			if (m) rows.set(m[2], [...(rows.get(m[2]) ?? []), ...(m[3] ? [m[3]] : [])])
		}
		for (const [db, ids] of rows) void dbs?.take(db, ids)
	}, (m) => said.push(m), undefined, layout)
	const opening = vault.open()
	await later(1000)
	await opening
	const pages = await vault.call<StoredPage[]>('pages')
	dbs = new Databases(() => vault.call.bind(vault) as never, () => pages.filter((x) => x.kind === 'database').map((x) => ({ id: x.id, name: x.title })))
	const open = async (title: string) => {
		const db = dbs.get(pages.find((x) => x.title === title)!.id)
		await later(1000)
		return db
	}
	const rows = async () => {
		let now: NoteRow[] = []
		notion.rows.watch((s) => (now = s.rows))()
		notion.rows.watch((s) => s.status === 'ready' && (now = s.rows))
		await later(500)
		return now
	}
	calls.length = 0
	return { vault, dbs, open, pages, rows, told, said, calls, kept, notion, text: async (id: string) => (vi.advanceTimersByTimeAsync(200), (await notion.bodies.read(id)).markdown) }
}

it('makes a folder of each option, with one for the notes that have none', async () => {
	const w = await writer()
	expect(w.pages.map((x) => [x.kind, x.title])).toEqual([['database', 'Notes'], ['database', 'Projects'], ['database', 'No Folder'], ['all-notes', 'All Notes']])
	expect(new Set(w.pages.map((x) => x.id.length))).toEqual(new Set([36]))
	const s = (await w.open('Notes')).source
	expect(s.rows).toEqual(['fake-0', 'fake-1'])
	expect(s.cell('fake-1', 'name').value).toBe('Notion-only blocks')
	expect(s.cell('fake-1', 'tags').value).toEqual(['test', 'notion'])
})

it('saves only the block that was typed in, once, and Notion’s other blocks stay as they were', async () => {
	const w = await writer()
	const db = await w.open('Notes')
	void db.source.loadBody('fake-1')
	await later(500)
	const body = db.source.plainText('fake-1') as { content: Json[] }
	const was = await w.text('fake-1')
	w.calls.length = 0
	db.source.setBody('fake-1', { type: 'doc', content: [p('Before, changed.'), ...body.content.slice(1)] })
	await later(4000)
	expect(w.calls.filter((c) => c.startsWith('bodies.change'))).toEqual(['bodies.change ["fake-1",{"type":"update_content","update_content":{"content_updates":[{"old_str":"Before.","new_str":"Before, changed."}]}}]'])
	expect(await w.text('fake-1')).toBe(was.replace('Before.', 'Before, changed.'))
})

it('makes a note, names it, tags it and writes in it, all on one page', async () => {
	const w = await writer()
	const db = await w.open('Projects')
	const row = db.source.addRow()!
	await later(2500)
	db.source.write([{ row, field: 'name', value: 'New one' }])
	db.source.updateField('tags', { options: [...(db.source.fields.find((f) => f.id === 'tags')!.options ?? []), { id: 'x1', label: 'fresh', hue: 'red' }] })
	db.source.write([{ row, field: 'tags', value: ['x1'] }])
	db.source.setBody(row, doc(p('Hello')))
	await later(3000)
	const made = (await w.rows()).filter((n) => !/^fake-\d$/.test(n.id))
	expect(made.map((n) => [n.title, n.folder, n.tags.map((t) => t.label)])).toEqual([['New one', 'Projects', ['fresh']]])
	expect(await w.text(made[0].id)).toBe('Hello')
	expect(db.source.rows).toContain(row)
	expect(db.source.rows).toHaveLength(2)
	expect(db.source.plainText(row)).toEqual(doc(p('Hello')))
	// The next visit in this browser has it under the same id, once.
	const again = await writer(w.notion, w.kept)
	expect((await again.open('Projects')).source.rows).toContain(row)
})

it('moves a note as one page, and says nothing to Notion’s trash', async () => {
	const w = await writer()
	const [a, b] = [await w.open('Notes'), await w.open('Projects')]
	const text = a.source.readText('fake-0')
	await later(500)
	const row = b.source.addRow()!
	b.source.write([{ row, field: 'name', value: 'Everyday formatting' }, { row, field: 'created', value: a.source.cell('fake-0', 'created').value }])
	b.source.setBody(row, await text)
	void b.save()
	await later(1500)
	a.source.removeForGood(['fake-0'])
	await later(3000)
	expect(w.calls.filter((c) => /create|trash/.test(c))).toEqual([])
	const now = await w.rows()
	expect(now).toHaveLength(4)
	expect(now.find((n) => n.id === 'fake-0')).toMatchObject({ folder: 'Projects', title: 'Everyday formatting' })
	expect(b.source.rows).toContain(row)
	expect(a.source.rows).toEqual(['fake-1'])
})

it('takes in what changes in Notion: a name, a folder, a new note, a deleted one and a text', async () => {
	const w = await writer()
	const [a, b] = [await w.open('Notes'), await w.open('Projects')]
	void a.source.loadBody('fake-1')
	await later(500)
	void w.notion.rows.rename('fake-1', 'Renamed')
	void w.notion.rows.move('fake-0', 'Projects')
	void w.notion.bodies.trash('fake-2', true)
	void w.notion.rows.create('Made there', 'Notes')
	await later(1000)
	expect(a.source.cell('fake-1', 'name').value).toBe('Renamed')
	expect(a.source.rows).toHaveLength(2)
	expect(b.source.rows).toEqual(['fake-0'])
	;(globalThis as unknown as { notionEdit(id: string, md: string): void }).notionEdit('fake-1', '<b>Bold</b> there')
	await later(4000)
	expect(a.source.plainText('fake-1')).toEqual({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Bold', marks: [{ type: 'strong' }] }, { type: 'text', text: ' there' }] }] })
	expect(w.calls.filter((c) => /rename|move|change/.test(c)).filter((c) => !/Renamed|"fake-0","Projects"/.test(c))).toEqual([])
})

it('joins what was typed here with a change made in Notion at the same time', async () => {
	const w = await writer()
	const db = await w.open('Projects')
	void db.source.loadBody('fake-2')
	await later(500)
	;(globalThis as unknown as { notionEdit(id: string, md: string): void }).notionEdit('fake-2', 'Pack very light.\n\nBook the train.')
	db.source.setBody('fake-2', doc(p('Pack light.'), p('Book the train now.')))
	await later(6000)
	expect(await w.text('fake-2')).toBe('Pack very light.\n\nBook the train now.')
	expect(JSON.stringify(db.source.plainText('fake-2'))).toContain('Pack very light.')
})

it('puts a subpage back rather than delete it in Notion', async () => {
	const w = await writer()
	;(globalThis as unknown as { notionEdit(id: string, md: string): void }).notionEdit('fake-2', 'One\n\n<page url="https://www.notion.so/abc">\nSub\n</page>')
	const db = await w.open('Projects')
	void db.source.loadBody('fake-2')
	await later(4000)
	db.source.setBody('fake-2', doc(p('Two')))
	await later(4000)
	expect(await w.text('fake-2')).toBe('Two\n\n<page url="https://www.notion.so/abc">\nSub\n</page>')
	expect(w.said).toHaveLength(1)
	expect(JSON.stringify(db.source.plainText('fake-2'))).toContain('notion_page')
})

it('trashes a note in Notion, lists it, and brings it back with its text', async () => {
	const w = await writer()
	const db = await w.open('Projects')
	db.source.removeRows(['fake-2'])
	await later(3000)
	expect((await w.rows()).map((n) => n.id)).not.toContain('fake-2')
	expect((await w.vault.call<TrashedRecord[]>('trashedRecords')).map((t) => t.title)).toEqual(['Trip plan'])
	void w.dbs.restore(db.id, 'fake-2')
	await later(3000)
	expect((await w.rows()).map((n) => n.id)).toContain('fake-2')
	expect(db.source.rows).toEqual(['fake-2'])
	void db.source.loadBody('fake-2')
	await later(500)
	expect(JSON.stringify(db.source.plainText('fake-2'))).toContain('Book the train.')
	expect(await w.text('fake-2')).toBe('Pack light.\n\nBook the train.')
})

it('renames a folder on every note in it, and a folder made here gets its notes', async () => {
	const w = await writer()
	const notes = w.pages.find((x) => x.title === 'Notes')!
	void w.vault.call('put', [{ ...notes, title: 'Journal, daily' }])
	await later(2000)
	expect((await w.rows()).map((n) => n.folder)).toEqual(['Journal daily', 'Journal daily', 'Projects', null])
	expect((await w.vault.call<StoredPage[]>('pages')).filter((x) => x.kind === 'database')).toHaveLength(3)
	const id = crypto.randomUUID()
	void w.vault.call('put', [{ id, parent: null, order: 'z', kind: 'database', title: 'Ideas', folder: true }])
	void w.vault.call('change', id, { rows: [{ id: 'r1', values: { name: 'First' } }] })
	await later(2000)
	expect((await w.rows())[0]).toMatchObject({ title: 'First', folder: 'Ideas' })
})

it('sends a pasted picture as a file, and doesn’t send it again', async () => {
	const w = await writer()
	const db = await w.open('Projects')
	void db.source.loadBody('fake-2')
	await later(500)
	const image: Json = { type: 'image', attrs: { src: 'data:image/png;base64,iVBORw0KGgo=' } }
	db.source.setBody('fake-2', doc(p('Pack light.'), image))
	await later(4000)
	db.source.setBody('fake-2', doc(p('Pack.'), image))
	await later(4000)
	expect(w.calls.filter((c) => c.startsWith('bodies.upload'))).toHaveLength(1)
	expect(await w.text('fake-2')).toMatch(/^Pack\.\n\n!\[\]\(blob:/)
})

it('keeps a cover’s framing, and finds notes by title, tag and text', async () => {
	const w = await writer()
	const db = await w.open('Projects')
	db.source.write([{ row: 'fake-2', field: 'cover', value: { src: 'https://upload.wikimedia.org/a.jpg', focus: [0.2, 0.3] } as never }])
	await later(3000)
	expect((await w.rows()).find((n) => n.id === 'fake-2')!.cover).toBe('https://upload.wikimedia.org/a.jpg')
	const again = await writer(w.notion, w.kept)
	expect((await again.open('Projects')).source.cell('fake-2', 'cover').value).toMatchObject({ focus: [0.2, 0.3] })
	await later(5000)
	const find = async (q: string) => (await again.vault.call<{ hits: { title: string }[] }>('search', q)).hits.map((h) => h.title)
	expect(await find('trip')).toEqual(['Trip plan'])
	expect(await find('book train')).toEqual(['Trip plan'])
	expect(await find('travel')).toEqual(['Trip plan'])
})

it('reads tags’ icons again after another device changed them', async () => {
	const w = await writer()
	await w.vault.call('setSetting', 'tag-icons', '{"test":{"type":"icon","name":"lucide:rocket"}}')
	const key = SETTINGS['Tag icons']
	expect(w.kept.get(key)).toContain('rocket')
	w.kept.set(key, '{"test":{"type":"icon","name":"lucide:star"}}')
	w.told.length = 0
	w.vault.refresh(key)
	expect(w.told).toEqual(['setting:tag-icons'])
	expect(await w.vault.call('setting', 'tag-icons')).toContain('star')
})

it('gives a name the same id every time', () => expect(idFor('folder:Notes')).toBe(idFor('folder:Notes')))
