/**
 * Every row of a database, though Notion gives a query 999 at most: the newest, then the ones made before
 * those, and so on, each followed live.
 */
export type Chunk<T> = { status: 'loading' | 'ready' | 'error'; error?: string; more: boolean; rows: T[] }
/** Follows the newest rows made at or before a time (a minute, as Notion compares them), newest first. */
export type Follow<T> = (before: string | null, onchange: (chunk: Chunk<T>) => void) => () => void

/** Notion follows 32 queries for a block; the rest are the other databases'. */
const MOST = 27
/** The next query starts this many rows before a full one ends, so a few new notes don't leave a gap between them. */
const SPARE = 100
const minute = (iso: string) => `${new Date(Math.floor(Date.parse(iso) / 60_000) * 60_000).toISOString().slice(0, 16)}:00.000Z`

export function everyRow<T extends { id: string; created: string | null }>(follow: Follow<T>, onchange: (all: Chunk<T>) => void): () => void {
	type Part = { before: string | null; stop: () => void; last: Chunk<T> | null }
	let parts: Part[] = []
	let done = false

	function tell() {
		if (done) return
		const bad = parts.find((p) => p.last?.status === 'error')
		if (bad) return onchange({ ...bad.last!, rows: [] })
		// All of them, or a note that's only not here yet would look deleted.
		if (parts.some((p) => p.last?.status !== 'ready')) return
		const rows = new Map<string, T>()
		for (const p of parts) for (const r of p.last!.rows) if (!rows.has(r.id)) rows.set(r.id, r)
		onchange({ status: 'ready', more: parts.at(-1)!.last!.more, rows: [...rows.values()] })
	}
	function open(at: number, before: string | null) {
		parts.slice(at).forEach((p) => p.stop())
		parts = parts.slice(0, at)
		const part: Part = { before, stop: () => {}, last: null }
		parts.push(part)
		const stop = follow(before, (chunk) => {
			if (done || !parts.includes(part)) return
			// One that's being asked again keeps what it had.
			if (chunk.status === 'loading' && part.last) return
			part.last = chunk
			if (chunk.status === 'ready') {
				const next = parts[at + 1]
				const oldest = chunk.rows.at(-1)?.created
				if (!chunk.more || !oldest) {
					parts.slice(at + 1).forEach((p) => p.stop())
					parts = parts.slice(0, at + 1)
				} else if (!next || Date.parse(minute(oldest)) > Date.parse(next.before!)) {
					const from = minute(chunk.rows.at(-Math.min(SPARE, chunk.rows.length))!.created ?? oldest)
					// All made in one minute (an import): there's no telling the rest apart.
					const to = from === before ? minute(oldest) : from
					if (to !== before && at + 1 < MOST) open(at + 1, to)
				}
			}
			tell()
		})
		part.stop = stop
		if (!parts.includes(part)) stop()
	}
	open(0, null)
	return () => {
		done = true
		parts.forEach((p) => p.stop())
	}
}
