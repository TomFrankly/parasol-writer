import { expect, it } from 'vitest'
import { plan } from '../../plan.mjs'

type Props = Record<string, unknown>
const prop = (name: string, type: string, more: Props = {}) => [name, { id: name, name, type, [type]: {}, ...more }] as const
const to = (name: string, id: string) => prop(name, 'relation', { relation: { data_source_id: id } })
const select = (name: string, ...options: string[]) => prop(name, 'select', { select: { options: options.map((o) => ({ name: o })) } })
const db = (id: string, title: string, ...properties: (readonly [string, unknown])[]) => ({ id, title, properties: Object.fromEntries(properties) })

/** Shaped as Ultimate Brain's two are. */
const BRAIN = [
	db('n', 'Notes', prop('Name', 'title'), to('Tag', 't'), to('Project', 'p'), select('Type', 'Journal'), prop('Created', 'created_time'), prop('Archived', 'checkbox')),
	db('t', 'Tags', prop('Name', 'title'), to('Notes', 'n'), to('Parent Tag', 't'), to('Sub-Tags', 't'), select('Type', 'Area', 'Resource', 'Entity'), prop('Archived', 'checkbox')),
	db('plain', 'My notes', prop('Title', 'title'), select('Folder', 'A'), prop('Tags', 'multi_select')),
]
const read = (id: string) => BRAIN.find((d) => d.id === id)!
const keys = (p: ReturnType<typeof plan>) => Object.fromEntries(p.bind.map((b: { key: string; fields: Props }) => [b.key, Object.fromEntries(Object.entries(b.fields).map(([k, f]) => [k, (f as { name: string }).name]))]))

it('makes two databases with options when nothing is asked for', () => {
	const p = plan({}, read)
	expect(p.make.map((m: { title: string }) => m.title)).toEqual(['Notes', 'Preferences'])
	expect(p.layout).toMatchObject({ folders: 'select', tags: 'select' })
})
it('makes related databases, folders inside folders', () => {
	const p = plan({ tags: 'new', folders: 'new' }, read)
	expect(p.make.map((m: { key: string }) => m.key)).toEqual(['tags', 'folders', 'notes', 'preferences'])
	expect(p.layout).toMatchObject({ folders: 'database', tags: 'database', parents: true })
	expect(keys(p).folders).toEqual({ title: 'Name', parent: 'Parent' })
})
it('uses a plain notes database as it is', () => {
	const p = plan({ notes: 'plain' }, read)
	expect(p.layout).toMatchObject({ folders: 'select', tags: 'select' })
	expect(p.says).toContain('Add to My notes: Writer Settings, Created')
})
it('finds the tags database a notes database is related to', () => {
	const p = plan({ notes: 'n' }, read)
	expect(p.use).toEqual({ tags: 't', notes: 'n' })
	expect(p.layout).toMatchObject({ folders: 'select', tags: 'database', archived: ['notes', 'tags'] })
	expect(keys(p).notes).toMatchObject({ tags: 'Tag', folder: 'Folder', archived: 'Archived' })
})
it('takes some of the tags as folders, by Type', () => {
	const p = plan({ notes: 'n', folders: 'tags', folderTypes: ['Area'], tagType: 'Resource' }, read)
	expect(p.layout).toEqual({ folders: 'tags', tags: 'database', folderTypes: ['Area'], tagType: 'Resource', parents: true, archived: ['notes', 'tags'] })
	expect(keys(p).notes.folder).toBeUndefined()
	expect(keys(p).tags).toEqual({ title: 'Name', type: 'Type', parent: 'Parent Tag', archived: 'Archived' })
	// Run again with nothing asked, it does the same.
	expect(plan({ notes: 'n', preferences: 'x', ...p.setup }, read).layout).toEqual(p.layout)
})
it('says what’s in the way', () => {
	expect(() => plan({ notes: 'n', folders: 'tags' }, read)).toThrow('It has: Area, Resource, Entity')
	expect(() => plan({ notes: 'n', folders: 'tags', folderTypes: ['Areas'] }, read)).toThrow('no Type named Areas')
	expect(() => plan({ notes: 'plain', tags: 'new' }, read)).toThrow('already has a Multi-select property named Tags')
	expect(() => plan({ notes: 'plain', folders: 'tags', folderTypes: ['Area'] }, read)).toThrow('--tags new')
	expect(() => plan({ notes: 'n', tagsProperty: 'Type' }, read)).toThrow('needs Multi-select or Relation')
})
