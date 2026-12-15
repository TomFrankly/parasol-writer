/**
 * Revisions: earlier copies of a note, kept in the root's `.parasol/revisions/<note path>/`, one
 * Markdown file per revision named for when it was taken (`2026-12-15T09-30-00-000Z.md`). They
 * are plain files, so another app (or Finder) can open them too.
 *
 * The app takes one before it overwrites a note, at most every 10 minutes for typing, and always
 * before a restore or an undo replaces the whole note. Each note keeps its newest 100, none older
 * than 60 days. A note's revisions move with it when it's renamed or moved (Workspace.move).
 */
import { join, type RootFS } from '../fs/types'

export const REVISIONS_DIR = '.parasol/revisions'
/** Typing makes a revision at most this often. */
export const REVISION_EVERY = 10 * 60_000
export const REVISION_LIMIT = 100
export const REVISION_DAYS = 60

export type Revision = {
	/** The file's name in the note's revisions folder. */
	name: string
	/** When it was taken, ms since 1970. */
	at: number
}

/** The folder that holds a note's (or, for a folder, its notes') revisions. */
export const revisionsOf = (path: string) => join(REVISIONS_DIR, path)

const stamp = (at: number) => `${new Date(at).toISOString().replace(/[:.]/g, '-')}.md`
/** "2026-12-15T09-30-00-000Z.md" → its time; NaN for anything else. */
export const timeOf = (name: string) =>
	Date.parse(name.replace(/^(\d{4}-\d\d-\d\d)T(\d\d)-(\d\d)-(\d\d)-(\d+)Z\.md$/, '$1T$2:$3:$4.$5Z'))

/** A note's revisions, newest first. */
export async function listRevisions(fs: RootFS, path: string): Promise<Revision[]> {
	const entries = await fs.list(revisionsOf(path)).catch((): never[] => [])
	return entries
		.filter((e) => e.kind === 'file')
		.map((e) => ({ name: e.name, at: timeOf(e.name) }))
		.filter((r) => Number.isFinite(r.at))
		.sort((a, b) => b.at - a.at)
}

export async function readRevision(fs: RootFS, path: string, name: string): Promise<string> {
	return (await fs.read(join(revisionsOf(path), name))).text
}

/** Keeps `text` as a revision of the note at `path`, then drops the ones past the limits. */
export async function saveRevision(fs: RootFS, path: string, text: string, at = Date.now()): Promise<Revision> {
	let name = stamp(at)
	// Two in the same millisecond (a test, a quick restore): the later one a millisecond on.
	while (await fs.stat(join(revisionsOf(path), name))) name = stamp(timeOf(name) + 1)
	await fs.write(join(revisionsOf(path), name), text)
	await pruneRevisions(fs, path, at)
	return { name, at: timeOf(name) }
}

export async function pruneRevisions(fs: RootFS, path: string, now = Date.now()) {
	const cutoff = now - REVISION_DAYS * 86_400_000
	const all = await listRevisions(fs, path)
	for (const [i, r] of all.entries())
		if (i >= REVISION_LIMIT || r.at < cutoff) await fs.remove(join(revisionsOf(path), r.name), { recursive: true }).catch(() => {})
}

/** Moves a note's or folder's revisions with it; nothing to move is fine. */
export async function moveRevisions(fs: RootFS, from: string, to: string) {
	if (!(await fs.stat(revisionsOf(from)))) return
	if (!(await fs.stat(revisionsOf(to)))) return fs.rename(revisionsOf(from), revisionsOf(to))
	// Revisions left at the new path (a note trashed from there): the two sets are merged, folder by
	// folder; a name in both keeps both, the moved one renamed. Nothing is left behind to remove.
	await mergeInto(fs, revisionsOf(from), revisionsOf(to))
}

async function mergeInto(fs: RootFS, from: string, to: string) {
	for (const e of await fs.list(from)) {
		const src = join(from, e.name)
		let at = join(to, e.name)
		const there = await fs.stat(at)
		if (there && e.kind === 'directory' && there.kind === 'directory') {
			await mergeInto(fs, src, at)
			continue
		}
		for (let i = 2; await fs.stat(at); i++) at = join(to, e.name.replace(/(\.[^.]*)?$/, ` ${i}$1`))
		await fs.rename(src, at)
	}
	await fs.remove(from).catch(() => {})
}

/** Decides when typing makes a revision: the first save of a note, then every 10 minutes. */
export class RevisionClock {
	private last = new Map<string, number>()
	constructor(private now: () => number = Date.now) {}

	/** Should a save of the note at `key` (newest revision at `newest`, if known) take one first? */
	due(key: string, newest?: number): boolean {
		const last = this.last.get(key) ?? newest ?? 0
		return this.now() - last >= REVISION_EVERY
	}
	took(key: string, at = this.now()) {
		this.last.set(key, at)
	}
	moved(from: string, to: string) {
		const at = this.last.get(from)
		if (at === undefined) return
		this.last.delete(from)
		this.last.set(to, at)
	}
}
