// CRT Mode's display code (src/lib/crt/phosphoric) is a copy of Phosphoric's, at the commit in its
// COMMIT file, with a few changes for Writer. This brings in a newer one, keeping the changes.
//
//   node build/phosphoric-sync.mjs ../phosphoric            merge in its main branch
//   node build/phosphoric-sync.mjs ../phosphoric <commit>   merge in that commit
//   node build/phosphoric-sync.mjs ../phosphoric --diff     print Writer's own changes, as a patch for Phosphoric
//
// The first argument is a checkout of https://github.com/TomFrankly/phosphoric. It is only read, and only
// what is committed there counts. A file changed in both places in the same lines is left with conflict
// markers, and the command ends with an error that names it.
import { execFileSync, spawnSync } from 'node:child_process'
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

const COPY = join(dirname(fileURLToPath(import.meta.url)), '../src/lib/crt/phosphoric')
const [from, to = 'main'] = process.argv.slice(2)
if (!from) {
	console.error('Say where Phosphoric is: node build/phosphoric-sync.mjs ../phosphoric')
	process.exit(1)
}
const git = (...args) => execFileSync('git', ['-C', from, ...args], { maxBuffer: 1 << 28, stdio: ['ignore', 'pipe', 'ignore'] })
/** A file of Phosphoric's at a commit; null where it has none. */
const at = (commit, file) => {
	try {
		return git('show', `${commit}:src/${file}`)
	} catch {
		return null
	}
}
const was = readFileSync(join(COPY, 'COMMIT'), 'utf8').trim()
const files = readdirSync(COPY, { recursive: true, withFileTypes: true })
	.filter((f) => f.isFile() && f.name !== 'COMMIT')
	.map((f) => relative(COPY, join(f.parentPath, f.name)))
	.sort()
git('cat-file', '-e', `${was}^{commit}`)

const temp = mkdtempSync(join(tmpdir(), 'phosphoric-'))
try {
	const [base, theirs] = [join(temp, 'base'), join(temp, 'theirs')]
	if (to === '--diff') {
		for (const file of files) {
			const old = at(was, file)
			if (!old || old.equals(readFileSync(join(COPY, file)))) continue
			writeFileSync(base, old)
			const { stdout } = spawnSync('diff', ['-u', '-L', `a/src/${file}`, '-L', `b/src/${file}`, base, join(COPY, file)], { encoding: 'utf8' })
			process.stdout.write(stdout)
		}
	} else {
		const now = git('rev-parse', `${to}^{commit}`).toString().trim()
		const [changed, conflicts, gone] = [[], [], []]
		for (const file of files) {
			const [old, next] = [at(was, file), at(now, file)]
			if (!next) {
				gone.push(file)
				continue
			}
			if (old?.equals(next)) continue
			const mine = join(COPY, file)
			changed.push(file)
			if (!old || old.equals(readFileSync(mine))) {
				writeFileSync(mine, next)
				continue
			}
			writeFileSync(base, old)
			writeFileSync(theirs, next)
			const { status } = spawnSync('git', ['merge-file', '-L', 'Writer', '-L', was.slice(0, 7), '-L', now.slice(0, 7), mine, base, theirs])
			if (status !== 0) conflicts.push(file)
		}
		writeFileSync(join(COPY, 'COMMIT'), `${now}\n`)
		console.log(`${was.slice(0, 7)} to ${now.slice(0, 7)}: ${changed.length ? changed.join(', ') : 'nothing changed'}`)
		if (gone.length) console.log(`Phosphoric doesn't have these any more: ${gone.join(', ')}`)
		if (conflicts.length) {
			console.error(`Settle the conflicts in: ${conflicts.join(', ')}`)
			process.exitCode = 1
		}
	}
} finally {
	rmSync(temp, { recursive: true, force: true })
}
