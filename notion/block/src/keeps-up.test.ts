/** Writer changes without knowing about the Notion version: these say when it has to follow. */
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import ts from 'typescript'
import { expect, it } from 'vitest'
import { IN_APP, SWAPS } from '../swaps'
import { Cache } from './cache'
import { fakeNotion } from './fake'
import { NotionVault } from './notion-vault'

const repo = resolve(import.meta.dirname, '../../..')
const read = (path: string) => readFileSync(resolve(repo, path), 'utf8')
const files = readdirSync(resolve(repo, 'src'), { recursive: true, encoding: 'utf8' }).filter((f) => /\.(ts|svelte)$/.test(f) && !/\.test\.ts$/.test(f)).map((f) => `src/${f.replaceAll('\\', '/')}`)

/** The names a module gives, those it passes on from another included. */
function given(path: string): Set<string> {
	const names = new Set<string>()
	for (const s of ts.createSourceFile(path, read(path), ts.ScriptTarget.Latest).statements) {
		if (ts.isExportDeclaration(s)) {
			if (s.exportClause && ts.isNamedExports(s.exportClause)) s.exportClause.elements.forEach((e) => names.add(e.name.text))
			else if (!s.exportClause) names.add('*')
		} else if (ts.canHaveModifiers(s) && ts.getModifiers(s)?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword)) {
			if (ts.isVariableStatement(s)) s.declarationList.declarations.forEach((d) => names.add((d.name as ts.Identifier).text))
			else names.add((s as ts.FunctionDeclaration).name?.text ?? 'default')
		}
	}
	return names
}

it.each(Object.entries({ ...SWAPS, ...IN_APP }))('%s: its stand-in gives what Writer asks it for', (was, now) => {
	expect(existsSync(resolve(repo, was)), 'Writer moved or renamed it: see what took its place, and change swaps.ts').toBe(true)
	if (now.endsWith('.svelte')) return
	const base = was.replace(/^.*\//, '').replace(/(\.svelte)?\.ts$/, '')
	const from = was.startsWith('parasol/ui/') ? new RegExp(`@parasolui/ui/${base}$`) : was.endsWith('/index.ts') ? new RegExp(`/${was.split('/').at(-2)}(/index)?$`) : new RegExp(`/${base}(\\.svelte)?$`)
	const names = given(`notion/block/src/swaps/${now}`)
	const asked = (IN_APP[was] ? ['src/App.svelte'] : files).flatMap((f) => [...read(f).matchAll(/import\s+\{([^}]*)\}\s+from\s+'([^']+)'/g)].filter((m) => from.test(m[2])).flatMap((m) => m[1].split(',').map((n) => n.trim()).filter((n) => n && !n.startsWith('type ')).map((n) => n.split(' as ')[0])))
	expect(names.has('*') ? [] : [...new Set(asked)].filter((n) => !names.has(n))).toEqual([])
})

it('answers every call Writer makes to its vault', async () => {
	/** Only made for workspaces that aren't Notes ones. */
	const elsewhere = ['copyDb', 'doc', 'setDoc']
	const calls = [...new Set(files.filter((f) => /^src\/(App|panes|lib\/blocks)/.test(f)).flatMap((f) => [...read(f).matchAll(/\bcall(?:<[^(]*>)?\('([a-zA-Z]+)'/g)].map((m) => m[1])))]
	expect(calls.length).toBeGreaterThan(15)
	const kept = new Map<string, string>()
	const vault = new NotionVault(Promise.resolve(fakeNotion()), new Cache('test'), { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => void kept.set(k, v), removeItem: (k) => void kept.delete(k) }, () => {})
	expect(calls.filter((c) => !vault.answers(c) && !elsewhere.includes(c))).toEqual([])
})
