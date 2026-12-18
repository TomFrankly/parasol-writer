import { beforeAll, describe, expect, it } from 'vitest'
import sqlite3InitModule from '@sqlite.org/sqlite-wasm'
import { ROOT_FS_CONTRACT } from './contract'
import { SqliteFS, directPort } from './sqlite-fs'
import { SCHEMA, SqliteStore } from './sqlite-store'

let sqlite3: Awaited<ReturnType<typeof sqlite3InitModule>>
beforeAll(async () => {
	sqlite3 = await sqlite3InitModule()
})
const fresh = () => new SqliteStore(new sqlite3.oo1.DB(':memory:', 'c'))

describe('RootFS contract: SqliteFS', () => {
	for (const check of ROOT_FS_CONTRACT) it(check.name, () => check.run(new SqliteFS(directPort(fresh()))))
})

describe('the database vault', () => {
	it('has an id of its own and its schema version', () => {
		const s = fresh()
		expect(s.meta('vault')).toMatch(/^[0-9a-f-]{36}$/)
		expect(s.meta('schema')).toBe(String(SCHEMA))
	})

	it('keeps each entry’s id through renames and moves', () => {
		const db = new sqlite3.oo1.DB(':memory:', 'c')
		const s = new SqliteStore(db)
		s.write('Ideas/Plan.md', 'x')
		const id = (p: string) => db.selectValue('SELECT id FROM entries WHERE path = ?', [p])
		const note = id('Ideas/Plan.md')
		const folder = id('Ideas')
		s.rename('Ideas', 'Archive/Ideas')
		expect(id('Archive/Ideas/Plan.md')).toBe(note)
		expect(id('Archive/Ideas')).toBe(folder)
		expect(s.list('Archive/Ideas').map((e) => e.name)).toEqual(['Plan.md'])
		expect(s.snapshot('Archive').map((e) => e.path).sort()).toEqual(['Archive/Ideas', 'Archive/Ideas/Plan.md'])
	})

	it('doesn’t take a folder whose name starts the same for one inside', () => {
		const s = fresh()
		s.write('A/n.md', 'x')
		s.write('A b/m.md', 'y')
		s.write('AB/o.md', 'z')
		s.rename('A', 'C')
		expect(s.read('A b/m.md').text).toBe('y')
		expect(s.read('AB/o.md').text).toBe('z')
		s.remove('C', { recursive: true })
		expect(s.stat('A b')?.kind).toBe('directory')
	})

	it('won’t move a folder into itself', () => {
		const s = fresh()
		s.mkdir('A')
		expect(() => s.rename('A', 'A/B')).toThrow()
	})
})
