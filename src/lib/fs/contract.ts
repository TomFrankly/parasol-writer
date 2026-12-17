/**
 * What every RootFS must do, as plain checks any test runner can run against a backend: vitest for
 * MemoryFS (contract.test.ts), and a browser for one that needs one. Each check gets an empty root
 * and throws when the backend gets it wrong. docs/storage-backends.md explains the contract.
 */
import type { RootFS } from './types'

function ok(cond: unknown, what: string): asserts cond {
	if (!cond) throw new Error(what)
}
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)
const names = async (fs: RootFS, path: string) => (await fs.list(path)).map((e) => `${e.name}${e.kind === 'directory' ? '/' : ''}`).sort()
async function rejects(p: Promise<unknown>, what: string) {
	let threw = false
	await p.catch(() => (threw = true))
	ok(threw, what)
}

export type ContractCheck = { name: string; run: (fs: RootFS) => Promise<void> }

export const ROOT_FS_CONTRACT: ContractCheck[] = [
	{
		name: 'writes a file whole, making its folders, and reads it back',
		async run(fs) {
			const { modified } = await fs.write('A/B/n.md', 'hello')
			const back = await fs.read('A/B/n.md')
			ok(back.text === 'hello', 'reads back what was written')
			ok(back.modified === modified, 'read gives the time write gave')
			ok(same(await names(fs, ''), ['A/']), 'the parent folders are made')
			ok(same(await names(fs, 'A'), ['B/']), 'list shows only what is directly in a folder')
		},
	},
	{
		name: 'stats files and folders, and null for nothing',
		async run(fs) {
			await fs.write('d/n.md', 'four')
			const f = await fs.stat('d/n.md')
			ok(f?.kind === 'file' && f.size === 4 && f.modified > 0, 'a file has its kind, size and time')
			ok((await fs.stat('d'))?.kind === 'directory', 'a folder is a directory')
			ok((await fs.stat(''))?.kind === 'directory', '"" is the root')
			ok((await fs.stat('nope.md')) === null, 'nothing is null')
		},
	},
	{
		name: 'a rewrite gets a later time',
		async run(fs) {
			const a = await fs.write('n.md', 'one')
			await new Promise((r) => setTimeout(r, 5))
			const b = await fs.write('n.md', 'two')
			ok(b.modified > a.modified, 'the time moves on')
			ok((await fs.read('n.md')).text === 'two', 'the new text is kept')
		},
	},
	{
		name: 'lists with times when asked',
		async run(fs) {
			const { modified } = await fs.write('n.md', 'x')
			const e = (await fs.list('', { times: true })).find((x) => x.name === 'n.md')
			ok(e?.kind === 'file' && (e.modified === undefined || e.modified === modified), 'a time, when given, is the file’s')
		},
	},
	{
		name: 'keeps bytes as they are',
		async run(fs) {
			const bytes = new Uint8Array([0, 255, 1, 128, 10, 13])
			await fs.writeBytes('pic.bin', new Blob([bytes]))
			const back = new Uint8Array(await (await fs.readBytes('pic.bin')).arrayBuffer())
			ok(same([...back], [...bytes]), 'the same bytes come back')
		},
	},
	{
		name: 'renames files and folders, and never over something',
		async run(fs) {
			await fs.write('A/n.md', 'x')
			await fs.write('B.md', 'y')
			await fs.rename('A/n.md', 'C/m.md')
			ok((await fs.read('C/m.md')).text === 'x', 'a file moves, its new folder made')
			ok((await fs.stat('A/n.md')) === null, 'and is gone from where it was')
			await fs.rename('C', 'D')
			ok((await fs.read('D/m.md')).text === 'x', 'a folder moves with what is in it')
			await rejects(fs.rename('B.md', 'D/m.md'), 'renaming onto a file that exists fails')
			ok((await fs.read('D/m.md')).text === 'x', 'and leaves that file alone')
		},
	},
	{
		name: 'removes files, empty folders, and full ones only when asked',
		async run(fs) {
			await fs.write('A/n.md', 'x')
			await rejects(fs.remove('A'), 'a folder with something in it stays without `recursive`')
			await fs.remove('A/n.md')
			await fs.remove('A')
			ok((await fs.stat('A')) === null, 'an empty folder goes')
			await fs.write('B/C/n.md', 'x')
			await fs.remove('B', { recursive: true })
			ok((await fs.stat('B')) === null, 'a full one goes with `recursive`')
			await rejects(fs.remove(''), 'the root itself is never removed')
		},
	},
	{
		name: 'fails to read what isn’t there',
		async run(fs) {
			await rejects(fs.read('gone.md'), 'reading nothing fails')
			await rejects(fs.list('gone'), 'listing no folder fails')
		},
	},
	{
		name: 'a snapshot, when there is one, matches a walk of list',
		async run(fs) {
			if (!fs.snapshot) return
			await fs.write('a.md', 'x')
			await fs.write('A/B/c.md', 'yy')
			await fs.mkdir('Empty')
			const snap = await fs.snapshot('')
			const paths = snap.map((e) => `${e.path}${e.kind === 'directory' ? '/' : ''}`).sort()
			ok(same(paths, ['A/', 'A/B/', 'A/B/c.md', 'Empty/', 'a.md']), `every file and folder, at any depth: ${paths}`)
			const c = snap.find((e) => e.path === 'A/B/c.md')
			const info = await fs.stat('A/B/c.md')
			ok(c?.modified === info?.modified && c?.size === info?.size, 'with the times and sizes stat gives')
			ok(same((await fs.snapshot('A')).map((e) => e.path).sort(), ['A/B', 'A/B/c.md']), 'under a folder, only what is in it')
		},
	},
	{
		name: 'readMany, when there is one, matches read and skips what isn’t there',
		async run(fs) {
			if (!fs.readMany) return
			await fs.write('a.md', 'one')
			await fs.write('B/b.md', 'two')
			const got = await fs.readMany(['a.md', 'B/b.md', 'gone.md'])
			ok(got.get('a.md')?.text === 'one' && got.get('B/b.md')?.text === 'two', 'each note’s text')
			ok(got.get('a.md')?.modified === (await fs.read('a.md')).modified, 'with read’s time')
			ok(!got.has('gone.md'), 'a path that can’t be read is left out')
		},
	},
]
