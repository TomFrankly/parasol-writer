/**
 * Reading files of rows, with no DOM and no Svelte: what load-rows runs in a worker (or, with none,
 * on the page). Each file is fetched, checked against its SHA-256 when one is given, parsed, and
 * handed on in batches of rows, file by file in the order given.
 *
 * A file is newline-delimited JSON (`.ndjson`, `.jsonl`: a row a line) or JSON: an array of rows,
 * `{ rows: [...] }`, or by column, `{ columns: { id: [...], name: [...] }, count }`. A row is
 * `{ id, values }`, or a flat object whose `id` is its id and whose other keys are its values.
 */
import type { MemoryRow } from '../sources/memory.svelte'

/** A file of rows: where it is, and what to check it against. */
export interface RowFile {
	url: string
	/** The file's SHA-256, in hex: its rows are handed on only if the bytes match. */
	sha256?: string
	/** How many bytes it is: checked with the hash. */
	size?: number
	/** How many rows it holds, when known: the rows' total is the files' sum when every file says. */
	rows?: number
	/** How it's written; worked out from the URL (`.ndjson`, `.jsonl`) when left out. */
	format?: 'ndjson' | 'json'
}

/** Rows handed on at a time: small enough that copying them to the page is a short task on a slow machine too (2,000 took up to 50 ms at 12x CPU). */
export const BATCH_ROWS = 500

const isNdjson = (f: RowFile) => f.format === 'ndjson' || (!f.format && /\.(ndjson|jsonl)(\?|#|$)/i.test(f.url))

/** A row as it's written in a file, as a MemoryRow. */
export function rowOf(o: unknown, at: number): MemoryRow {
	if (!o || typeof o !== 'object') throw new Error(`Row ${at + 1} isn't an object`)
	const r = o as Record<string, unknown>
	if (r.values && typeof r.values === 'object') return { id: String(r.id ?? at), values: r.values as MemoryRow['values'] }
	const { id, ...values } = r
	return { id: String(id ?? at), values: values as MemoryRow['values'] }
}

/** The rows in a JSON file's text (an array, `{ rows }` or `{ columns, count }`). */
export function parseJsonRows(text: string, first = 0): MemoryRow[] {
	const data = JSON.parse(text) as unknown
	if (Array.isArray(data)) return data.map((o, i) => rowOf(o, first + i))
	const d = (data ?? {}) as { rows?: unknown[]; columns?: Record<string, unknown[]>; count?: number }
	if (d.columns) {
		const ids = d.columns.id ?? []
		const cols = Object.entries(d.columns).filter(([f]) => f !== 'id')
		const n = d.count ?? ids.length
		const out: MemoryRow[] = new Array(n)
		for (let i = 0; i < n; i++) {
			const values: Record<string, unknown> = {}
			for (const [f, col] of cols) values[f] = col[i]
			out[i] = { id: String(ids[i] ?? first + i), values: values as MemoryRow['values'] }
		}
		return out
	}
	if (Array.isArray(d.rows)) return d.rows.map((o, i) => rowOf(o, first + i))
	throw new Error('Not a file of rows: expected an array, { rows } or { columns }')
}

/** Lines of newline-delimited JSON as rows, a blank line skipped. */
export function parseNdjsonLines(lines: string[], first = 0): MemoryRow[] {
	const out: MemoryRow[] = []
	for (const line of lines) if (line.trim()) out.push(rowOf(JSON.parse(line), first + out.length))
	return out
}

/** The SHA-256 of some bytes, in hex. */
export async function sha256Hex(bytes: ArrayBuffer | Uint8Array): Promise<string> {
	const hash = await crypto.subtle.digest('SHA-256', bytes as BufferSource)
	return Array.from(new Uint8Array(hash), (b) => b.toString(16).padStart(2, '0')).join('')
}

/** Why a file's bytes aren't the ones asked for, or null when they are (or nothing was asked). */
export async function fileProblem(file: RowFile, bytes: Uint8Array): Promise<string | null> {
	if (file.size !== undefined && bytes.byteLength !== file.size) return `${file.url} is ${bytes.byteLength.toLocaleString('en-US')} bytes, not ${file.size.toLocaleString('en-US')}`
	if (file.sha256 && (await sha256Hex(bytes)) !== file.sha256.toLowerCase()) return `${file.url} doesn't match its SHA-256`
	return null
}

async function bytesOf(res: Response): Promise<Uint8Array> {
	return new Uint8Array(await res.arrayBuffer())
}

/**
 * Reads `files` in order, calling `emit` with each batch of rows (at most BATCH_ROWS). A file with
 * no hash to check, written as newline-delimited JSON, is read as it downloads, so its first rows
 * come before the rest has arrived; any other is read whole first. Rejects on the first problem.
 */
export async function readRows(files: RowFile[], emit: (rows: MemoryRow[]) => void, signal?: AbortSignal, fetcher: typeof fetch = fetch): Promise<number> {
	let count = 0
	const send = (rows: MemoryRow[]) => {
		for (let i = 0; i < rows.length; i += BATCH_ROWS) emit(i === 0 && rows.length <= BATCH_ROWS ? rows : rows.slice(i, i + BATCH_ROWS))
		count += rows.length
	}
	for (const file of files) {
		const res = await fetcher(file.url, { signal })
		if (!res.ok) throw new Error(`Couldn't load ${file.url} (${res.status})`)
		const checked = !!(file.sha256 || file.size !== undefined)
		if (isNdjson(file) && !checked && res.body) {
			const reader = res.body.pipeThrough(new TextDecoderStream()).getReader()
			let rest = ''
			let lines: string[] = []
			for (;;) {
				const { value, done } = await reader.read()
				if (value) {
					const parts = (rest + value).split('\n')
					rest = parts.pop() ?? ''
					for (const p of parts) lines.push(p)
				}
				if (done) lines.push(rest)
				if (lines.length >= BATCH_ROWS || (done && lines.length)) {
					send(parseNdjsonLines(lines, count))
					lines = []
				}
				if (done) break
			}
			continue
		}
		const bytes = await bytesOf(res)
		const problem = await fileProblem(file, bytes)
		if (problem) throw new Error(problem)
		const text = new TextDecoder().decode(bytes)
		send(isNdjson(file) ? parseNdjsonLines(text.split('\n'), count) : parseJsonRows(text, count))
	}
	return count
}
