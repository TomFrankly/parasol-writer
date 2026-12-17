/**
 * Finds the file a note's embed or link names, as Obsidian does: a path from the top of the folder
 * first, then a path from the note's own folder, then the name (or the end of a path) anywhere in
 * the folder, the one nearest the note first, then the shortest path. Obsidian writes a file's name
 * alone when no other file has it ("shortest path when possible"), so `![[Pasted image.png]]` in
 * `Dailies/` finds `Images/Pasted image.png`.
 */
import type { RootFS } from '../fs/types'

const lower = (s: string) => s.toLowerCase()
const dirOf = (p: string) => (p.includes('/') ? p.slice(0, p.lastIndexOf('/')) : '')
const baseOf = (p: string) => p.slice(p.lastIndexOf('/') + 1)

/** `rel` read from the folder `dir` (`..` steps out), as a path from the top. */
export function resolvePath(dir: string, rel: string): string {
	const parts = dir ? dir.split('/') : []
	for (const p of rel.split('/')) {
		if (p === '..') parts.pop()
		else if (p && p !== '.') parts.push(p)
	}
	return parts.join('/')
}

/** How many folders two paths' folders share, from the top. */
function shared(a: string, b: string): number {
	const x = a ? a.split('/') : []
	const y = b ? b.split('/') : []
	let n = 0
	while (n < x.length && n < y.length && x[n] === y[n]) n++
	return n
}

/** The file among `files` (paths from the top) that `target` names from the note at `notePath`, or null. */
export function pickFile(target: string, files: readonly string[], notePath: string): string | null {
	const want = lower(target.replace(/^\.?\//, ''))
	if (!want) return null
	const all = new Map(files.map((f) => [lower(f), f]))
	const top = all.get(want)
	if (top) return top
	const near = all.get(lower(resolvePath(dirOf(notePath), target)))
	if (near) return near
	const name = lower(baseOf(want))
	const named = files.filter((f) => lower(baseOf(f)) === name && (want === name || lower(f).endsWith(`/${want}`)))
	if (!named.length) return null
	const here = dirOf(notePath)
	return [...named].sort((a, b) => shared(dirOf(b), here) - shared(dirOf(a), here) || a.split('/').length - b.split('/').length || a.localeCompare(b))[0]
}

const SKIP = new Set(['node_modules'])
/** How long a folder's list of files is kept before it's read again, ms. */
const FRESH = 10_000
const lists = new WeakMap<RootFS, { at: number; files: Promise<string[]> }>()

/** Every file under the top of `fs` (hidden folders left out), read once and kept for a few seconds. */
export function filesOf(fs: RootFS, again = false): Promise<string[]> {
	const kept = lists.get(fs)
	if (kept && !again && Date.now() - kept.at < FRESH) return kept.files
	const files = (async () => {
		const skip = (name: string) => name.startsWith('.') || SKIP.has(name)
		if (fs.snapshot) {
			try {
				const all = await fs.snapshot('')
				return all.filter((e) => e.kind === 'file' && !e.path.split('/').some(skip)).map((e) => e.path)
			} catch {
				// Read folder by folder below.
			}
		}
		const out: string[] = []
		const walk = async (dir: string) => {
			for (const e of await fs.list(dir)) {
				if (skip(e.name)) continue
				const path = dir ? `${dir}/${e.name}` : e.name
				if (e.kind === 'directory') await walk(path)
				else out.push(path)
			}
		}
		await walk('')
		return out
	})()
	lists.set(fs, { at: Date.now(), files })
	files.catch(() => lists.delete(fs))
	return files
}

/** The file `target` names from the note at `notePath`, read again once if it isn't there (a file just added). */
export async function findFile(fs: RootFS, target: string, notePath: string): Promise<string | null> {
	const hit = pickFile(target, await filesOf(fs), notePath)
	if (hit) return hit
	const kept = lists.get(fs)
	if (kept && Date.now() - kept.at < 1000) return null
	return pickFile(target, await filesOf(fs, true), notePath)
}
