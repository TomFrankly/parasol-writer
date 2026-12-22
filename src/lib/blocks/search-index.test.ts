import { beforeAll, describe, expect, it, vi } from 'vitest'
import sqlite3InitModule, { type Database } from '@sqlite.org/sqlite-wasm'
import { PageStore, type StoredPage } from './page-store'

let sqlite3: Awaited<ReturnType<typeof sqlite3InitModule>>
beforeAll(async () => {
	sqlite3 = await sqlite3InitModule()
})
const WORK = '11111111-1111-4111-8111-111111111111'
const HOME = '22222222-2222-4222-8222-222222222222'
let blocks = 0
const doc = (...lines: string[]) => ({ type: 'doc', content: lines.map((text) => ({ type: 'paragraph', attrs: { id: `b${++blocks}` }, content: [{ type: 'text', text }] })) })
const fields = (tags: { id: string; label: string }[] = []) => [{ id: 'name', type: 'text', primary: true }, { id: 'tags', type: 'multi', options: tags }]
type Note = { id: string; name: string; tags?: string[]; text?: string[] }
const saved = (notes: Note[], tags?: { id: string; label: string }[]) => ({
	v: 1,
	fields: fields(tags),
	rows: notes.map((n) => ({ id: n.id, values: { name: n.name, ...(n.tags && { tags: n.tags }) } })),
	bodies: Object.fromEntries(notes.filter((n) => n.text).map((n) => [n.id, doc(...n.text!)])),
})
function vault(notes: Note[], tags?: { id: string; label: string }[]) {
	const raw: Database = new sqlite3.oo1.DB(':memory:', 'c')
	let now = 1000
	const s = new PageStore(raw, () => ++now)
	s.put([{ id: WORK, parent: null, order: 'a0', kind: 'database', title: 'Work', folder: true } as never])
	s.keep(`db:${WORK}`, saved(notes, tags))
	const ids = (q: string, options = {}) => s.search(q, options).hits.map((h) => h.id.split('/')[1] ?? h.id)
	return { raw, s, ids }
}

describe('search', () => {
	it('puts a name before a tag before the text, and an exact name first of all', () => {
		const { ids } = vault([
			{ id: 'text', name: 'Backups', text: ['A shell for the capacitor app'] },
			{ id: 'tag', name: 'Plans', tags: ['t1'] },
			{ id: 'name', name: 'Capacitor for the Mobile App' },
			{ id: 'exact', name: 'Capacitor' },
		], [{ id: 't1', label: 'Capacitor' }])
		expect(ids('capacitor')).toEqual(['exact', 'name', 'tag', 'text'])
	})

	it('puts a name that starts with what was typed before one that has it later', () => {
		const { ids } = vault([{ id: 'later', name: 'Write the welcome email' }, { id: 'starts', name: 'Welcome', text: ['A long opening, with many other words in it'] }])
		expect(ids('welc')).toEqual(['starts', 'later'])
	})

	it('needs every word, wherever each is, from its start; quotes keep words together', () => {
		const { ids } = vault([
			{ id: 'a', name: 'Mobile', text: ['Wrap the build', 'in a shell'] },
			{ id: 'b', name: 'Shell', text: ['A shell in front of the build'] },
		])
		expect(ids('mobile shell')).toEqual(['a'])
		expect(ids('mob she')).toEqual(['a'])
		expect(ids('mobile zebra')).toEqual([])
		expect(ids('"in front"')).toEqual(['b'])
		expect(ids('"front in"')).toEqual([])
		expect(ids('  ')).toEqual([])
	})

	it('finds a word from inside it when nothing starts so, and never trips on signs', () => {
		const { ids } = vault([{ id: 'a', name: 'Notebook', text: ['Learning C++ and "quoting", 50% done'] }])
		expect(ids('book')).toEqual(['a'])
		expect(ids('C++')).toEqual(['a'])
		for (const q of ['"', '*', 'AND', 'a OR', 'NEAR(', '-note', 'title:x', "'", '(', '%', '^note']) expect(() => ids(q)).not.toThrow()
	})

	it('reads accents either way, and Japanese and Chinese inside a run of text', () => {
		const { ids, s } = vault([
			{ id: 'a', name: 'Paris', text: ['We met at the Café Crème'] },
			{ id: 'b', name: '日記', text: ['今日は東京タワーに行きました'] },
		])
		expect(ids('cafe')).toEqual(['a'])
		expect(ids('CRÈME')).toEqual(['a'])
		expect(s.search('cafe').hits[0]!.snippet).toBe('We met at the Café Crème')
		expect(ids('東京')).toEqual(['b'])
	})

	it('shows the line it was found in, and counts more than it lists', () => {
		const { s } = vault(Array.from({ length: 30 }, (_, i) => ({ id: `n${i}`, name: `Note ${i}`, text: ['Opening', `the ferry number ${i}`] })))
		const got = s.search('ferry', { limit: 5 })
		expect(got.total).toBe(30)
		expect(got.hits).toHaveLength(5)
		expect(got.hits[0]!.snippet).toMatch(/^the ferry number/)
	})

	it('looks in one folder, or one tag, or only at pages', () => {
		const { s, ids } = vault([{ id: 'a', name: 'Ferry', tags: ['t1'] }, { id: 'b', name: 'Ferry too', tags: ['t2'] }], [{ id: 't1', label: 'Sea' }, { id: 't2', label: 'Seaside' }])
		s.put([{ id: HOME, parent: null, order: 'a1', kind: 'database', title: 'Home', folder: true } as never])
		s.put([{ id: 'page', parent: null, order: 'a2', kind: 'page', title: 'Ferry page' }])
		s.keep(`db:${HOME}`, saved([{ id: 'c', name: 'Ferry home' }]))
		expect(ids('ferry', { db: HOME })).toEqual(['c'])
		expect(ids('ferry', { tag: 'sea' })).toEqual(['a'])
		expect(ids('ferry', { pages: true })).toEqual(['page'])
		expect(ids('ferry', { notes: true }).sort()).toEqual(['a', 'b', 'c'])
	})
})

describe('the index follows the vault', () => {
	it('through a new name, new text, a renamed tag and a deleted note', () => {
		const tags = [{ id: 't1', label: 'Sea' }]
		const { s, ids, raw } = vault([{ id: 'a', name: 'One', tags: ['t1'], text: ['first'] }, { id: 'b', name: 'Two' }], tags)
		s.keep(`db:${WORK}`, saved([{ id: 'a', name: 'Uno', tags: ['t1'], text: ['second'] }, { id: 'b', name: 'Two' }], tags))
		expect([ids('one'), ids('first'), ids('uno'), ids('second'), ids('sea')]).toEqual([[], [], ['a'], ['a'], ['a']])
		s.keep(`db:${WORK}`, saved([{ id: 'a', name: 'Uno', tags: ['t1'], text: ['second'] }, { id: 'b', name: 'Two' }], [{ id: 't1', label: 'Ocean' }]))
		expect([ids('sea'), ids('ocean')]).toEqual([[], ['a']])
		s.keep(`db:${WORK}`, saved([{ id: 'b', name: 'Two' }]))
		expect(ids('uno')).toEqual([])
		s.keep(`db:${WORK}`, null)
		expect(ids('two')).toEqual([])
		expect(raw.selectValue("SELECT count(*) FROM search_notes WHERE db <> ''")).toBe(0)
	})

	it('through a page’s text, name, Trash and end', () => {
		const { s, ids } = vault([])
		const page: StoredPage = { id: 'p', parent: null, order: 'a1', kind: 'page', title: 'Trip' }
		s.put([page])
		s.setDoc('p', doc('x'), [{ id: 'x', type: 'paragraph', text: 'The ferry' }])
		expect(ids('ferry')).toEqual(['p'])
		s.put([{ ...page, title: 'Voyage' }])
		expect([ids('trip'), ids('voyage'), ids('ferry')]).toEqual([[], ['p'], ['p']])
		s.put([{ ...page, trashed: 5 }])
		expect(ids('ferry')).toEqual([])
		s.put([page])
		expect(ids('ferry')).toEqual(['p'])
		s.drop(['p'])
		expect(ids('ferry')).toEqual([])
	})

	it('is made for a vault without one, a little at a time, and again when it was made another way', () => {
		const { raw } = vault(Array.from({ length: 7 }, (_, i) => ({ id: `n${i}`, name: `Ferry ${i}` })))
		raw.exec("DROP TABLE search_words; DROP TABLE search_index; DROP TABLE search_notes; DELETE FROM meta WHERE key = 'search'")
		const s = new PageStore(raw)
		expect(s.catchUp(5)).toBe(true)
		expect(s.catchUp(5)).toBe(false)
		expect(s.search('ferry').total).toBe(7)
		raw.exec("UPDATE meta SET value = 'old' WHERE key = 'search'")
		expect(new PageStore(raw).search('ferry').total).toBe(7)
	})

	it('has text no editor has opened yet (captured, brought in, transcribed), in vaults from before that too', () => {
		const bare = { type: 'doc', content: [{ type: 'audio', attrs: { src: 'x' } }, { type: 'paragraph', content: [{ type: 'text', text: 'The ferry leaves' }] }, { type: 'quote', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'at nine' }] }] }] }
		const { s, raw } = vault([])
		s.keep(`db:${WORK}`, { v: 1, fields: fields(), rows: [{ id: 'a', values: { name: 'Trip' } }], bodies: { a: bare } })
		expect(s.search('ferry nine').hits[0]!.snippet).toBe('The ferry leaves')
		raw.exec("DELETE FROM blocks; DELETE FROM meta WHERE key = 'blocks'; UPDATE meta SET value = '1' WHERE key = 'search'")
		expect(new PageStore(raw).search('ferry nine').total).toBe(1)
	})

	it('takes in what a version without an index changed, added and deleted', () => {
		const { raw } = vault([{ id: 'a', name: 'One' }, { id: 'b', name: 'Two' }])
		raw.exec(`UPDATE records SET vals = '{"name":"Uno"}', modified = 99999 WHERE id = 'a'; DELETE FROM records WHERE id = 'b'`)
		const s = new PageStore(raw)
		expect([s.search('one').total, s.search('uno').total, s.search('two').total]).toEqual([0, 1, 0])
		expect(raw.selectValue("SELECT count(*) FROM search_notes WHERE id = 'b'")).toBe(0)
	})

	it('is made again when it’s damaged, and a save never fails because of it', () => {
		const quiet = vi.spyOn(console, 'error').mockImplementation(() => {})
		const { raw, s, ids } = vault([{ id: 'a', name: 'Ferry' }])
		raw.exec('DELETE FROM search_index_data')
		expect(ids('ferry')).toEqual(['a'])
		raw.exec('DROP TABLE search_index')
		s.keep(`db:${WORK}`, saved([{ id: 'a', name: 'Ferry' }, { id: 'b', name: 'Ferry again' }]))
		expect(raw.selectValue('SELECT count(*) FROM records')).toBe(2)
		expect(ids('ferry')).toEqual(['a', 'b'])
		quiet.mockRestore()
	})
})
