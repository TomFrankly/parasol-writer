/** load-rows' worker: reads the files it's sent (read-rows) and posts their rows back, a batch at a time. */
import { readRows, type RowFile } from './read-rows'

export type ToWorker = { files: RowFile[] }
export type FromWorker = { rows: unknown[] } | { done: number } | { error: string }

const post = (m: FromWorker) => (self as unknown as Worker).postMessage(m)

self.onmessage = (e: MessageEvent<ToWorker>) => {
	readRows(e.data.files, (rows) => post({ rows })).then(
		(done) => post({ done }),
		(err: unknown) => post({ error: err instanceof Error ? err.message : String(err) }),
	)
}
