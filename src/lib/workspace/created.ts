/**
 * When each note was created. The browser's file API gives a file's last-modified time only, never
 * when it was made, so a note's Created comes from:
 *
 * 1. its front matter's `created:` (or `date:`), as Obsidian and many Markdown tools write it;
 * 2. else this index: a small file in the root's app folder (`.parasol/created.json`) mapping each
 *    note's path to when Writer first saw it. A note Writer makes is recorded as it's made; one
 *    already there is recorded at its last-modified time when Writer first reads it, the best
 *    guess there is. A rename or move carries its entry along, and a trashing takes it out (it
 *    travels in the trashing's own record, so a restore puts it back).
 *
 * The notes in the browser (the private root) keep the same file in their own storage. Writer never
 * writes a date into a note.
 */
import { FRONT } from './tags'
import type { RootFS } from '../fs/types'

/** The index's place in a root: in its app folder (workspace.svelte.ts's `APP_DIR`), hidden from the notes. */
export const CREATED_FILE = '.parasol/created.json'

/** Path → ms since 1970. */
export type CreatedTimes = Record<string, number>

/** A front matter date ("2024-03-05", "2024-03-05 14:30", an ISO time) as ms, or null. A day alone is that day's local midnight. */
export function parseDate(value: string): number | null {
	const v = value.trim().replace(/^['"]|['"]$/g, '').trim()
	if (!v) return null
	const day = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(v)
	if (day) return new Date(Number(day[1]), Number(day[2]) - 1, Number(day[3])).getTime()
	// "2024-03-05 14:30" (Obsidian's templates): the space a T, so it reads as local time.
	const t = Date.parse(/^\d{4}-\d{1,2}-\d{1,2} \d/.test(v) ? v.replace(' ', 'T') : v)
	return Number.isFinite(t) ? t : null
}

/** The `created:` (else `date:`) in a note's front matter, as ms; null when it has neither. */
export function frontCreated(text: string): number | null {
	const fm = FRONT.exec(text)
	if (!fm) return null
	const lines = fm[1].split(/\r?\n/)
	for (const key of ['created', 'date']) {
		const line = lines.find((l) => new RegExp(`^${key}\\s*:`, 'i').test(l))
		const at = line ? parseDate(line.replace(/^[^:]+:/, '')) : null
		if (at !== null) return at
	}
	return null
}

/** One root's index, read from its file once and written back after each change. */
export class CreatedIndex {
	private times: CreatedTimes = {}
	private loaded: Promise<void> | null = null
	private writing: Promise<unknown> = Promise.resolve()
	private dirty = false

	constructor(private fs: () => RootFS | null) {}

	/** Reads the file (once). A missing or unreadable file starts an empty index. */
	load(): Promise<void> {
		const fs = this.fs()
		// A folder still waiting for access: read it once it has it.
		if (!fs) return Promise.resolve()
		this.loaded ??= (async () => {
			try {
				const v: unknown = JSON.parse((await fs.read(CREATED_FILE)).text)
				if (v && typeof v === 'object' && !Array.isArray(v)) for (const [k, t] of Object.entries(v)) if (typeof t === 'number' && Number.isFinite(t)) this.times[k] = t
			} catch {
				// None yet.
			}
		})()
		return this.loaded
	}

	get(path: string): number | undefined {
		return this.times[path]
	}

	set(path: string, at: number) {
		if (this.times[path] === at) return
		this.times[path] = at
		this.dirty = true
	}

	/** A note or folder moved from `from` to `to`: its entries (and those under it) follow. */
	move(from: string, to: string) {
		for (const [path, rel] of this.under(from)) {
			const t = this.times[path]
			delete this.times[path]
			this.times[to + rel] = t
			this.dirty = true
		}
	}

	/** Takes out the entries of `path` and under it (a trashing), keyed by where they sit under it ("" for itself). */
	take(path: string): CreatedTimes {
		const out: CreatedTimes = {}
		for (const [p, rel] of this.under(path)) {
			out[rel] = this.times[p]
			delete this.times[p]
			this.dirty = true
		}
		return out
	}

	/** Puts back what `take` took, now at `path`. */
	put(path: string, taken: unknown) {
		if (!taken || typeof taken !== 'object') return
		for (const [rel, t] of Object.entries(taken)) if (typeof t === 'number' && Number.isFinite(t)) this.set(path + rel, t)
	}

	/** Writes the file if anything changed (one write at a time). */
	save(): Promise<unknown> {
		if (!this.dirty) return this.writing
		this.dirty = false
		const text = JSON.stringify(this.times)
		this.writing = this.writing.then(() => this.fs()?.write(CREATED_FILE, text)).catch(() => {})
		return this.writing
	}

	/** Each entry at `path` or under it, with the rest of its path after `path`. */
	private under(path: string): [string, string][] {
		return Object.keys(this.times)
			.filter((p) => p === path || p.startsWith(`${path}/`))
			.map((p) => [p, p.slice(path.length)])
	}
}
